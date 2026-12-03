"""Tests for RAG chat endpoint:
- Retrieval scoping (user must never see another org's chunks)
- Cross-org access enforcement (403 Forbidden)
- SSE streaming endpoint (token by token, final citations event, done event)
- Conversation & message persistence
- Multi-turn conversation continuation
- Run insights (claims and rule findings) retrieval
- Per-user rate limiting (429 Too Many Requests)
- Input validation and error handling
"""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from typing import Any, AsyncGenerator

import pytest
from fastapi.testclient import TestClient
from pgvector.sqlalchemy import Vector
from sqlalchemy import create_engine
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.dialects.sqlite.base import SQLiteDDLCompiler, SQLiteTypeCompiler
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

# Register SQLite UUID adapter
sqlite3.register_adapter(uuid.UUID, str)

# Enable SQLite in-memory compilation of Postgres-specific types and defaults
_orig_render = SQLiteDDLCompiler.render_default_string


def _sqlite_render_default_string(self, arg):
    s = _orig_render(self, arg)
    if s is not None:
        s = re.sub(r"::[a-zA-Z_]+", "", s)
        if "gen_random_uuid()" in s.lower():
            return None
        if "now()" in s.lower():
            return "(CURRENT_TIMESTAMP)"
    return s


SQLiteDDLCompiler.render_default_string = _sqlite_render_default_string
SQLiteTypeCompiler.visit_JSONB = lambda self, type_, **kw: "TEXT"
SQLiteTypeCompiler.visit_VECTOR = lambda self, type_, **kw: "TEXT"

from src.main import app
from src.models.base import Base
from src.models.chat import ChatConversation, ChatMessage, DocumentChunk
from src.models.claims import Claim, SourceLocation
from src.models.documents import Document, DocumentVersion
from src.models.piles import Pile, PileDocument
from src.models.runs import Run, RunStep
from src.pipeline.chat_api import rate_limiter, set_chat_session_factory
from src.pipeline.llm_client import set_custom_stream_generator
from src.pipeline.rag_service import (
    compute_deterministic_embedding,
    retrieve_run_insights,
    retrieve_top_k_chunks,
)

# ─── SQLite In-Memory Database Fixture ─────────────────────────────────────────

TEST_DB_URL = "sqlite:///:memory:"

engine = create_engine(
    TEST_DB_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


@pytest.fixture(autouse=True)
def setup_test_db():
    """Create fresh database tables for each test and reset rate limiter."""
    Base.metadata.create_all(bind=engine)
    set_chat_session_factory(TestingSessionLocal)
    rate_limiter.reset()
    # Reset LLM generator
    set_custom_stream_generator(None)
    yield
    set_custom_stream_generator(None)
    set_chat_session_factory(None)
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    return TestClient(app)


# ─── Helper: Mock Streaming Generator ──────────────────────────────────────────


def make_mock_stream_generator(response_tokens: list[str]):
    async def mock_generator(
        messages_history: list[dict[str, str]],
        context: str,
        latest_query: str,
    ) -> AsyncGenerator[str, None]:
        for token in response_tokens:
            yield token
    return mock_generator


def parse_sse_events(response_text: str) -> list[dict[str, Any]]:
    """Parse raw SSE text into a list of parsed {event, data} dicts."""
    events = []
    current_event = None
    current_data = []

    for line in response_text.splitlines():
        line = line.strip()
        if not line:
            if current_event or current_data:
                data_str = "\n".join(current_data)
                try:
                    parsed_data = json.loads(data_str)
                except Exception:
                    parsed_data = data_str
                events.append({"event": current_event, "data": parsed_data})
                current_event = None
                current_data = []
            continue

        if line.startswith("event:"):
            current_event = line[len("event:"):].strip()
        elif line.startswith("data:"):
            current_data.append(line[len("data:"):].strip())

    if current_event or current_data:
        data_str = "\n".join(current_data)
        try:
            parsed_data = json.loads(data_str)
        except Exception:
            parsed_data = data_str
        events.append({"event": current_event, "data": parsed_data})

    return events


# ─── Tests: Retrieval Scoping & Org Isolation ─────────────────────────────────


def test_retrieval_scoping_never_returns_other_org_chunks():
    """Verify that retrieve_top_k_chunks strictly isolates chunks by org_id."""
    session = TestingSessionLocal()
    org_a = "org_alpha"
    org_b = "org_beta"

    pile_a_id = uuid.uuid4()
    pile_b_id = uuid.uuid4()

    # Create piles for both orgs
    pile_a = Pile(id=pile_a_id, org_id=org_a, name="Pile A")
    pile_b = Pile(id=pile_b_id, org_id=org_b, name="Pile B")
    session.add_all([pile_a, pile_b])

    # Org A has confidential loan agreement text
    chunk_a = DocumentChunk(
        id=uuid.uuid4(),
        org_id=org_a,
        pile_id=pile_a_id,
        chunk_index=0,
        chunk_text="CONFIDENTIAL Org Alpha: Interest rate is 4.5% per annum.",
        embedding=compute_deterministic_embedding("CONFIDENTIAL Org Alpha: Interest rate is 4.5% per annum."),
    )
    # Org B has completely different text
    chunk_b = DocumentChunk(
        id=uuid.uuid4(),
        org_id=org_b,
        pile_id=pile_b_id,
        chunk_index=0,
        chunk_text="PUBLIC Org Beta: Repayment frequency is monthly.",
        embedding=compute_deterministic_embedding("PUBLIC Org Beta: Repayment frequency is monthly."),
    )
    session.add_all([chunk_a, chunk_b])
    session.commit()

    # Query for "interest rate" scoped to Org B
    results_b = retrieve_top_k_chunks(
        session=session,
        pile_id=pile_b_id,
        org_id=org_b,
        query="What is the interest rate?",
        k=5,
    )

    # Org B must NEVER see Org A's confidential interest rate chunk!
    for res in results_b:
        assert "Org Alpha" not in res["text"]
        assert "4.5%" not in res["text"]

    # Query scoped to Org A on Pile A sees Org A's chunk
    results_a = retrieve_top_k_chunks(
        session=session,
        pile_id=pile_a_id,
        org_id=org_a,
        query="What is the interest rate?",
        k=5,
    )
    assert len(results_a) == 1
    assert "4.5%" in results_a[0]["text"]
    session.close()


def test_cross_org_pile_access_denied(client):
    """A user in Org A cannot access or chat with a pile owned by Org B."""
    session = TestingSessionLocal()
    org_a = "org_alpha"
    org_b = "org_beta"

    pile_b = Pile(id=uuid.uuid4(), org_id=org_b, name="Org B Secret Pile")
    session.add(pile_b)
    session.commit()
    pile_b_id = str(pile_b.id)
    session.close()

    # User in Org A attempts to chat with Org B's pile
    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_a, "X-User-Id": "user_a"},
        json={
            "pileId": pile_b_id,
            "message": "Give me the document contents.",
        },
    )

    assert response.status_code == 403
    assert "different organization" in response.json()["detail"]


def test_cross_org_conversation_access_denied(client):
    """A user in Org A cannot view a conversation created by Org B."""
    session = TestingSessionLocal()
    org_a = "org_alpha"
    org_b = "org_beta"

    pile_b = Pile(id=uuid.uuid4(), org_id=org_b, name="Org B Pile")
    session.add(pile_b)

    conv_b = ChatConversation(
        id=uuid.uuid4(),
        org_id=org_b,
        pile_id=pile_b.id,
        title="Org B Conversation",
    )
    session.add(conv_b)
    session.commit()
    conv_b_id = str(conv_b.id)
    session.close()

    # User in Org A requests Org B's conversation
    response = client.get(
        f"/api/chat/conversations/{conv_b_id}",
        headers={"X-Org-Id": org_a, "X-User-Id": "user_a"},
    )

    assert response.status_code == 403
    assert "different organization" in response.json()["detail"]


# ─── Tests: SSE Streaming & Final Citations ───────────────────────────────────


def test_sse_streaming_tokens_and_citations(client):
    """Verify POST /api/chat streams tokens and emits citations and done events."""
    session = TestingSessionLocal()
    org_id = "org_acme_financial"
    pile_id = uuid.uuid4()
    doc_id = uuid.uuid4()

    pile = Pile(id=pile_id, org_id=org_id, name="Loan Package")
    doc = Document(id=doc_id, org_id=org_id, filename="Loan_Agreement.pdf", mime_type="application/pdf")
    pile_doc = PileDocument(pile_id=pile_id, document_id=doc_id)
    session.add_all([pile, doc, pile_doc])

    chunk = DocumentChunk(
        id=uuid.uuid4(),
        org_id=org_id,
        pile_id=pile_id,
        document_id=doc_id,
        chunk_index=2,
        chunk_text="Section 4.1: The annual interest rate is 12.5%.",
        embedding=compute_deterministic_embedding("Section 4.1: The annual interest rate is 12.5%."),
        metadata_={"page_number": 3},
    )
    session.add(chunk)
    session.commit()
    session.close()

    # Mock LLM response
    mock_tokens = ["According ", "to [Loan_Agreement.pdf, chunk 2], ", "the interest rate is 12.5%."]
    set_custom_stream_generator(make_mock_stream_generator(mock_tokens))

    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "analyst_1"},
        json={
            "pileId": str(pile_id),
            "message": "What is the annual interest rate?",
        },
    )

    assert response.status_code == 200
    assert "text/event-stream" in response.headers["content-type"]

    events = parse_sse_events(response.text)

    # 1. Verify token events
    token_events = [e for e in events if e.get("event") == "token"]
    assert len(token_events) == 3
    assert token_events[0]["data"]["text"] == "According "
    assert token_events[1]["data"]["text"] == "to [Loan_Agreement.pdf, chunk 2], "
    assert token_events[2]["data"]["text"] == "the interest rate is 12.5%."

    # 2. Verify final citations event
    citation_events = [e for e in events if e.get("event") == "citations"]
    assert len(citation_events) == 1
    citations = citation_events[0]["data"]["citations"]
    assert len(citations) >= 1
    assert citations[0]["document_name"] == "Loan_Agreement.pdf"
    assert citations[0]["chunk_id"] == "chunk 2"
    assert "12.5%" in citations[0]["text"]

    # 3. Verify done event
    done_events = [e for e in events if e.get("event") == "done"]
    assert len(done_events) == 1
    assert "conversation_id" in done_events[0]["data"]
    assert "message_id" in done_events[0]["data"]


# ─── Tests: Persistence & History ─────────────────────────────────────────────


def test_conversation_persistence_and_listing(client):
    """Verify conversations and messages are persisted and retrieved correctly."""
    session = TestingSessionLocal()
    org_id = "org_acme_financial"
    pile_id = uuid.uuid4()

    pile = Pile(id=pile_id, org_id=org_id, name="Due Diligence Pile")
    session.add(pile)
    session.commit()
    session.close()

    set_custom_stream_generator(make_mock_stream_generator(["I am the assistant."]))

    # First turn
    resp1 = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "user_1"},
        json={
            "pileId": str(pile_id),
            "message": "First question: Who are you?",
        },
    )
    assert resp1.status_code == 200
    events1 = parse_sse_events(resp1.text)
    done1 = next(e for e in events1 if e.get("event") == "done")
    conv_id = done1["data"]["conversation_id"]

    # Second turn with conversationId
    set_custom_stream_generator(make_mock_stream_generator(["Second answer."]))
    resp2 = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "user_1"},
        json={
            "pileId": str(pile_id),
            "conversationId": conv_id,
            "message": "Second question: What can you do?",
        },
    )
    assert resp2.status_code == 200

    # Test GET /api/chat/conversations
    list_resp = client.get(
        "/api/chat/conversations",
        headers={"X-Org-Id": org_id},
    )
    assert list_resp.status_code == 200
    conv_list = list_resp.json()
    assert len(conv_list) == 1
    assert conv_list[0]["id"] == conv_id
    assert conv_list[0]["message_count"] == 4  # 2 user msgs + 2 assistant msgs

    # Test GET /api/chat/conversations/:id
    detail_resp = client.get(
        f"/api/chat/conversations/{conv_id}",
        headers={"X-Org-Id": org_id},
    )
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["id"] == conv_id
    assert len(detail["messages"]) == 4
    assert detail["messages"][0]["role"] == "user"
    assert detail["messages"][0]["content"] == "First question: Who are you?"
    assert detail["messages"][1]["role"] == "assistant"
    assert detail["messages"][2]["role"] == "user"
    assert detail["messages"][3]["role"] == "assistant"


# ─── Tests: Run Insights (Claims and Rule Violations) ─────────────────────────


def test_run_insights_retrieval(client):
    """Verify that claims and rule violation findings are pulled when runId is supplied."""
    session = TestingSessionLocal()
    org_id = "org_acme_financial"
    pile_id = uuid.uuid4()
    doc_id = uuid.uuid4()
    run_id = uuid.uuid4()

    pile = Pile(id=pile_id, org_id=org_id, name="Compliance Pile")
    doc = Document(id=doc_id, org_id=org_id, filename="Microfinance_Loan.pdf", mime_type="application/pdf")
    doc_ver = DocumentVersion(
        id=uuid.uuid4(),
        document_id=doc_id,
        storage_ref="/tmp/doc.txt",
        version_number=1,
        content_hash="hash1",
    )
    run = Run(
        id=run_id,
        pile_id=pile_id,
        status="completed",
        config_snapshot={},
        initiator="test_user",
    )
    session.add_all([pile, doc, doc_ver, run])

    # Add Claim
    claim = Claim(
        id=uuid.uuid4(),
        document_version_id=doc_ver.id,
        run_id=run_id,
        extracted_text="Processing fee is 5.0% of total loan amount.",
        claim_type="fee_disclosure",
        field_name="processing_fee_percentage",
        confidence=0.95,
        extraction_method="llm",
    )
    session.add(claim)

    # Add RunStep with rule violation findings
    step = RunStep(
        id=uuid.uuid4(),
        run_id=run_id,
        step_name="merge_findings",
        step_order=5,
        status="completed",
        output_state={
            "findings": [
                {
                    "rule_id": "RULE_MAX_PROCESSING_FEE",
                    "verdict": "fail",
                    "severity": "high",
                    "reason": "Processing fee of 5.0% exceeds statutory cap of 3.0%.",
                }
            ]
        },
    )
    session.add(step)
    session.commit()

    # Verify helper directly
    insights = retrieve_run_insights(session, run_id, org_id)
    assert len(insights["claims"]) == 1
    assert "processing_fee_percentage" in insights["claims"][0]["field_name"]
    assert len(insights["findings"]) == 1
    assert insights["findings"][0]["rule_id"] == "RULE_MAX_PROCESSING_FEE"
    assert insights["findings"][0]["verdict"] == "fail"

    # Now verify via chat endpoint that model receives context with the findings
    captured_context = []

    async def capturing_mock_generator(history, context, query):
        captured_context.append(context)
        yield "Processing fee violated RULE_MAX_PROCESSING_FEE."

    set_custom_stream_generator(capturing_mock_generator)

    resp = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id},
        json={
            "pileId": str(pile_id),
            "runId": str(run_id),
            "message": "Which claims violated rule RULE_MAX_PROCESSING_FEE?",
        },
    )
    assert resp.status_code == 200
    assert len(captured_context) == 1
    assert "RULE_MAX_PROCESSING_FEE" in captured_context[0]
    assert "Processing fee of 5.0% exceeds statutory cap of 3.0%" in captured_context[0]

    session.close()


# ─── Tests: Rate Limiting & Input Validation ──────────────────────────────────


def test_per_user_rate_limiting(client):
    """Verify that requests exceeding the user rate limit return 429."""
    session = TestingSessionLocal()
    org_id = "org_acme_financial"
    pile_id = uuid.uuid4()
    pile = Pile(id=pile_id, org_id=org_id, name="Test Pile")
    session.add(pile)
    session.commit()
    session.close()

    # Set small limit for testing
    rate_limiter.max_requests = 2
    rate_limiter.window_seconds = 60.0

    set_custom_stream_generator(make_mock_stream_generator(["ok"]))

    # Request 1: OK
    r1 = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "rate_limited_user"},
        json={"pileId": str(pile_id), "message": "msg 1"},
    )
    assert r1.status_code == 200

    # Request 2: OK
    r2 = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "rate_limited_user"},
        json={"pileId": str(pile_id), "message": "msg 2"},
    )
    assert r2.status_code == 200

    # Request 3: Exceeded -> 429
    r3 = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "rate_limited_user"},
        json={"pileId": str(pile_id), "message": "msg 3"},
    )
    assert r3.status_code == 429
    assert "Rate limit exceeded" in r3.json()["detail"]
    assert "Retry-After" in r3.headers

    # Other user is NOT blocked
    r_other = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id, "X-User-Id": "other_user"},
        json={"pileId": str(pile_id), "message": "msg other"},
    )
    assert r_other.status_code == 200


def test_input_validation(client):
    """Test input validation for missing message, whitespace, and invalid UUIDs."""
    session = TestingSessionLocal()
    pile = Pile(id=uuid.uuid4(), org_id="org_test", name="Test Pile")
    session.add(pile)
    session.commit()
    pile_id = str(pile.id)
    session.close()

    # 1. Empty message
    r_empty = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": pile_id, "message": "   "},
    )
    assert r_empty.status_code == 422

    # 2. Invalid pileId
    r_invalid_pile = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": "not-a-valid-uuid", "message": "hello"},
    )
    assert r_invalid_pile.status_code == 422

    # 3. Non-existent pileId
    r_not_found = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": str(uuid.uuid4()), "message": "hello"},
    )
    assert r_not_found.status_code == 404


def test_model_error_handling_in_stream(client):
    """Verify that model errors or timeouts during streaming emit error SSE event."""
    session = TestingSessionLocal()
    pile = Pile(id=uuid.uuid4(), org_id="org_test", name="Test Pile")
    session.add(pile)
    session.commit()
    pile_id = str(pile.id)
    session.close()

    async def failing_mock_generator(history, context, query):
        yield "Initial token"
        raise TimeoutError("Anthropic API timed out")

    set_custom_stream_generator(failing_mock_generator)

    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": pile_id, "message": "will timeout"},
    )
    assert response.status_code == 200
    events = parse_sse_events(response.text)

    error_events = [e for e in events if e.get("event") == "error"]
    assert len(error_events) == 1
    assert "timed out" in error_events[0]["data"]["message"]


def test_empty_retrieval_handles_gracefully(client):
    """When a pile has no chunks or documents, chat responds gracefully without crashing."""
    session = TestingSessionLocal()
    pile = Pile(id=uuid.uuid4(), org_id="org_test", name="Empty Pile")
    session.add(pile)
    session.commit()
    pile_id = str(pile.id)
    session.close()

    received_context = []

    async def mock_gen(history, context, query):
        received_context.append(context)
        yield "The provided context does not contain enough information to answer this question."

    set_custom_stream_generator(mock_gen)

    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": pile_id, "message": "What is the document title?"},
    )
    assert response.status_code == 200
    events = parse_sse_events(response.text)

    # Empty context was passed to model
    assert len(received_context) == 1
    assert "No relevant documents" in received_context[0]

    # Citations event should be empty list
    citation_event = next(e for e in events if e.get("event") == "citations")
    assert citation_event["data"]["citations"] == []


def test_anthropic_missing_key_emits_error(client, monkeypatch):
    """When ANTHROPIC_API_KEY is missing, endpoint yields an SSE error event."""
    session = TestingSessionLocal()
    pile = Pile(id=uuid.uuid4(), org_id="org_test", name="Test Pile")
    session.add(pile)
    session.commit()
    pile_id = str(pile.id)
    session.close()

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    # Ensure no custom generator is active
    set_custom_stream_generator(None)

    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": "org_test"},
        json={"pileId": pile_id, "message": "hello"},
    )
    assert response.status_code == 200
    events = parse_sse_events(response.text)

    error_events = [e for e in events if e.get("event") == "error"]
    assert len(error_events) == 1
    assert "ANTHROPIC_API_KEY" in error_events[0]["data"]["message"]


def test_conversation_pile_mismatch_rejected(client):
    """Attempting to continue a conversation on a different pile returns 400 Bad Request."""
    session = TestingSessionLocal()
    org_id = "org_test"
    pile1 = Pile(id=uuid.uuid4(), org_id=org_id, name="Pile 1")
    pile2 = Pile(id=uuid.uuid4(), org_id=org_id, name="Pile 2")
    session.add_all([pile1, pile2])

    conv = ChatConversation(id=uuid.uuid4(), org_id=org_id, pile_id=pile1.id, title="Conv 1")
    session.add(conv)
    session.commit()

    pile2_id = str(pile2.id)
    conv_id = str(conv.id)
    session.close()

    response = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id},
        json={
            "pileId": pile2_id,
            "conversationId": conv_id,
            "message": "Continuing on wrong pile",
        },
    )
    assert response.status_code == 400
    assert "Conversation does not belong to the specified pile" in response.json()["detail"]


def test_list_conversations_filter_and_pagination(client):
    """Test filtering by pileId, limit, and offset in GET /api/chat/conversations."""
    session = TestingSessionLocal()
    org_id = "org_pagination_test"
    pile1 = Pile(id=uuid.uuid4(), org_id=org_id, name="Pile 1")
    pile2 = Pile(id=uuid.uuid4(), org_id=org_id, name="Pile 2")
    session.add_all([pile1, pile2])

    for i in range(5):
        c = ChatConversation(id=uuid.uuid4(), org_id=org_id, pile_id=pile1.id, title=f"Conv Pile1 #{i}")
        session.add(c)
    for i in range(3):
        c = ChatConversation(id=uuid.uuid4(), org_id=org_id, pile_id=pile2.id, title=f"Conv Pile2 #{i}")
        session.add(c)

    session.commit()
    pile1_id = str(pile1.id)
    session.close()

    # Filter by pile1 with limit=3
    r = client.get(
        f"/api/chat/conversations?pileId={pile1_id}&limit=3&offset=0",
        headers={"X-Org-Id": org_id},
    )
    assert r.status_code == 200
    items = r.json()
    assert len(items) == 3
    for it in items:
        assert it["pile_id"] == pile1_id

    # Offset=3 on pile1
    r_offset = client.get(
        f"/api/chat/conversations?pileId={pile1_id}&limit=3&offset=3",
        headers={"X-Org-Id": org_id},
    )
    assert r_offset.status_code == 200
    items_offset = r_offset.json()
    assert len(items_offset) == 2


def test_rename_and_delete_conversation(client):
    """Test PATCH to rename and DELETE to delete a conversation."""
    session = TestingSessionLocal()
    org_id = "org_test"
    pile = Pile(id=uuid.uuid4(), org_id=org_id, name="Test Pile")
    session.add(pile)

    conv = ChatConversation(id=uuid.uuid4(), org_id=org_id, pile_id=pile.id, title="Original Title")
    session.add(conv)
    session.commit()
    conv_id = str(conv.id)
    session.close()

    # Rename
    patch_resp = client.patch(
        f"/api/chat/conversations/{conv_id}",
        headers={"X-Org-Id": org_id},
        json={"title": "Updated Title"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["title"] == "Updated Title"

    # Verify updated
    get_resp = client.get(
        f"/api/chat/conversations/{conv_id}",
        headers={"X-Org-Id": org_id},
    )
    assert get_resp.status_code == 200
    assert get_resp.json()["title"] == "Updated Title"

    # Delete
    del_resp = client.delete(
        f"/api/chat/conversations/{conv_id}",
        headers={"X-Org-Id": org_id},
    )
    assert del_resp.status_code == 200
    assert del_resp.json()["status"] == "deleted"

    # Verify not found
    get_del = client.get(
        f"/api/chat/conversations/{conv_id}",
        headers={"X-Org-Id": org_id},
    )
    assert get_del.status_code == 404


def test_deterministic_compliance_fallback_without_llm_key(client, monkeypatch):
    """When no LLM key is configured, chat answers compliance questions deterministically with citations."""
    session = TestingSessionLocal()
    org_id = "org_acme_financial"
    pile_id = uuid.uuid4()
    doc_id = uuid.uuid4()
    run_id = uuid.uuid4()

    pile = Pile(id=pile_id, org_id=org_id, name="Microfinance Portfolio")
    doc = Document(id=doc_id, org_id=org_id, filename="Loan_Agreement.pdf", mime_type="application/pdf")
    pile_doc = PileDocument(pile_id=pile_id, document_id=doc_id)
    session.add_all([pile, doc, pile_doc])

    run = Run(
        id=run_id,
        pile_id=pile_id,
        status="completed",
        initiator="test_user",
        config_snapshot={"document_id": str(doc_id)},
    )
    session.add(run)

    loan_text = (
        "LOAN AGREEMENT\n"
        "Principal: INR 1,00,000.\n"
        "Clause 3: Interest rate shall be 26.00% per annum compounded monthly on reducing balance.\n"
        "Clause 4: Processing fee of 1.5%.\n"
        "Clause 7: Late penalty is 2% per month.\n"
    )
    step = RunStep(
        id=uuid.uuid4(),
        run_id=run_id,
        step_name="extract_text",
        step_order=1,
        status="completed",
        output_state={"extracted_text": loan_text},
    )
    session.add(step)
    session.commit()
    session.close()

    # Remove all LLM keys
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("DEEPSEEK_API_KEY", raising=False)
    monkeypatch.delenv("OPENAI_API_KEY", raising=False)
    set_custom_stream_generator(None)

    resp = client.post(
        "/api/chat",
        headers={"X-Org-Id": org_id},
        json={
            "pileId": str(pile_id),
            "runId": str(run_id),
            "message": "Summarize the main compliance findings and highlight any non-compliant rules.",
        },
    )
    assert resp.status_code == 200
    events = parse_sse_events(resp.text)

    # Must contain token events
    tokens = [e["data"]["text"] for e in events if e.get("event") == "token" and isinstance(e.get("data"), dict)]
    full_answer = "".join(tokens)
    assert "Compliance" in full_answer or "Rule" in full_answer
    assert "basic mode" in full_answer

    # Must emit citations event with rule citations
    cit_event = next(e for e in events if e.get("event") == "citations")
    citations = cit_event["data"]["citations"]
    assert len(citations) > 0
    assert any(c.get("rule_id") in ["MF-001", "MF-002", "MF-003", "MF-004"] for c in citations)



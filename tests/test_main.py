import pytest
import httpx
from src.main import app


@pytest.mark.anyio
async def test_health_returns_200():
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


@pytest.mark.anyio
async def test_health_returns_503_on_db_failure(monkeypatch):
    from sqlalchemy.exc import OperationalError

    def fake_connect(*args, **kwargs):
        raise OperationalError("Connection refused", {}, Exception("Down"))

    monkeypatch.setattr("src.main.engine.connect", fake_connect)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.get("/health")
    assert response.status_code == 503
    assert response.json() == {"status": "degraded"}


@pytest.mark.anyio
async def test_demo_seed_endpoint_calls_seed_demo(monkeypatch):
    class FakeSeedModule:
        @staticmethod
        def seed_demo():
            return {
                "status": "seeded",
                "pile_id": "pile-1",
                "run_id": "run-1",
                "document_count": 5,
                "conflicts": [],
            }

    monkeypatch.setattr("src.main._load_seed_demo_module", lambda: FakeSeedModule)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/demo/seed")

    assert response.status_code == 200
    assert response.json()["document_count"] == 5
    assert response.json()["pipeline_started"] is False


@pytest.mark.anyio
async def test_demo_seed_endpoint_starts_ai_pipeline_when_needed(monkeypatch):
    import uuid

    pile_uuid = str(uuid.uuid4())
    doc_uuid = str(uuid.uuid4())
    ver_uuid = str(uuid.uuid4())

    class FakeSeedModule:
        @staticmethod
        def seed_demo():
            return {
                "status": "seeded",
                "pile_id": pile_uuid,
                "run_id": None,
                "document_count": 1,
                "needs_pipeline_run": True,
                "run_specs": [
                    {
                        "document_id": doc_uuid,
                        "document_version_id": ver_uuid,
                        "storage_path": "uploads/doc1.txt",
                        "mime_type": "text/plain",
                        "filename": "doc1_compliant_loan.txt",
                    }
                ],
                "conflicts": [],
            }

    added_runs = []

    class FakeScalarResult:
        def all(self):
            return []

    class FakeExecuteResult:
        def scalars(self):
            return FakeScalarResult()

    class FakeSession:
        def execute(self, stmt):
            return FakeExecuteResult()

        def add(self, obj):
            added_runs.append(obj)

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    bg_calls = []

    async def fake_execute_pile_background(**kwargs):
        bg_calls.append(kwargs)

    monkeypatch.setattr("src.main._load_seed_demo_module", lambda: FakeSeedModule)
    monkeypatch.setattr("src.main.SessionLocal", FakeSession)
    monkeypatch.setattr("src.main._execute_pile_background", fake_execute_pile_background)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/demo/seed")

    assert response.status_code == 200
    body = response.json()
    assert body["pipeline_started"] is True
    assert body["run_id"]
    assert len(body["run_ids"]) == 1
    assert "run_specs" not in body
    assert len(added_runs) == 1
    assert added_runs[0].initiator == "demo_ai"
    assert len(bg_calls) == 1
    assert bg_calls[0]["run_specs"][0]["document_id"] == doc_uuid


@pytest.mark.anyio
async def test_demo_seed_endpoint_does_not_duplicate_active_runs(monkeypatch):
    import uuid

    pile_uuid = str(uuid.uuid4())
    active_run_uuid = uuid.uuid4()

    class FakeSeedModule:
        @staticmethod
        def seed_demo():
            return {
                "status": "skipped",
                "pile_id": pile_uuid,
                "run_id": None,
                "document_count": 5,
            }

    class FakeActiveRun:
        def __init__(self, run_id):
            self.id = run_id

    class FakeScalarResult:
        def all(self):
            return [FakeActiveRun(active_run_uuid)]

    class FakeExecuteResult:
        def scalars(self):
            return FakeScalarResult()

    class FakeSession:
        def execute(self, stmt):
            return FakeExecuteResult()

        def close(self):
            pass

    bg_calls = []

    async def fake_execute_pile_background(**kwargs):
        bg_calls.append(kwargs)

    monkeypatch.setattr("src.main._load_seed_demo_module", lambda: FakeSeedModule)
    monkeypatch.setattr("src.main.SessionLocal", FakeSession)
    monkeypatch.setattr("src.main._execute_pile_background", fake_execute_pile_background)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/demo/seed")

    assert response.status_code == 200
    body = response.json()
    assert body["already_running"] is True
    assert body["pipeline_started"] is True
    assert body["run_id"] == str(active_run_uuid)
    assert bg_calls == []


@pytest.mark.anyio
async def test_delete_all_runs_endpoint(monkeypatch):
    import uuid

    r1_id = uuid.uuid4()
    r2_id = uuid.uuid4()

    class FakeRun:
        def __init__(self, run_id, status):
            self.id = run_id
            self.status = status

    class FakeScalarResult:
        def all(self):
            return [FakeRun(r1_id, "running"), FakeRun(r2_id, "completed")]

    class FakeExecuteResult:
        def scalars(self):
            return FakeScalarResult()

    committed = {"count": 0}

    class FakeSession:
        def execute(self, stmt):
            return FakeExecuteResult()

        def commit(self):
            committed["count"] += 1

        def rollback(self):
            pass

        def close(self):
            pass

    cancelled = []
    deleted = []

    monkeypatch.setattr("src.main.SessionLocal", FakeSession)
    monkeypatch.setattr("src.pipeline.cancel.request_cancel", lambda rid: cancelled.append(rid))
    monkeypatch.setattr(
        "src.pipeline.run_cleanup.delete_run_and_dependents",
        lambda session, rid: deleted.append(rid),
    )

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.delete("/runs")

    assert response.status_code == 200
    assert response.json() == {"deleted_count": 2, "status": "deleted"}
    assert cancelled == [str(r1_id)]
    assert deleted == [str(r1_id), str(r2_id)]
    assert committed["count"] == 1


@pytest.mark.anyio
async def test_demo_seed_preset_loan_test_files(monkeypatch):
    import uuid

    pile_uuid = str(uuid.uuid4())
    doc_uuid = str(uuid.uuid4())
    ver_uuid = str(uuid.uuid4())

    called = []

    def fake_ensure_premade(preset_key, *, auto_seed=False):
        called.append((preset_key, auto_seed))
        return {
            "status": "seeded",
            "pile_id": pile_uuid,
            "name": "Loan Test Files",
            "document_count": 5,
            "created": True,
        }

    class FakeScalarResult:
        def __init__(self, items):
            self._items = items

        def all(self):
            return self._items

        def first(self):
            return self._items[0] if self._items else None

    class FakeExecuteResult:
        def __init__(self, items):
            self._items = items

        def scalars(self):
            return FakeScalarResult(self._items)

        def scalar_one_or_none(self):
            return self._items[0] if self._items else None

    class FakePileDoc:
        document_id = uuid.UUID(doc_uuid)

    class FakeDoc:
        id = uuid.UUID(doc_uuid)
        mime_type = "application/pdf"
        filename = "01_sunrise_dairy_loan_agreement.pdf"

    class FakeVersion:
        id = uuid.UUID(ver_uuid)
        storage_ref = "uploads/doc1.pdf"

    added = []
    call_idx = {"n": 0}

    class FakeSession:
        def execute(self, stmt):
            call_idx["n"] += 1
            n = call_idx["n"]
            if n == 1:  # active_runs
                return FakeExecuteResult([])
            if n == 2:  # stale_runs
                return FakeExecuteResult([])
            if n == 3:  # pile_docs
                return FakeExecuteResult([FakePileDoc()])
            if n == 4:  # doc
                return FakeExecuteResult([FakeDoc()])
            return FakeExecuteResult([FakeVersion()])

        def add(self, obj):
            added.append(obj)

        def commit(self):
            pass

        def rollback(self):
            pass

        def close(self):
            pass

    bg_calls = []

    async def fake_bg(**kwargs):
        bg_calls.append(kwargs)

    monkeypatch.setattr("src.pipeline.premade_portfolios.ensure_premade_portfolio", fake_ensure_premade)
    monkeypatch.setattr("src.main.SessionLocal", FakeSession)
    monkeypatch.setattr("src.main._execute_pile_background", fake_bg)

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/demo/seed?preset=loan_test_files")

    assert response.status_code == 200
    body = response.json()
    assert called == [("loan_test_files", False)]
    assert body["pipeline_started"] is True
    assert len(added) == 1
    assert len(bg_calls) == 1
    assert bg_calls[0]["run_specs"][0]["mime_type"] == "application/pdf"


@pytest.mark.anyio
async def test_upload_document_exceeding_max_size_returns_413(monkeypatch):
    import io

    monkeypatch.setenv("MAX_UPLOAD_SIZE_BYTES", "50")
    large_content = b"Y" * 100
    files = {"file": ("large_doc.txt", io.BytesIO(large_content), "text/plain")}

    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://test"
    ) as client:
        response = await client.post("/documents/upload", files=files)

    assert response.status_code == 413
    assert "exceeds maximum allowed size" in response.json()["detail"]

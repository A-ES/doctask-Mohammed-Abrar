"""Premade sample portfolios backed by files in samples/.

Provides idempotent seeding for premade portfolios (such as `loan_test_files`)
so users can either inspect them immediately in the Portfolios list or run
them directly with a single click.
"""

from __future__ import annotations

import hashlib
import logging
import os
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from sqlalchemy import select

from src.database import SessionLocal
from src.models.documents import Document, DocumentVersion
from src.models.piles import Pile, PileDocument
from src.pipeline.upload_api import EXTENSION_MIME_MAP

logger = logging.getLogger(__name__)

UPLOAD_DIR = Path(os.environ.get("UPLOAD_DIR", "uploads"))
SAMPLES_DIR = Path(__file__).resolve().parent.parent.parent / "samples"

PREMADE_PORTFOLIOS: dict[str, dict] = {
    "loan_test_files": {
        "name": "Loan Test Files",
        "dir": SAMPLES_DIR / "loan_test_files",
        "description": "Mixed PDF, DOCX, and TXT loan compliance test portfolio",
    },
}


def ensure_premade_portfolio(
    preset_key: str,
    *,
    auto_seed: bool = False,
) -> Optional[dict]:
    """Ensure a premade portfolio exists in the database and on disk.

    Args:
        preset_key: Key in PREMADE_PORTFOLIOS (e.g. ``"loan_test_files"``).
        auto_seed: When True (startup auto-seeding), skip recreating the
            portfolio if the user previously archived/deleted it.

    Returns:
        Dict with ``pile_id``, ``name``, ``document_count``, ``created``,
        or None if the preset directory is missing or auto-seed was skipped.
    """
    spec = PREMADE_PORTFOLIOS.get(preset_key)
    if spec is None:
        return None

    source_dir: Path = spec["dir"]
    if not source_dir.exists():
        logger.debug("Premade portfolio directory not found: %s", source_dir)
        return None

    files = sorted(
        p for p in source_dir.iterdir()
        if p.is_file() and p.suffix.lower() in EXTENSION_MIME_MAP
    )
    if not files:
        return None

    session = SessionLocal()
    try:
        existing_piles = session.execute(
            select(Pile)
            .where(Pile.metadata_["preset"].astext == preset_key)
            .order_by(Pile.created_at.desc())
        ).scalars().all()

        active_pile = next((p for p in existing_piles if p.status == "active"), None)
        if active_pile is not None:
            pile_docs = session.execute(
                select(PileDocument)
                .where(PileDocument.pile_id == active_pile.id)
                .order_by(PileDocument.added_at)
            ).scalars().all()
            expected_names = {f.name for f in files}
            actual_names: set[str] = set()
            all_refs_exist = True
            for pd in pile_docs:
                doc = session.execute(
                    select(Document).where(Document.id == pd.document_id)
                ).scalar_one_or_none()
                if doc is None:
                    all_refs_exist = False
                    break
                actual_names.add(doc.filename)
                ver = session.execute(
                    select(DocumentVersion)
                    .where(DocumentVersion.document_id == doc.id)
                    .order_by(DocumentVersion.version_number.desc())
                ).scalars().first()
                if ver is None or not Path(ver.storage_ref).exists():
                    all_refs_exist = False
                    break

            if all_refs_exist and actual_names == expected_names:
                return {
                    "status": "skipped",
                    "reason": "already_seeded",
                    "pile_id": str(active_pile.id),
                    "name": active_pile.name,
                    "document_count": len(pile_docs),
                    "created": False,
                }

        # On startup auto-seeding, respect user deletion (archived pile exists)
        if auto_seed and existing_piles:
            return None

        # Create fresh premade pile and store documents on disk
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        now = datetime.now(timezone.utc)
        pile_id = uuid.uuid4()

        pile = Pile(
            id=pile_id,
            name=spec["name"],
            status="active",
            created_at=now,
            updated_at=now,
            metadata_={"preset": preset_key},
        )
        session.add(pile)
        session.flush()

        for file_path in files:
            raw_bytes = file_path.read_bytes()
            content_hash = hashlib.sha256(raw_bytes).hexdigest()
            mime_type = EXTENSION_MIME_MAP.get(file_path.suffix.lower(), "text/plain")
            doc_id = uuid.uuid4()
            version_id = uuid.uuid4()

            storage_path = UPLOAD_DIR / f"{doc_id}{file_path.suffix.lower()}"
            storage_path.write_bytes(raw_bytes)

            doc = Document(
                id=doc_id,
                filename=file_path.name,
                mime_type=mime_type,
                ingested_at=now,
                metadata_={"preset": preset_key},
            )
            version = DocumentVersion(
                id=version_id,
                document_id=doc_id,
                version_number=1,
                content_hash=content_hash,
                storage_ref=str(storage_path),
            )
            link = PileDocument(
                pile_id=pile_id,
                document_id=doc_id,
                added_at=now,
            )
            session.add(doc)
            session.add(version)
            session.add(link)

        session.commit()
        logger.info("Seeded premade portfolio '%s' (%s) with %d documents", spec["name"], pile_id, len(files))
        return {
            "status": "seeded",
            "pile_id": str(pile_id),
            "name": spec["name"],
            "document_count": len(files),
            "created": True,
        }
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()

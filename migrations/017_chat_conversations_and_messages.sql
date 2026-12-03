-- Migration 017: Chat conversations, messages, and document chunks with org scoping
-- Invariants:
-- - Conversations and messages are scoped to an organization (org_id).
-- - Retrieval across org boundaries is strictly prohibited.
-- - Chunks are linked to piles, documents, and orgs.

BEGIN;

-- Add org_id to piles and documents if not present
ALTER TABLE piles ADD COLUMN IF NOT EXISTS org_id VARCHAR(128) NOT NULL DEFAULT 'org_acme_financial';
CREATE INDEX IF NOT EXISTS idx_piles_org_id ON piles(org_id);

ALTER TABLE documents ADD COLUMN IF NOT EXISTS org_id VARCHAR(128) NOT NULL DEFAULT 'org_acme_financial';
CREATE INDEX IF NOT EXISTS idx_documents_org_id ON documents(org_id);

-- Chat conversations table
CREATE TABLE IF NOT EXISTS chat_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id VARCHAR(128) NOT NULL,
    pile_id UUID NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
    run_id UUID NULL REFERENCES runs(id) ON DELETE SET NULL,
    title VARCHAR(255) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_conversations_org_pile
    ON chat_conversations(org_id, pile_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversations_updated
    ON chat_conversations(updated_at DESC);

-- Chat messages table
CREATE TABLE IF NOT EXISTS chat_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
    org_id VARCHAR(128) NOT NULL,
    pile_id UUID NULL REFERENCES piles(id) ON DELETE CASCADE,
    run_id UUID NULL REFERENCES runs(id) ON DELETE SET NULL,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    citations JSONB NOT NULL DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_chat_messages_conv_created
    ON chat_messages(conversation_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_org
    ON chat_messages(org_id);

-- Document chunks table for persistent RAG vector similarity
CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    org_id VARCHAR(128) NOT NULL DEFAULT 'org_acme_financial',
    pile_id UUID NOT NULL REFERENCES piles(id) ON DELETE CASCADE,
    document_id UUID NULL REFERENCES documents(id) ON DELETE CASCADE,
    document_version_id UUID NULL REFERENCES document_versions(id) ON DELETE CASCADE,
    run_id UUID NULL REFERENCES runs(id) ON DELETE SET NULL,
    chunk_index INTEGER NOT NULL,
    chunk_text TEXT NOT NULL,
    embedding vector(1536) NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_document_chunks_org_pile
    ON document_chunks(org_id, pile_id);
CREATE INDEX IF NOT EXISTS idx_document_chunks_doc
    ON document_chunks(document_id);

COMMIT;


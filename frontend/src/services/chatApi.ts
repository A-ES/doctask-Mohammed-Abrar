/**
 * Chat API service for RAG conversations, message persistence, and SSE streaming.
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

export interface CitationItem {
  document_id?: string | null;
  document_name: string;
  chunk_id: string;
  chunk_index: number;
  page_number?: number;
  text: string;
  rule_id?: string;
  start_offset?: number;
  end_offset?: number;
  clause_ref?: string;
}

export interface ChatMessageItem {
  id: string;
  conversation_id: string;
  org_id: string;
  pile_id?: string | null;
  run_id?: string | null;
  role: 'user' | 'assistant' | 'system';
  content: string;
  citations: CitationItem[];
  created_at: string;
  isError?: boolean;
  errorMessage?: string;
}

export interface ChatConversationItem {
  id: string;
  org_id: string;
  pile_id: string;
  run_id?: string | null;
  title?: string | null;
  created_at: string;
  updated_at: string;
  message_count: number;
}

export interface ChatConversationDetail {
  id: string;
  org_id: string;
  pile_id: string;
  run_id?: string | null;
  title?: string | null;
  created_at: string;
  updated_at: string;
  messages: ChatMessageItem[];
}

/**
 * Fetch list of conversations for an organization, optionally filtered by pileId.
 */
export async function fetchChatConversations(
  pileId?: string,
  limit: number = 50,
  offset: number = 0
): Promise<ChatConversationItem[]> {
  const params = new URLSearchParams();
  if (pileId) params.set('pileId', pileId);
  params.set('limit', String(limit));
  params.set('offset', String(offset));

  const res = await fetch(`${BASE_URL}/api/chat/conversations?${params.toString()}`);
  if (!res.ok) {
    if (res.status === 404) return [];
    throw new Error(`Failed to fetch conversations: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Fetch a conversation by ID with its full message history.
 */
export async function fetchChatConversation(
  conversationId: string
): Promise<ChatConversationDetail> {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch conversation: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Rename a conversation.
 */
export async function renameChatConversation(
  conversationId: string,
  newTitle: string
): Promise<{ status: string; id: string; title: string }> {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: newTitle }),
  });
  if (!res.ok) {
    throw new Error(`Failed to rename conversation: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Delete a conversation.
 */
export async function deleteChatConversation(
  conversationId: string
): Promise<{ status: string; id: string }> {
  const res = await fetch(`${BASE_URL}/api/chat/conversations/${conversationId}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    throw new Error(`Failed to delete conversation: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Stream a chat question via SSE from POST /api/chat.
 */
export async function streamChatMessage(
  payload: {
    pileId: string;
    runId?: string | null;
    conversationId?: string | null;
    message: string;
  },
  signal?: AbortSignal,
  callbacks?: {
    onToken?: (token: string) => void;
    onCitations?: (citations: CitationItem[]) => void;
    onDone?: (data: { conversationId?: string; conversation_id?: string; messageId?: string; message_id?: string; [key: string]: any }) => void;
    onError?: (error: string) => void;
  }
): Promise<void> {
  const res = await fetch(`${BASE_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      pileId: payload.pileId,
      runId: payload.runId || undefined,
      conversationId: payload.conversationId || undefined,
      message: payload.message,
    }),
    signal,
  });

  if (!res.ok) {
    let errMessage = `Chat request failed: ${res.status} ${res.statusText}`;
    try {
      const errJson = await res.json();
      if (errJson.detail) {
        errMessage = typeof errJson.detail === 'string' ? errJson.detail : JSON.stringify(errJson.detail);
      }
    } catch {
      // ignore
    }
    callbacks?.onError?.(errMessage);
    throw new Error(errMessage);
  }

  if (!res.body) {
    throw new Error('Response body is missing');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let currentEvent: string | null = null;
  let currentDataLines: string[] = [];

  const dispatchEvent = () => {
    if (!currentEvent && currentDataLines.length === 0) return;
    const rawData = currentDataLines.join('\n');
    let parsedData: any = rawData;
    try {
      parsedData = JSON.parse(rawData);
    } catch {
      // use raw string
    }

    if (currentEvent === 'token' || parsedData?.type === 'token') {
      const text = parsedData?.text ?? (typeof parsedData === 'string' ? parsedData : '');
      callbacks?.onToken?.(text);
    } else if (currentEvent === 'citations' || parsedData?.type === 'citations') {
      const citations = parsedData?.citations ?? [];
      callbacks?.onCitations?.(citations);
    } else if (currentEvent === 'done' || parsedData?.type === 'done') {
      callbacks?.onDone?.(parsedData);
    } else if (currentEvent === 'error' || parsedData?.type === 'error') {
      const msg = parsedData?.message ?? 'An error occurred during response generation';
      callbacks?.onError?.(msg);
    }

    currentEvent = null;
    currentDataLines = [];
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) {
          dispatchEvent();
          continue;
        }

        if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          currentDataLines.push(line.slice(5).trim());
        }
      }
    }

    // Flush any leftover in buffer
    if (buffer.trim()) {
      const remainingLines = buffer.split('\n');
      for (const line of remainingLines) {
        const trimmed = line.trim();
        if (!trimmed) {
          dispatchEvent();
        } else if (line.startsWith('event:')) {
          currentEvent = line.slice(6).trim();
        } else if (line.startsWith('data:')) {
          currentDataLines.push(line.slice(5).trim());
        }
      }
    }
    dispatchEvent();
  } catch (err: any) {
    if (signal?.aborted || err.name === 'AbortError') {
      return;
    }
    callbacks?.onError?.(err.message || 'Stream connection error');
    throw err;
  } finally {
    reader.releaseLock();
  }
}

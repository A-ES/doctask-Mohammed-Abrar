import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ExternalLink, MessageSquare, RotateCcw, Send, Sparkles, Square, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import {
  type ChatMessageItem as MessageItem,
  type CitationItem,
  streamChatMessage,
} from '@/services/chatApi';
import { MarkdownContent } from '@/components/chat/MarkdownContent';

export interface RunChatDrawerProps {
  open: boolean;
  onClose: () => void;
  runId: string | null;
  pileId?: string | null;
  initialQuestion?: string;
  onClearInitialQuestion?: () => void;
}

const RUN_SUGGESTIONS = [
  'Summarize key findings and flags for this run',
  'Which claims failed compliance rules and why?',
  'Explain any unverifiable claims with missing citations',
  'What were the highest severity issues detected?',
];

export const RunChatDrawer: React.FC<RunChatDrawerProps> = ({
  open,
  onClose,
  runId,
  pileId,
  initialQuestion,
  onClearInitialQuestion,
}) => {
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [lastPrompt, setLastPrompt] = useState('');
  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Pre-fill initial question if provided
  useEffect(() => {
    if (initialQuestion && initialQuestion.trim()) {
      setInput(initialQuestion);
      onClearInitialQuestion?.();
      setTimeout(() => {
        textareaRef.current?.focus();
      }, 100);
    }
  }, [initialQuestion, onClearInitialQuestion]);

  // Auto-scroll to bottom of messages
  const scrollToBottom = useCallback((smooth = true) => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto' });
    }
  }, []);

  useEffect(() => {
    scrollToBottom(false);
  }, [messages, isStreaming, scrollToBottom]);

  // Adjust textarea height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [input]);

  // Clean up streaming on unmount or close
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
      setIsStreaming(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || isStreaming) return;

    if (!pileId && !runId) {
      alert('Please select a pile or run before chatting.');
      return;
    }

    setInput('');
    setHasError(false);
    setLastPrompt(query);

    const userMsgId = `drawer-user-${Date.now()}`;
    const assistantMsgId = `drawer-assistant-${Date.now()}`;

    const userMsg: MessageItem = {
      id: userMsgId,
      conversation_id: '',
      org_id: '',
      pile_id: pileId || '',
      run_id: runId,
      role: 'user',
      content: query,
      citations: [],
      created_at: new Date().toISOString(),
    };

    const assistantMsg: MessageItem = {
      id: assistantMsgId,
      conversation_id: '',
      org_id: '',
      pile_id: pileId || '',
      run_id: runId,
      role: 'assistant',
      content: '',
      citations: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      await streamChatMessage(
        {
          pileId: pileId || 'default',
          runId,
          conversationId: null,
          message: query,
        },
        controller.signal,
        {
          onToken: (token) => {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  content: updated[lastIdx].content + token,
                };
              }
              return updated;
            });
          },
          onCitations: (citations) => {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  citations: citations || [],
                };
              }
              return updated;
            });
          },
        }
      );
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        console.error('Run chat streaming failed:', err);
        setHasError(true);
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleRetry = () => {
    if (lastPrompt) {
      handleSendMessage(lastPrompt);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && input.trim()) {
        handleSendMessage();
      }
    }
  };

  if (!open) return null;

  const fullChatUrl = `/chat?${new URLSearchParams({
    ...(pileId ? { pileId } : {}),
    ...(runId ? { runId } : {}),
  }).toString()}`;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/30 z-30 transition-opacity"
        onClick={onClose}
        aria-hidden="true"
      />

      {/* Drawer */}
      <aside
        className="fixed top-0 right-0 h-full w-[440px] max-w-[92vw] z-40 bg-[#0c0f1a] border-l border-white/[0.08] shadow-2xl flex flex-col transform transition-transform duration-200 ease-out"
        role="dialog"
        aria-label="Run Chat Drawer"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/[0.08] bg-[#101423]/90">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-indigo-500/15 border border-indigo-500/30 text-indigo-400">
              <MessageSquare className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white truncate">Run Chat</h3>
                {runId && (
                  <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-300 border border-indigo-500/25">
                    #{runId.slice(0, 8)}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-white/40 truncate">Ask questions scoped to this run</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Link
              to={fullChatUrl}
              className="p-1.5 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors"
              title="Open full Chat page"
              aria-label="Open in full Chat page"
            >
              <ExternalLink className="w-4 h-4" />
            </Link>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors"
              title="Close chat drawer"
              aria-label="Close chat drawer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Message Thread */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 subtle-scrollbar">
          {messages.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-8 text-center px-2">
              <div className="p-3 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h4 className="text-sm font-semibold text-white/90 mb-1">Ask anything about this run</h4>
              <p className="text-xs text-white/40 max-w-[280px] mb-6 leading-relaxed">
                Query compliance rules, verify claim citations, or inspect why findings were flagged.
              </p>

              <div className="w-full space-y-2">
                <span className="block text-[10px] font-semibold uppercase tracking-wider text-white/30 text-left">
                  Suggested Questions
                </span>
                {RUN_SUGGESTIONS.map((q, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleSendMessage(q)}
                    className="w-full text-left px-3 py-2 rounded-xl text-xs text-white/70 bg-[#141927] hover:bg-indigo-950/40 hover:text-indigo-200 border border-white/[0.06] hover:border-indigo-500/30 transition shadow-sm"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, index) => {
              const isAssistant = msg.role === 'assistant';
              const isLatestStreaming = isStreaming && isAssistant && index === messages.length - 1;

              return (
                <div
                  key={msg.id || index}
                  className={`flex flex-col ${isAssistant ? 'items-start' : 'items-end'}`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed ${
                      isAssistant
                        ? 'bg-[#141927] border border-white/[0.08] text-white/90 shadow-md'
                        : 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                    }`}
                  >
                    {isAssistant ? (
                      <div>
                        {msg.content ? (
                          <MarkdownContent content={msg.content} />
                        ) : isLatestStreaming ? (
                          <div className="flex items-center gap-1.5 text-white/40 py-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
                            <span className="text-xs">Analyzing run data...</span>
                          </div>
                        ) : (
                          <span className="text-white/40 italic">No response</span>
                        )}

                        {/* Streaming cursor */}
                        {isLatestStreaming && msg.content && (
                          <span className="inline-block w-1.5 h-3.5 bg-indigo-400 animate-pulse ml-0.5 align-middle" />
                        )}

                        {/* Citations */}
                        {msg.citations && msg.citations.length > 0 && (
                          <div className="mt-2.5 pt-2 border-t border-white/[0.08] flex flex-wrap gap-1">
                            <span className="text-[9px] uppercase tracking-wider text-white/30 font-semibold mr-1">
                              Sources:
                            </span>
                            {msg.citations.map((c, cIdx) => (
                              <button
                                key={cIdx}
                                type="button"
                                onClick={() => setActiveCitation(c)}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono text-indigo-300 bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/25 transition-colors"
                                title={c.text || c.document_name}
                              >
                                <span>{c.document_name || 'doc'}</span>
                                {c.chunk_id && <span className="text-indigo-400/70">[{c.chunk_id}]</span>}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Citation Popover Modal */}
        {activeCitation && (
          <div className="p-3 mx-4 mb-2 rounded-xl bg-[#161c2e] border border-indigo-500/30 text-xs shadow-xl animate-in fade-in">
            <div className="flex items-center justify-between pb-1.5 border-b border-white/[0.08] mb-2">
              <span className="font-semibold text-indigo-300">
                {activeCitation.document_name || 'Source Document'}{' '}
                {activeCitation.chunk_id && `· [${activeCitation.chunk_id}]`}
              </span>
              <button
                type="button"
                onClick={() => setActiveCitation(null)}
                className="text-white/40 hover:text-white"
                aria-label="Close citation"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-white/70 italic leading-relaxed max-h-32 overflow-y-auto">
              "{activeCitation.text || 'No excerpt available'}"
            </p>
          </div>
        )}

        {/* Composer */}
        <div className="border-t border-white/[0.08] bg-[#0c0f1a] p-3 space-y-2">
          {hasError && !isStreaming && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
              <span>Failed to generate answer.</span>
              <button
                type="button"
                onClick={handleRetry}
                className="flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/30 font-medium"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Retry</span>
              </button>
            </div>
          )}

          <div className="relative rounded-xl border border-neutral-800 bg-neutral-900 focus-within:border-neutral-700 transition shadow-inner">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={runId ? `Ask about run ${runId.slice(0, 8)}...` : 'Ask a question...'}
              rows={1}
              disabled={isStreaming}
              className="w-full bg-transparent px-3 py-2.5 pr-14 text-xs text-white placeholder-white/35 resize-none focus:outline-none disabled:opacity-60 leading-relaxed"
              aria-label="Run chat message input"
            />

            <div className="absolute right-2 bottom-2 flex items-center">
              {isStreaming ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="p-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 transition"
                  title="Stop generating"
                  aria-label="Stop generating"
                >
                  <Square className="w-3.5 h-3.5 fill-rose-300" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendMessage()}
                  disabled={!input.trim()}
                  className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 disabled:bg-white/[0.06] text-white disabled:text-white/20 transition disabled:cursor-not-allowed"
                  title="Send message (Enter)"
                  aria-label="Send message"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center justify-between text-[10px] text-white/30 px-1">
            <span>Enter to send · Shift+Enter for newline</span>
            <span>Scoped to this run</span>
          </div>
        </div>
      </aside>
    </>
  );
};

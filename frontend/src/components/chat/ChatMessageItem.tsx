import React from 'react';
import { AlertCircle, Bot, RotateCcw, ShieldCheck, User } from 'lucide-react';
import { ChatMessageItem as MessageItem, CitationItem } from '@/services/chatApi';
import { MarkdownContent } from './MarkdownContent';
import { CitationChips } from './CitationChips';

interface ChatMessageItemProps {
  message: MessageItem;
  isStreaming?: boolean;
  onSelectCitation: (citation: CitationItem) => void;
  onRetry?: () => void;
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({
  message,
  isStreaming = false,
  onSelectCitation,
  onRetry,
}) => {
  const isUser = message.role === 'user';
  const hasError = message.isError || (!isUser && !isStreaming && !message.content);

  return (
    <div
      className={`flex gap-3.5 py-4 ${
        isUser ? 'justify-end' : 'justify-start'
      }`}
      role="article"
      aria-label={`${isUser ? 'User' : 'Assistant'} message`}
    >
      {!isUser && (
        <div className={`flex items-center justify-center h-8 w-8 rounded-xl shrink-0 mt-0.5 shadow-sm ${
          hasError
            ? 'bg-rose-500/15 border border-rose-500/30 text-rose-300'
            : 'bg-purple-500/15 border border-purple-500/30 text-purple-300'
        }`}>
          <Bot className="h-4 w-4" />
        </div>
      )}

      <div
        className={`max-w-[85%] md:max-w-[78%] flex flex-col ${
          isUser ? 'items-end' : 'items-start'
        }`}
      >
        <div
          className={`rounded-2xl px-4 py-3 shadow-sm ${
            isUser
              ? 'bg-indigo-600/25 border border-indigo-500/35 text-white rounded-tr-sm selection:bg-indigo-500/50'
              : hasError
                ? 'bg-rose-950/20 border border-rose-500/30 text-rose-200 rounded-tl-sm w-full'
                : 'bg-[#131828] border border-white/[0.08] text-white/90 rounded-tl-sm w-full'
          }`}
          aria-live={!isUser && isStreaming ? 'polite' : undefined}
        >
          {isUser ? (
            <div className="text-sm leading-relaxed whitespace-pre-wrap break-words">
              {message.content}
            </div>
          ) : hasError ? (
            <div className="space-y-2.5 py-0.5">
              <div className="flex items-center gap-2 text-xs font-medium text-rose-300">
                <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{message.errorMessage || 'An error occurred while generating the response.'}</span>
              </div>
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/40 transition cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Retry</span>
                </button>
              )}
            </div>
          ) : (
            <div>
              {message.content ? (
                <MarkdownContent content={message.content} />
              ) : isStreaming ? (
                <div className="flex items-center gap-2.5 text-xs text-indigo-300/80 py-1" aria-label="Analyzing documents and checking compliance">
                  <div className="flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: '300ms' }} />
                  </div>
                  <span className="font-medium">Analyzing documents & checking compliance...</span>
                </div>
              ) : null}

              {isStreaming && message.content && (
                <span
                  className="inline-block w-2 h-4 ml-1 bg-indigo-400 animate-pulse align-middle"
                  aria-label="Generating response"
                />
              )}
            </div>
          )}

          {/* Verification Badge & Source Citations */}
          {!isUser && !hasError && message.citations && message.citations.length > 0 && (
            <div className="mt-3 pt-2.5 border-t border-white/[0.08] space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-400 font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Answers verified from document sources</span>
              </div>
              <CitationChips
                citations={message.citations}
                onSelectCitation={onSelectCitation}
              />
            </div>
          )}
        </div>

        {/* Timestamp */}
        <span className="text-[10px] text-white/35 mt-1 px-1">
          {formatMessageTime(message.created_at)}
        </span>
      </div>

      {isUser && (
        <div className="flex items-center justify-center h-8 w-8 rounded-xl bg-indigo-500/20 border border-indigo-500/30 text-indigo-300 shrink-0 mt-0.5 shadow-sm">
          <User className="h-4 w-4" />
        </div>
      )}
    </div>
  );
};

function formatMessageTime(dateString: string): string {
  try {
    const d = new Date(dateString);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}


import React, { useEffect, useRef } from 'react';
import { ArrowUpIcon, Paperclip, PlusIcon, RotateCcw, Sparkles, Square, X } from 'lucide-react';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';

export const SUGGESTED_CHIPS = [
  'Summarize the findings',
  'Which rules failed?',
  'Is the interest rate legal?',
  'What should I fix?',
];

interface ChatComposerProps {
  input: string;
  setInput: (value: string) => void;
  isStreaming: boolean;
  hasError: boolean;
  onSend: () => void;
  onStop: () => void;
  onRetry: () => void;
  placeholder?: string;
  scopeLabel?: string;
  contextFindingId?: string | null;
  onClearContextFinding?: () => void;
  onSelectSuggestedQuestion?: (question: string) => void;
  onAttachClick?: () => void;
}

export const ChatComposer: React.FC<ChatComposerProps> = ({
  input,
  setInput,
  isStreaming,
  hasError,
  onSend,
  onStop,
  onRetry,
  placeholder = 'Ask a question about this portfolio...',
  scopeLabel,
  contextFindingId,
  onClearContextFinding,
  onSelectSuggestedQuestion,
  onAttachClick,
}) => {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Auto-resize textarea height
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [input]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (!isStreaming && input.trim()) {
        onSend();
      }
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-4 pb-4 pt-2 space-y-2">
      {/* Context Finding Chip and Suggested Questions */}
      <div className="flex flex-wrap items-center gap-1.5 px-1">
        {contextFindingId && (
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 border border-indigo-500/40 text-indigo-300">
            <span className="text-[10px] uppercase tracking-wider text-indigo-400 font-bold">Context:</span>
            <span className="font-mono">{contextFindingId}</span>
            {onClearContextFinding && (
              <button
                type="button"
                onClick={onClearContextFinding}
                className="hover:text-white p-0.5 rounded transition"
                title="Clear finding context"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        {SUGGESTED_CHIPS.map((chip) => (
          <button
            key={chip}
            type="button"
            onClick={() => onSelectSuggestedQuestion?.(chip)}
            disabled={isStreaming}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-[#141928] hover:bg-white/[0.08] text-white/70 hover:text-white border border-white/[0.08] hover:border-indigo-500/30 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Sparkles className="w-3 h-3 text-indigo-400 shrink-0" />
            <span>{chip}</span>
          </button>
        ))}
      </div>

      {hasError && !isStreaming && (
        <div className="flex items-center justify-between px-3.5 py-2 rounded-xl bg-rose-500/10 border border-rose-500/25 text-rose-300 text-xs">
          <span>An error occurred while generating the response.</span>
          <button
            type="button"
            onClick={onRetry}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 font-semibold transition cursor-pointer"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* V0-styled chat input container */}
      <div className="relative bg-neutral-900 rounded-xl border border-neutral-800 shadow-xl transition-all focus-within:border-neutral-700">
        <div className="overflow-y-auto">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            rows={1}
            disabled={isStreaming}
            className={cn(
              "w-full px-4 py-3",
              "resize-none",
              "bg-transparent",
              "border-none",
              "text-white text-sm",
              "focus:outline-none",
              "focus-visible:ring-0 focus-visible:ring-offset-0",
              "placeholder:text-neutral-500 placeholder:text-sm",
              "min-h-[60px]"
            )}
            style={{
              overflow: 'hidden',
            }}
            aria-label="Chat input"
          />
        </div>

        <div className="flex items-center justify-between p-3 border-t border-neutral-800/50">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onAttachClick}
              className="group p-2 hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
              title="Attach file or context"
              aria-label="Attach file"
            >
              <Paperclip className="w-4 h-4 text-white" />
              <span className="text-xs text-zinc-400 hidden group-hover:inline transition-opacity">
                Attach
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {scopeLabel && (
              <div
                className="px-2 py-1 rounded-lg text-sm text-zinc-400 border border-dashed border-zinc-700 flex items-center justify-between gap-1"
                title={`Scoped to ${scopeLabel}`}
              >
                <PlusIcon className="w-4 h-4" />
                <span className="truncate max-w-[140px]">{scopeLabel}</span>
              </div>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={onStop}
                className="px-2.5 py-1.5 rounded-lg text-sm transition-colors border border-rose-500/40 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 flex items-center gap-1.5 cursor-pointer"
                title="Stop generating"
                aria-label="Stop generating"
              >
                <Square className="w-3.5 h-3.5 fill-rose-300" />
                <span className="text-xs font-medium">Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onSend}
                disabled={!input.trim()}
                className={cn(
                  "px-1.5 py-1.5 rounded-lg text-sm transition-colors border border-zinc-700 hover:border-zinc-600 hover:bg-zinc-800 flex items-center justify-between gap-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40",
                  input.trim()
                    ? "bg-white text-black hover:bg-neutral-200"
                    : "text-zinc-400"
                )}
                title="Send message (Enter)"
                aria-label="Send message"
              >
                <ArrowUpIcon
                  className={cn(
                    "w-4 h-4",
                    input.trim() ? "text-black" : "text-zinc-400"
                  )}
                />
                <span className="sr-only">Send</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Helper hint */}
      <div className="flex items-center justify-between text-[11px] text-neutral-500 px-2 mt-1.5">
        <span>Enter to send • Shift + Enter for newline</span>
      </div>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Check, Copy, FileText, Layers, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CitationItem } from '@/services/chatApi';

interface CitationDetailDrawerProps {
  citation: CitationItem | null;
  runId?: string | null;
  onClose: () => void;
}

export const CitationDetailDrawer: React.FC<CitationDetailDrawerProps> = ({
  citation,
  runId,
  onClose,
}) => {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  if (!citation) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(citation.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Construct Document Review URL if document_id or runId is available
  const reviewUrl = citation.document_id
    ? runId
      ? `/review?runId=${runId}&documentId=${citation.document_id}`
      : `/review?documentId=${citation.document_id}`
    : runId
      ? `/review?runId=${runId}`
      : '/review';

  return (
    <aside
      className="fixed inset-y-0 right-0 z-50 w-full sm:w-[420px] md:w-[460px] bg-[#101423] border-l border-white/[0.1] shadow-2xl flex flex-col transform transition-transform duration-200 ease-out"
      aria-labelledby="citation-drawer-title"
      role="dialog"
      aria-modal="true"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08] bg-white/[0.02]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-indigo-500/15 text-indigo-400 shrink-0">
            <FileText className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <h2 id="citation-drawer-title" className="text-xs font-semibold text-white truncate">
              {citation.document_name}
            </h2>
            <div className="flex items-center gap-2 text-[11px] text-white/45 mt-0.5">
              <span className="font-mono text-indigo-300/80">{citation.chunk_id}</span>
              {citation.page_number && (
                <>
                  <span>•</span>
                  <span>Page {citation.page_number}</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="flex items-center justify-center h-8 w-8 rounded-md text-white/40 hover:text-white hover:bg-white/[0.08] transition"
          title="Close drawer (Esc)"
          aria-label="Close drawer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 subtle-scrollbar">
        {/* Source metadata card */}
        <div className="rounded-xl border border-white/[0.08] bg-white/[0.02] p-3.5 space-y-2 text-xs">
          <div className="flex items-center justify-between">
            <span className="text-white/40 text-[11px] font-medium uppercase tracking-wider">Document Name</span>
            <span className="text-white/90 font-medium truncate max-w-[200px]">{citation.document_name}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-white/40 text-[11px] font-medium uppercase tracking-wider">Chunk Index</span>
            <span className="text-white/90 font-mono">#{citation.chunk_index}</span>
          </div>
          {citation.document_id && (
            <div className="flex items-center justify-between">
              <span className="text-white/40 text-[11px] font-medium uppercase tracking-wider">Document ID</span>
              <span className="text-white/60 font-mono text-[10px] truncate max-w-[180px]">{citation.document_id}</span>
            </div>
          )}
        </div>

        {/* Chunk text content */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold text-white/80 flex items-center gap-1.5">
              <Layers className="h-3.5 w-3.5 text-indigo-400" />
              Source Chunk Content
            </label>
            <button
              onClick={handleCopy}
              className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white transition px-2 py-0.5 rounded hover:bg-white/[0.06]"
              title="Copy excerpt"
            >
              {copied ? (
                <>
                  <Check className="h-3 w-3 text-emerald-400" />
                  <span className="text-emerald-400">Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-3 w-3" />
                  <span>Copy</span>
                </>
              )}
            </button>
          </div>
          <div className="rounded-xl border border-white/[0.08] bg-[#090c16] p-4 text-xs font-mono leading-relaxed text-indigo-200/90 whitespace-pre-wrap selection:bg-indigo-500/30">
            {citation.text || 'No text preview available for this chunk.'}
          </div>
        </div>

        {/* Link to Document Review */}
        <div className="pt-2">
          <Link
            to={reviewUrl}
            className="flex items-center justify-center gap-2 w-full py-2.5 px-4 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-600/20 transition-colors"
          >
            <span>Open in Document Review</span>
            <ArrowUpRight className="h-4 w-4" />
          </Link>
          <p className="text-[11px] text-white/40 text-center mt-2">
            Inspect extracted claims, matched rules, and full document pages.
          </p>
        </div>
      </div>
    </aside>
  );
};

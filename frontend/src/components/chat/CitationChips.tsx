import React from 'react';
import { Bookmark, FileText } from 'lucide-react';
import { CitationItem } from '@/services/chatApi';

interface CitationChipsProps {
  citations: CitationItem[];
  onSelectCitation: (citation: CitationItem) => void;
}

export const CitationChips: React.FC<CitationChipsProps> = ({
  citations,
  onSelectCitation,
}) => {
  if (!citations || citations.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-[10px] uppercase tracking-wider font-semibold text-white/40 flex items-center gap-1 mr-1">
        <Bookmark className="h-3 w-3 text-indigo-400" />
        Sources ({citations.length}):
      </span>
      {citations.map((c, idx) => (
        <button
          key={`${c.document_name}-${c.chunk_id}-${idx}`}
          onClick={() => onSelectCitation(c)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-300 hover:text-indigo-200 border border-indigo-500/25 transition cursor-pointer group focus-ring"
          title={`Click to inspect excerpt from ${c.document_name} (${c.clause_ref || c.chunk_id})`}
          aria-label={`Citation: ${c.rule_id ? `Rule ${c.rule_id}` : ''} ${c.document_name}, ${c.chunk_id}`}
        >
          <FileText className="h-3 w-3 text-indigo-400 group-hover:text-indigo-300 shrink-0" />
          {c.rule_id && (
            <span className="px-1 py-0.2 rounded bg-indigo-500/30 text-indigo-200 font-mono text-[10px] font-bold">
              {c.rule_id}
            </span>
          )}
          <span className="truncate max-w-[130px]">{c.document_name}</span>
          <span className="text-[10px] font-mono text-indigo-400/80">[{c.clause_ref || c.chunk_id}]</span>
          <span className="text-[10px] text-indigo-300 group-hover:text-white underline underline-offset-2 ml-0.5">
            View in document ↗
          </span>
        </button>
      ))}
    </div>
  );
};


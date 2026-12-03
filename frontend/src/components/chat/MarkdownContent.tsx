import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface MarkdownContentProps {
  content: string;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({ content }) => {
  const elements = parseMarkdown(content);
  return <div className="space-y-3 text-sm leading-relaxed text-white/90 break-words">{elements}</div>;
};

function parseMarkdown(text: string): React.ReactNode[] {
  if (!text) return [];

  const lines = text.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];

    // 1. Fenced Code Block
    if (line.trim().startsWith('```')) {
      const lang = line.trim().slice(3).trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      nodes.push(
        <CodeBlock key={`code-${nodes.length}`} code={codeLines.join('\n')} language={lang || 'text'} />
      );
      continue;
    }

    // 2. Table Block
    if (line.trim().startsWith('|') && line.trim().endsWith('|')) {
      const tableLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('|') && lines[i].trim().endsWith('|')) {
        tableLines.push(lines[i].trim());
        i++;
      }
      nodes.push(
        <TableBlock key={`table-${nodes.length}`} lines={tableLines} />
      );
      continue;
    }

    // 3. Headings
    if (line.startsWith('# ')) {
      nodes.push(
        <h1 key={`h1-${nodes.length}`} className="text-lg font-bold text-white mt-3 mb-1">
          {renderInline(line.slice(2))}
        </h1>
      );
      i++;
      continue;
    }
    if (line.startsWith('## ')) {
      nodes.push(
        <h2 key={`h2-${nodes.length}`} className="text-base font-semibold text-white/95 mt-2.5 mb-1">
          {renderInline(line.slice(3))}
        </h2>
      );
      i++;
      continue;
    }
    if (line.startsWith('### ')) {
      nodes.push(
        <h3 key={`h3-${nodes.length}`} className="text-sm font-semibold text-indigo-300 mt-2 mb-0.5">
          {renderInline(line.slice(4))}
        </h3>
      );
      i++;
      continue;
    }

    // 4. Blockquotes
    if (line.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith('> ')) {
        quoteLines.push(lines[i].slice(2));
        i++;
      }
      nodes.push(
        <blockquote
          key={`quote-${nodes.length}`}
          className="border-l-2 border-indigo-500/60 pl-3 py-1 italic text-white/70 text-xs bg-indigo-500/[0.04] rounded-r my-2"
        >
          {quoteLines.map((ql, qIdx) => (
            <p key={qIdx}>{renderInline(ql)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // 5. Unordered Lists
    if (/^\s*[-*]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      nodes.push(
        <ul key={`ul-${nodes.length}`} className="list-disc list-outside pl-5 space-y-1 text-white/85">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // 6. Ordered Lists
    if (/^\s*\d+\.\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      nodes.push(
        <ol key={`ol-${nodes.length}`} className="list-decimal list-outside pl-5 space-y-1 text-white/85">
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // 7. Empty line
    if (!line.trim()) {
      i++;
      continue;
    }

    // 8. Regular paragraph
    nodes.push(
      <p key={`p-${nodes.length}`} className="leading-relaxed">
        {renderInline(line)}
      </p>
    );
    i++;
  }

  return nodes;
}

/**
 * Render inline tokens: bold, italic, code, links, and source citations
 */
function renderInline(text: string): React.ReactNode {
  // Pattern matching: code (`...`), bold (**...**), citations ([Doc, chunk x]), links ([text](url))
  const parts: React.ReactNode[] = [];
  let remaining = text;
  let keyIndex = 0;

  while (remaining.length > 0) {
    // 1. Inline code: `...`
    const codeMatch = remaining.match(/^(.*?)`([^`]+)`(.*)$/s);
    // 2. Bold: **...**
    const boldMatch = remaining.match(/^(.*?)\*\*([^*]+)\*\*(.*)$/s);
    // 3. Italic: *...*
    const italicMatch = remaining.match(/^(.*?)\*([^*]+)\*(.*)$/s);
    // 4. Citation pattern: [Doc, chunk x] or [Doc, page x]
    const citationMatch = remaining.match(/^(.*?)(\[[a-zA-Z0-9_\-\.\s]+,\s*(?:chunk|page)\s*\d+\])(.*)$/s);

    // Find the earliest match
    const candidates = [
      codeMatch ? { type: 'code', index: codeMatch[1].length, match: codeMatch } : null,
      boldMatch ? { type: 'bold', index: boldMatch[1].length, match: boldMatch } : null,
      italicMatch ? { type: 'italic', index: italicMatch[1].length, match: italicMatch } : null,
      citationMatch ? { type: 'citation', index: citationMatch[1].length, match: citationMatch } : null,
    ].filter(Boolean) as Array<{ type: string; index: number; match: RegExpMatchArray }>;

    if (candidates.length === 0) {
      parts.push(remaining);
      break;
    }

    candidates.sort((a, b) => a.index - b.index);
    const first = candidates[0];

    // Push preceding text
    if (first.match[1]) {
      parts.push(first.match[1]);
    }

    if (first.type === 'code') {
      parts.push(
        <code
          key={`inline-code-${keyIndex++}`}
          className="px-1.5 py-0.5 rounded bg-white/[0.08] text-indigo-300 font-mono text-xs border border-white/[0.06]"
        >
          {first.match[2]}
        </code>
      );
      remaining = first.match[3];
    } else if (first.type === 'bold') {
      parts.push(
        <strong key={`bold-${keyIndex++}`} className="font-semibold text-white">
          {first.match[2]}
        </strong>
      );
      remaining = first.match[3];
    } else if (first.type === 'italic') {
      parts.push(
        <em key={`italic-${keyIndex++}`} className="italic text-white/85">
          {first.match[2]}
        </em>
      );
      remaining = first.match[3];
    } else if (first.type === 'citation') {
      parts.push(
        <span
          key={`inline-cite-${keyIndex++}`}
          className="inline-flex items-center px-1.5 py-0.2 rounded text-xs font-mono font-medium bg-indigo-500/15 text-indigo-300 border border-indigo-500/25"
        >
          {first.match[2]}
        </span>
      );
      remaining = first.match[3];
    }
  }

  return parts;
}

const CodeBlock: React.FC<{ code: string; language: string }> = ({ code, language }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-white/[0.1] bg-[#080b14] text-xs">
      <div className="flex items-center justify-between px-3 py-1.5 bg-white/[0.04] border-b border-white/[0.06]">
        <span className="font-mono text-[11px] text-white/50 uppercase tracking-wider">{language}</span>
        <button
          onClick={handleCopy}
          className="flex items-center gap-1 text-[11px] text-white/50 hover:text-white transition px-2 py-0.5 rounded hover:bg-white/[0.06]"
          title="Copy code to clipboard"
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
      <pre className="p-3 overflow-x-auto text-indigo-200 font-mono leading-relaxed selection:bg-indigo-500/30">
        <code>{code}</code>
      </pre>
    </div>
  );
};

const TableBlock: React.FC<{ lines: string[] }> = ({ lines }) => {
  if (lines.length === 0) return null;

  const parseRow = (line: string) =>
    line
      .split('|')
      .slice(1, -1)
      .map((cell) => cell.trim());

  const headerRow = parseRow(lines[0]);
  const hasSeparator = lines.length > 1 && lines[1].includes('-');
  const bodyRows = lines.slice(hasSeparator ? 2 : 1).map(parseRow);

  return (
    <div className="my-3 overflow-x-auto rounded-lg border border-white/[0.1] bg-white/[0.02]">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-white/[0.1] bg-white/[0.05]">
            {headerRow.map((h, i) => (
              <th key={i} className="px-3 py-2 font-semibold text-white/90">
                {renderInline(h)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-white/[0.04]">
          {bodyRows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-white/[0.02] transition-colors">
              {row.map((cell, cIdx) => (
                <td key={cIdx} className="px-3 py-2 text-white/80">
                  {renderInline(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

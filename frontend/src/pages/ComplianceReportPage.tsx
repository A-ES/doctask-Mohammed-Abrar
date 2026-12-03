import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate, useSearchParams, useLocation, Link } from 'react-router-dom';
import {
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Clock,
  Printer,
  Download,
  Copy,
  Check,
  FileText,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ArrowLeft,
  FileSpreadsheet,
  Info,
  Layers,
  Sparkles,
  RefreshCw,
  Eye,
  MessageSquare,
} from 'lucide-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useCountUp } from '@/hooks/useCountUp';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

// ─── Interfaces ─────────────────────────────────────────────────────────────

interface RuleCheck {
  rule_id: string;
  rule_description: string;
  threshold: string;
  value_found: string;
  verdict: 'COMPLIANT' | 'VIOLATION' | 'NEEDS_REVIEW' | string;
  explanation: string;
  evidence: {
    quote?: string;
    start_offset?: number;
    end_offset?: number;
    clause_ref?: string | null;
    document_name?: string;
    formula?: string;
  };
  recommended_action: string;
}

interface KeyTerm {
  field: string;
  value: string;
  normalized_value?: any;
  quote?: string;
  start_offset?: number;
  end_offset?: number;
  clause?: string | null;
  confidence?: number;
}

interface AuditItem {
  id: string;
  item_type: string;
  summary: string;
  status: string;
  decision: string | null;
  decided_at: string | null;
  reviewer_id: string | null;
  justification: string | null;
  queued_at?: string | null;
}

interface ComplianceReportData {
  run_id: string;
  status: string;
  ready: boolean;
  generated_at: string;
  document_info: {
    filename: string;
    document_type: string;
    text_length: number;
    pages: number;
    text?: string;
  };
  document_text?: string;
  overall_verdict: 'COMPLIANT' | 'NON-COMPLIANT' | 'REQUIRES REVIEW' | string;
  risk_score: {
    score: number;
    label: 'Low' | 'Medium' | 'High' | string;
    breakdown: Array<{
      rule_id: string;
      points: number;
      verdict: string;
      reason: string;
    }>;
  };
  summary: string[];
  key_terms: KeyTerm[];
  checks: RuleCheck[];
  needs_review: Array<{
    rule_id: string;
    description: string;
    explanation: string;
    recommended_action: string;
  }>;
  evidence: Array<{
    quote: string;
    start_offset: number;
    end_offset: number;
    clause_ref?: string | null;
    document_name?: string;
  }>;
  technical: {
    duration_ms: number;
    nodes_completed: number;
    nodes_total: number;
    total_tokens: number;
    total_input_tokens?: number;
    total_output_tokens?: number;
    cost_usd: number;
    playbook_version: string;
    llm_provider: string;
  };
  audit_trail: AuditItem[];
}

interface PortfolioDocument {
  run_id: string;
  document_id?: string | null;
  filename: string;
  document_type: string;
  overall_verdict: string;
  risk_score: number;
  risk_label: string;
  issues: string[];
  needs_review_count: number;
  status: string;
  current_stage?: string;
  completed_stages?: number;
  total_stages?: number;
  duration_ms?: number;
  cost_usd?: number;
  generated_at: string;
}

interface PortfolioReportData {
  portfolio_name: string;
  pile_id?: string | null;
  total_documents: number;
  completed_documents?: number;
  active_count?: number;
  unrun_count?: number;
  is_processing?: boolean;
  compliant_count: number;
  non_compliant_count: number;
  needs_review_count: number;
  average_risk_score: number;
  total_duration_ms?: number;
  total_cost_usd?: number;
  documents: PortfolioDocument[];
}

// ─── Component ─────────────────────────────────────────────────────────────

export interface ComplianceReportPageProps {
  runIdProp?: string;
  runStatusProp?: string;
  embedded?: boolean;
  onAskAI?: (question?: string) => void;
}

export const ComplianceReportPage: React.FC<ComplianceReportPageProps> = ({
  runIdProp,
  runStatusProp,
  embedded = false,
  onAskAI,
}) => {
  const { id: paramId } = useParams<{ id: string }>();
  const id = runIdProp || paramId;
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();

  const pileId = searchParams.get('pileId');
  const normalizedPath = location.pathname.replace(/\/+$/, '');
  const isPortfolio =
    id === 'portfolio' ||
    (!runIdProp &&
      (normalizedPath === '/reviews/portfolio' ||
        normalizedPath === '/review/portfolio'));

  // State
  const [report, setReport] = useState<ComplianceReportData | null>(null);
  const [portfolio, setPortfolio] = useState<PortfolioReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [technicalOpen, setTechnicalOpen] = useState(false);
  const [activeSection, setActiveSection] = useState('summary');
  const [activeHighlightId, setActiveHighlightId] = useState<string | null>(null);

  // Decision state for manual review items
  const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
  const [decisionSubmitting, setDecisionSubmitting] = useState<Record<string, boolean>>({});
  const [startingPortfolioRun, setStartingPortfolioRun] = useState(false);

  const evidenceRef = useRef<HTMLDivElement>(null);

  // Animated numerical score count-up
  const animatedScore = useCountUp(report?.risk_score?.score ?? 0, 600);
  const animatedAvgRisk = useCountUp(portfolio?.average_risk_score ?? 0, 600);

  // Fetch report data
  const loadData = async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) {
      setLoading(true);
      setError(null);
    }

    try {
      if (isPortfolio) {
        const url = pileId
          ? `${BASE_URL}/api/v1/runs/portfolio?pileId=${encodeURIComponent(pileId)}`
          : `${BASE_URL}/api/v1/runs/portfolio`;
        const res = await fetch(url);
        if (!res.ok) {
          // Fallback to legacy
          const fallbackRes = await fetch(
            `${BASE_URL}/runs/portfolio${pileId ? `?pileId=${encodeURIComponent(pileId)}` : ''}`
          );
          if (!fallbackRes.ok) {
            throw new Error(
              `Portfolio fetch error: ${fallbackRes.statusText || res.statusText || fallbackRes.status}`
            );
          }
          const data = await fallbackRes.json();
          setPortfolio(data);
        } else {
          const data = await res.json();
          setPortfolio(data);
        }
      } else if (id) {
        const res = await fetch(`${BASE_URL}/api/v1/runs/${id}/report`);
        if (!res.ok) {
          // Fallback to /runs/{id}/report
          const fallbackRes = await fetch(`${BASE_URL}/runs/${id}/report`);
          if (!fallbackRes.ok) throw new Error(`Report fetch error: ${res.statusText}`);
          const data = await fallbackRes.json();
          if (data?.ready === false && !data?.overall_verdict) {
            setError(data.message || 'Pipeline has not completed yet.');
            setReport(null);
          } else {
            setReport(data);
          }
        } else {
          const data = await res.json();
          if (data?.ready === false && !data?.overall_verdict) {
            setError(data.message || 'Pipeline has not completed yet.');
            setReport(null);
          } else {
            setReport(data);
          }
        }
      }
    } catch (err: any) {
      if (!opts?.silent) {
        setError(err?.message || 'Failed to load report data');
      }
    } finally {
      if (!opts?.silent) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadData();
  }, [id, pileId, isPortfolio, runStatusProp]);

  // Live poll portfolio view while any document in the batch is still queued or running
  useEffect(() => {
    if (!isPortfolio || !portfolio?.is_processing) return;
    const timer = setInterval(() => {
      loadData({ silent: true });
    }, 2000);
    return () => clearInterval(timer);
  }, [isPortfolio, portfolio?.is_processing, pileId]);

  // Scrollspy for TOC
  useEffect(() => {
    if (isPortfolio) return;

    const sections = [
      'summary',
      'key-terms',
      'checks',
      'decisions',
      'evidence',
      'audit-trail',
      'technical',
    ];

    const handleScroll = () => {
      const scrollPos = window.scrollY + 180;
      for (const sectionId of sections) {
        const el = document.getElementById(sectionId);
        if (el) {
          const top = el.offsetTop;
          const height = el.offsetHeight;
          if (scrollPos >= top && scrollPos < top + height) {
            setActiveSection(sectionId);
            break;
          }
        }
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isPortfolio]);

  // Jump to document passage and highlight
  const scrollToEvidence = (targetId: string) => {
    setActiveHighlightId(targetId);
    const targetElement = document.getElementById(targetId);
    if (targetElement) {
      targetElement.scrollIntoView({ behavior: 'smooth', block: 'center' });
      // Clear highlight after 3 seconds
      setTimeout(() => {
        setActiveHighlightId(null);
      }, 3500);
    } else if (evidenceRef.current) {
      evidenceRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  // Copy Executive Summary
  const handleCopySummary = async () => {
    if (!report?.summary) return;
    try {
      const text = report.summary.join('\n\n');
      await navigator.clipboard.writeText(text);
      setCopySuccess(true);
      setTimeout(() => setCopySuccess(false), 2500);
    } catch (err) {
      console.error('Failed to copy', err);
    }
  };

  // Export CSV
  const handleExportCSV = () => {
    if (!report) return;
    const headers = [
      'Rule ID',
      'Rule Description',
      'Threshold',
      'Value Found',
      'Verdict',
      'Explanation',
      'Recommended Action',
      'Evidence Quote',
    ];

    const rows = report.checks.map((c) => [
      `"${c.rule_id}"`,
      `"${(c.rule_description || '').replace(/"/g, '""')}"`,
      `"${(c.threshold || '').replace(/"/g, '""')}"`,
      `"${(c.value_found || '').replace(/"/g, '""')}"`,
      `"${c.verdict}"`,
      `"${(c.explanation || '').replace(/"/g, '""')}"`,
      `"${(c.recommended_action || '').replace(/"/g, '""')}"`,
      `"${(c.evidence?.quote || '').replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${report.document_info.filename || 'compliance'}_findings.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Download Word (.doc HTML format natively opened by MS Word / Google Docs)
  const handleDownloadWord = () => {
    if (!report) return;
    const filename = report.document_info.filename || 'Compliance_Report';

    const htmlContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
      <head>
        <meta charset='utf-8'>
        <title>${filename} Compliance Report</title>
        <style>
          body { font-family: Calibri, Arial, sans-serif; font-size: 11pt; color: #1e293b; line-height: 1.5; margin: 1.5in; }
          h1 { color: #1e1b4b; font-size: 20pt; border-bottom: 2pt solid #6366f1; padding-bottom: 6pt; margin-bottom: 12pt; }
          h2 { color: #312e81; font-size: 14pt; margin-top: 16pt; margin-bottom: 6pt; border-bottom: 1pt solid #cbd5e1; padding-bottom: 4pt; }
          table { width: 100%; border-collapse: collapse; margin: 12pt 0; }
          th, td { border: 1pt solid #cbd5e1; padding: 6pt 8pt; font-size: 10pt; text-align: left; }
          th { background-color: #f1f5f9; color: #0f172a; font-weight: bold; }
          .badge-compliant { color: #047857; font-weight: bold; }
          .badge-violation { color: #b91c1c; font-weight: bold; }
          .badge-review { color: #b45309; font-weight: bold; }
          .callout { background-color: #f8fafc; border-left: 4pt solid #6366f1; padding: 10pt; margin: 10pt 0; }
          .disclaimer { font-size: 9pt; color: #64748b; font-style: italic; margin-top: 24pt; border-top: 1pt solid #cbd5e1; padding-top: 8pt; }
        </style>
      </head>
      <body>
        <h1>ANCHORA COMPLIANCE AUDIT REPORT</h1>
        <p><strong>Document:</strong> ${filename} | <strong>Type:</strong> ${report.document_info.document_type} | <strong>Date:</strong> ${new Date(report.generated_at).toLocaleDateString()}</p>
        <p><strong>Overall Verdict:</strong> <span class="${report.overall_verdict === 'COMPLIANT' ? 'badge-compliant' : 'badge-violation'}">${report.overall_verdict}</span> | <strong>Risk Score:</strong> ${report.risk_score.score}/100 (${report.risk_score.label})</p>
        
        <h2>Executive Summary</h2>
        <div class="callout">
          ${report.summary.map((s) => `<p>${s}</p>`).join('')}
        </div>

        <h2>Key Loan Terms</h2>
        <table>
          <tr><th>Term</th><th>Found Value</th><th>Clause Reference</th></tr>
          ${report.key_terms
        .map(
          (k) =>
            `<tr><td>${k.field}</td><td><strong>${k.value}</strong></td><td>${k.clause || '—'}</td></tr>`
        )
        .join('')}
        </table>

        <h2>Compliance Checks (Playbook MF-001..004)</h2>
        <table>
          <tr><th>Rule ID</th><th>Requirement</th><th>Found Value</th><th>Verdict</th><th>Action Required</th></tr>
          ${report.checks
        .map(
          (c) =>
            `<tr><td>${c.rule_id}</td><td>${c.threshold}</td><td>${c.value_found}</td><td>${c.verdict}</td><td>${c.recommended_action}</td></tr>`
        )
        .join('')}
        </table>

        <h2>Audit Trail</h2>
        <table>
          <tr><th>Timestamp</th><th>Action / Item</th><th>Reviewer</th><th>Decision</th><th>Justification</th></tr>
          ${report.audit_trail
        .map(
          (a) =>
            `<tr><td>${a.decided_at ? new Date(a.decided_at).toLocaleString() : '—'}</td><td>${a.summary}</td><td>${a.reviewer_id || 'System'}</td><td>${a.decision || a.status}</td><td>${a.justification || '—'}</td></tr>`
        )
        .join('')}
        </table>

        <div class="disclaimer">
          Compliance Notice: This report provides automated regulatory decision support under RBI NBFC-MFI guidelines. It does not constitute a final legal determination.
        </div>
      </body>
      </html>
    `;

    const blob = new Blob(['\ufeff', htmlContent], {
      type: 'application/msword',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filename}_Compliance_Report.doc`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Handle inline decision on ambiguous items
  const handleDecision = async (itemId: string, decision: 'approved' | 'rejected') => {
    setDecisionSubmitting((prev) => ({ ...prev, [itemId]: true }));
    try {
      const note = decisionNotes[itemId] || 'Decided via Compliance Report interface';
      const res = await fetch(`${BASE_URL}/approval/items/${itemId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          justification: note,
          reviewer_id: 'Alex Morgan (Compliance Officer)',
        }),
      });

      if (res.ok) {
        // Optimistically update local audit trail
        setReport((prev) => {
          if (!prev) return prev;
          const updatedAudit = [
            {
              id: itemId,
              item_type: 'finding',
              summary: `Officer manually ${decision} item`,
              status: decision,
              decision,
              decided_at: new Date().toISOString(),
              reviewer_id: 'Alex Morgan (Compliance Officer)',
              justification: note,
            },
            ...prev.audit_trail,
          ];
          return {
            ...prev,
            audit_trail: updatedAudit,
            needs_review: prev.needs_review.filter((_, idx) => String(idx) !== itemId),
          };
        });
      }
    } catch (e) {
      console.error('Decision submission error', e);
    } finally {
      setDecisionSubmitting((prev) => ({ ...prev, [itemId]: false }));
    }
  };

  const handleStartPortfolioRun = async () => {
    if (!pileId) return;
    try {
      setStartingPortfolioRun(true);
      const res = await fetch(`${BASE_URL}/runs/start`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pile_id: pileId }),
      });
      if (!res.ok) {
        throw new Error(`Failed to start portfolio analysis (${res.status})`);
      }
      await loadData({ silent: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start portfolio analysis');
    } finally {
      setStartingPortfolioRun(false);
    }
  };

  // ─── Loading State ────────────────────────────────────────────────────────
  if (loading) {
    return (
      <div className="min-h-screen bg-[#080b14] text-white p-6 md:p-8">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header Skeleton */}
          <div className="flex flex-wrap items-center justify-between pb-6 border-b border-white/[0.08] gap-4">
            <div className="space-y-2">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-8 w-64 md:w-80" />
              <Skeleton className="h-4 w-44" />
            </div>
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-24 rounded-lg" />
              <Skeleton className="h-9 w-24 rounded-lg" />
              <Skeleton className="h-9 w-32 rounded-lg" />
            </div>
          </div>

          <div className="flex gap-8">
            {/* TOC Skeleton (desktop) */}
            <div className="hidden lg:block w-56 space-y-2 shrink-0">
              <Skeleton className="h-4 w-24 mb-3" />
              {[...Array(6)].map((_, i) => (
                <Skeleton key={i} className="h-8 w-full rounded-lg" />
              ))}
            </div>

            {/* Main Content Skeleton */}
            <div className="flex-1 space-y-6 min-w-0">
              {/* Verdict & Risk Card Skeleton */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0f1424]/80 p-6 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-40" />
                  <Skeleton className="h-8 w-52 rounded-lg" />
                </div>
                <div className="flex items-center gap-4">
                  <Skeleton className="h-16 w-32 rounded-xl" />
                </div>
              </div>

              {/* Executive Summary Box Skeleton */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0f1424]/80 p-6 space-y-3">
                <Skeleton className="h-5 w-48 mb-4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-4/6" />
              </div>

              {/* Key Terms Table Skeleton */}
              <div className="rounded-xl border border-white/[0.08] bg-[#0f1424]/80 p-6 space-y-4">
                <Skeleton className="h-5 w-40 mb-2" />
                {[...Array(5)].map((_, i) => (
                  <div key={i} className="flex justify-between items-center py-2 border-b border-white/[0.04]">
                    <Skeleton className="h-4 w-36" />
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-4 w-20" />
                  </div>
                ))}
              </div>

              {/* Checks Cards Skeleton */}
              <div className="space-y-4">
                <Skeleton className="h-5 w-48" />
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="rounded-xl border border-white/[0.08] bg-[#0f1424]/80 p-5 space-y-3">
                    <div className="flex justify-between items-center">
                      <Skeleton className="h-5 w-44" />
                      <Skeleton className="h-6 w-24 rounded-full" />
                    </div>
                    <Skeleton className="h-3 w-3/4" />
                    <Skeleton className="h-10 w-full rounded-lg" />
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ─── Error State ──────────────────────────────────────────────────────────
  if (error || (!report && !portfolio)) {
    return (
      <div className="min-h-screen bg-[#080b14] text-white flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-2xl bg-[#0f1424] border border-rose-500/25 text-center shadow-2xl">
          <div className="w-12 h-12 mx-auto mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center">
            <AlertTriangle className="w-6 h-6 text-rose-400" />
          </div>
          <h2 className="text-lg font-bold text-white mb-2">Report Not Ready</h2>
          <p className="text-sm text-zinc-300 mb-6 leading-relaxed">
            {error || 'No report data found. The document pipeline run may still be in progress or uninitialized.'}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={() => navigate('/pipeline')}
              className="px-4 py-2 rounded-lg border border-white/[0.1] bg-white/[0.04] hover:bg-white/[0.08] text-zinc-200 hover:text-white text-xs font-semibold transition"
            >
              Pipeline View
            </button>
            <button
              onClick={() => loadData()}
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ─── Portfolio View ───────────────────────────────────────────────────────
  if (isPortfolio && portfolio) {
    return (
      <div className="min-h-screen bg-[#080b14] text-white print:bg-white print:text-black">
        {/* Top Navbar */}
        <header className="border-b border-white/[0.08] bg-[#0c101d]/80 backdrop-blur sticky top-0 z-40 print:hidden">
          <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link
                to="/"
                className="p-2 rounded-lg hover:bg-white/[0.05] text-white/60 hover:text-white transition"
                title="Back to Portfolios"
              >
                <ArrowLeft className="w-4 h-4" />
              </Link>
              <div>
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-indigo-400" />
                  <span className="font-bold text-sm tracking-wide text-white/90">
                    PORTFOLIO COMPLIANCE REPORT
                  </span>
                </div>
                <span className="text-[11px] text-white/40 block">
                  {portfolio.portfolio_name} · Multi-Document Review
                </span>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {pileId && !portfolio.is_processing && portfolio.total_documents > 0 && (
                <button
                  type="button"
                  onClick={handleStartPortfolioRun}
                  disabled={startingPortfolioRun}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{startingPortfolioRun ? 'Starting…' : (portfolio.unrun_count ?? 0) > 0 ? 'Run AI Analysis' : 'Re-run All'}</span>
                </button>
              )}
              {portfolio.total_cost_usd != null && portfolio.total_cost_usd > 0 && (
                <span className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white/[0.04] border border-white/[0.08] text-[11px] font-mono text-zinc-300">
                  ${portfolio.total_cost_usd.toFixed(4)} · {((portfolio.total_duration_ms ?? 0) / 1000).toFixed(1)}s
                </span>
              )}
              <button
                onClick={() => window.print()}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/20 hover:bg-indigo-600/30 border border-indigo-500/30 text-indigo-300 text-xs font-semibold transition"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Portfolio</span>
              </button>
            </div>
          </div>
        </header>

        {/* Portfolio Content */}
        <main className="max-w-7xl mx-auto px-6 py-8 space-y-8">
          {/* Live Processing Progress Banner */}
          {portfolio.is_processing && (
            <div className="rounded-xl border border-indigo-500/30 bg-indigo-950/25 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <RefreshCw className="w-4 h-4 text-indigo-400 animate-spin" />
                  <div>
                    <p className="text-xs font-semibold text-white">
                      AI Compliance Analysis Running Across Portfolio
                    </p>
                    <p className="text-[11px] text-indigo-200/75">
                      {portfolio.completed_documents ?? 0} of {portfolio.total_documents} documents finished · updating live
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-indigo-300">
                  {Math.round(((portfolio.completed_documents ?? 0) / Math.max(1, portfolio.total_documents)) * 100)}%
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-indigo-500 transition-all duration-500"
                  style={{
                    width: `${Math.max(
                      8,
                      Math.round(((portfolio.completed_documents ?? 0) / Math.max(1, portfolio.total_documents)) * 100)
                    )}%`,
                  }}
                />
              </div>
            </div>
          )}
          {/* Portfolio Metric Cards */}
          <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
            <div className="p-4 rounded-xl bg-[#0f1424] border border-white/[0.06]">
              <span className="text-[11px] uppercase tracking-wider text-white/40 font-semibold block mb-1">
                Total Documents
              </span>
              <span className="text-2xl font-bold text-white font-mono">
                {portfolio.total_documents}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-emerald-950/20 border border-emerald-500/25">
              <span className="text-[11px] uppercase tracking-wider text-emerald-400/80 font-semibold block mb-1">
                Compliant
              </span>
              <span className="text-2xl font-bold text-emerald-300 font-mono">
                {portfolio.compliant_count}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-rose-950/20 border border-rose-500/25">
              <span className="text-[11px] uppercase tracking-wider text-rose-400/80 font-semibold block mb-1">
                Non-Compliant
              </span>
              <span className="text-2xl font-bold text-rose-300 font-mono">
                {portfolio.non_compliant_count}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/25">
              <span className="text-[11px] uppercase tracking-wider text-amber-400/80 font-semibold block mb-1">
                Requires Review
              </span>
              <span className="text-2xl font-bold text-amber-300 font-mono">
                {portfolio.needs_review_count}
              </span>
            </div>

            <div className="p-4 rounded-xl bg-indigo-950/20 border border-indigo-500/25">
              <span className="text-[11px] uppercase tracking-wider text-indigo-400/80 font-semibold block mb-1">
                Avg Risk Score
              </span>
              <span className="text-2xl font-bold text-indigo-300 font-mono">
                {animatedAvgRisk} / 100
              </span>
            </div>
          </div>

          {/* Portfolio Summary Table */}
          <div className="rounded-xl border border-white/[0.08] bg-[#0c101d] overflow-hidden shadow-xl">
            <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
              <div>
                <h3 className="font-bold text-sm text-white">Document Risk Register</h3>
                <p className="text-xs text-zinc-400">
                  Sorted by regulatory risk descending. Click any document to view its full compliance audit report.
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] uppercase tracking-wider text-white/50 font-semibold">
                    <th className="py-3 px-4">Document</th>
                    <th className="py-3 px-4">Type</th>
                    <th className="py-3 px-4">Pipeline Stage</th>
                    <th className="py-3 px-4">Overall Verdict</th>
                    <th className="py-3 px-4">Risk Score</th>
                    <th className="py-3 px-4">Key Findings / Issues</th>
                    <th className="py-3 px-4">Cost / Time</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] text-xs">
                  {portfolio.documents.map((doc) => {
                    const isUnrun = doc.status === 'uninitialized';
                    const isQueued = doc.status === 'pending';
                    const isRunning = doc.status === 'running';
                    const isActiveDoc = isQueued || isRunning;
                    const isViolation = doc.overall_verdict === 'NON-COMPLIANT';
                    const isReview = doc.overall_verdict === 'REQUIRES REVIEW';
                    const pipelineUrl = doc.run_id
                      ? `/pipeline?runId=${doc.run_id}${pileId ? `&pileId=${encodeURIComponent(pileId)}` : ''}`
                      : `/pipeline${pileId ? `?pileId=${encodeURIComponent(pileId)}` : ''}`;

                    return (
                      <tr
                        key={doc.run_id || doc.document_id || doc.filename}
                        className="hover:bg-white/[0.02] transition-colors cursor-pointer group"
                        onClick={() => {
                          if (isUnrun) return;
                          navigate(isActiveDoc ? pipelineUrl : `/reviews/${doc.run_id}/report`);
                        }}
                      >
                        <td className="py-3.5 px-4 font-medium text-white flex items-center gap-2">
                          <FileText className="w-4 h-4 text-white/40 group-hover:text-indigo-400 transition-colors shrink-0" />
                          <span className="truncate max-w-[220px]">{doc.filename}</span>
                        </td>
                        <td className="py-3.5 px-4 text-white/60 font-mono text-[11px]">
                          {doc.document_type}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[11px]">
                          {isUnrun ? (
                            <span className="text-zinc-400">Ready to run</span>
                          ) : isRunning ? (
                            <span className="inline-flex items-center gap-1.5 text-indigo-300">
                              <RefreshCw className="w-3 h-3 animate-spin" />
                              <span>
                                {doc.current_stage ?? 'running'} ({doc.completed_stages ?? 0}/{doc.total_stages ?? 13})
                              </span>
                            </span>
                          ) : isQueued ? (
                            <span className="text-zinc-400">Queued</span>
                          ) : doc.status === 'paused' ? (
                            <span className="text-amber-300">Paused · Review</span>
                          ) : doc.status === 'failed' ? (
                            <span className="text-rose-300">Failed</span>
                          ) : (
                            <span className="text-emerald-300">Completed</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase border ${
                              isUnrun
                                ? 'bg-white/[0.04] text-zinc-300 border-white/[0.1]'
                                : isActiveDoc
                                ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
                                : isViolation
                                ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                                : isReview
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                          >
                            {isUnrun ? (
                              <Clock className="w-3 h-3 text-zinc-400" />
                            ) : isRunning ? (
                              <RefreshCw className="w-3 h-3 text-indigo-400 animate-spin" />
                            ) : isQueued ? (
                              <Clock className="w-3 h-3 text-indigo-300" />
                            ) : isViolation ? (
                              <XCircle className="w-3 h-3 text-rose-400" />
                            ) : isReview ? (
                              <Clock className="w-3 h-3 text-amber-400" />
                            ) : (
                              <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                            )}
                            {doc.overall_verdict}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          {isActiveDoc || isUnrun ? (
                            <span className="text-white/35 font-mono text-[11px]">—</span>
                          ) : (
                            <div className="flex items-center gap-2">
                              <div className="w-16 h-2 rounded-full bg-white/10 overflow-hidden">
                                <div
                                  className={`h-full ${doc.risk_score > 50
                                    ? 'bg-rose-500'
                                    : doc.risk_score > 20
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                    }`}
                                  style={{ width: `${Math.min(100, doc.risk_score)}%` }}
                                />
                              </div>
                              <span className="font-mono font-bold text-[11px]">
                                {doc.risk_score}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-white/70 max-w-[280px]">
                          {isUnrun ? (
                            <span className="text-white/45">Click Run AI Analysis above to scan</span>
                          ) : isRunning ? (
                            <span className="text-indigo-200/80">
                              Executing {doc.current_stage ?? 'pipeline'}…
                            </span>
                          ) : isQueued ? (
                            <span className="text-white/40">Waiting in portfolio queue</span>
                          ) : doc.issues.length > 0 ? (
                            <span className="text-rose-300 font-medium truncate block">
                              {doc.issues[0]}
                            </span>
                          ) : (
                            <span className="text-white/40">Clean review; no violations</span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-[11px] text-white/60 whitespace-nowrap">
                          {!isUnrun && (doc.cost_usd != null || doc.duration_ms != null) ? (
                            <span>
                              ${(doc.cost_usd ?? 0).toFixed(4)} · {((doc.duration_ms ?? 0) / 1000).toFixed(1)}s
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right whitespace-nowrap">
                          {isUnrun ? (
                            <span className="text-[11px] text-zinc-400">Ready</span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <Link
                                to={pipelineUrl}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-white/80 text-xs font-medium transition"
                                onClick={(e) => e.stopPropagation()}
                                title="Inspect 13-node DAG & costs"
                              >
                                <span>DAG</span>
                              </Link>
                              {!isActiveDoc && (
                                <Link
                                  to={`/reviews/${doc.run_id}/report`}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 text-xs font-semibold transition"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <span>Audit Report</span>
                                  <ExternalLink className="w-3 h-3" />
                                </Link>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (!report) return null;

  // ─── Single Document Report View ──────────────────────────────────────────
  const isCompliant = report.overall_verdict === 'COMPLIANT';
  const isViolation = report.overall_verdict === 'NON-COMPLIANT';
  const resolvedRunId = report.run_id || id || '';

  // Format document text with highlights for Section 6
  const fullDocumentText = report.document_info?.text || report.document_text || '';

  return (
    <div className="min-h-screen bg-[#080b14] text-white print:bg-white print:text-black">
      {/* ─── Printable Document CSS ────────────────────────────────────────── */}
      <style>{`
        @media print {
          body, html {
            background-color: #ffffff !important;
            color: #0f172a !important;
            font-size: 11pt !important;
            line-height: 1.5 !important;
          }
          @page {
            size: A4 portrait;
            margin: 1.5cm;
          }
          .print\\:hidden {
            display: none !important;
          }
          .print\\:text-black {
            color: #0f172a !important;
          }
          .print\\:bg-white {
            background-color: #ffffff !important;
          }
          .print\\:border-slate-300 {
            border-color: #cbd5e1 !important;
          }
          .print\\:break-inside-avoid {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* ─── Top Floating Action Bar (Hidden in Print) ─────────────────────── */}
      <header className="border-b border-white/[0.08] bg-[#0c101d]/90 backdrop-blur sticky top-0 z-40 print:hidden">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            {!embedded && (
              <>
                <button
                  onClick={() => navigate('/pipeline')}
                  className="p-2 rounded-lg hover:bg-white/[0.05] text-white/60 hover:text-white transition cursor-pointer"
                  title="Return to Pipeline View"
                >
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <div className="h-4 w-px bg-white/10" />
              </>
            )}
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-indigo-400" />
              <span className="font-bold text-xs tracking-wider uppercase text-white/90">
                ANCHORA COMPLIANCE AUDIT
              </span>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20 font-mono">
                {report.run_id.slice(0, 8)}
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => onAskAI ? onAskAI() : navigate(`/chat?runId=${id}`)}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600/30 hover:bg-indigo-600/40 border border-indigo-500/40 text-indigo-200 text-xs font-semibold transition cursor-pointer"
              title="Ask about this report"
            >
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Ask about this report</span>
            </button>
            <Link
              to="/reviews/portfolio"
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white/70 text-xs font-semibold transition"
            >
              <Layers className="w-3.5 h-3.5 text-indigo-400" />
              <span className="hidden sm:inline">Portfolio Overview</span>
            </Link>

            <button
              onClick={handleCopySummary}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white/70 text-xs font-semibold transition cursor-pointer"
              title="Copy executive summary"
            >
              {copySuccess ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="text-emerald-300">Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Copy Summary</span>
                </>
              )}
            </button>

            <button
              onClick={handleExportCSV}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white/70 text-xs font-semibold transition cursor-pointer"
              title="Export findings CSV"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Export CSV</span>
            </button>

            <button
              onClick={handleDownloadWord}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-white/70 text-xs font-semibold transition cursor-pointer"
              title="Download Microsoft Word report"
            >
              <Download className="w-3.5 h-3.5 text-sky-400" />
              <span className="hidden sm:inline">Word (.doc)</span>
            </button>

            <button
              onClick={() => window.print()}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/25 transition cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Download PDF</span>
            </button>
          </div>
        </div>
      </header>

      {/* ─── Main Two-Column Layout ─────────────────────────────────────────── */}
      <div className="max-w-7xl mx-auto px-4 md:px-6 py-6 md:py-8 flex flex-col lg:flex-row items-start gap-6 lg:gap-8">
        {/* Tablet / Mobile Horizontal TOC Bar */}
        <div className="lg:hidden w-full flex items-center gap-2 overflow-x-auto subtle-scrollbar pb-2 print:hidden shrink-0">
          {[
            { id: 'summary', label: '1. Summary' },
            { id: 'key-terms', label: '2. Terms' },
            { id: 'checks', label: '3. Checks' },
            { id: 'decisions', label: '4. Decisions' },
            { id: 'evidence', label: '5. Evidence' },
            { id: 'audit-trail', label: '6. Audit' },
            { id: 'technical', label: '7. Details' },
          ].map((sec) => (
            <a
              key={sec.id}
              href={`#${sec.id}`}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${activeSection === sec.id
                ? 'bg-indigo-600 text-white font-semibold shadow-sm'
                : 'bg-white/[0.04] text-zinc-300 hover:text-white border border-white/[0.08]'
                }`}
            >
              {sec.label}
            </a>
          ))}
        </div>

        {/* ─── Left Sticky Mini Table-of-Contents (Hidden in Print) ─────────── */}
        <aside className="w-56 shrink-0 sticky top-24 print:hidden hidden lg:block">
          <div className="p-3 rounded-xl bg-[#0c101d] border border-white/[0.06] space-y-1 text-xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 px-2 block mb-2">
              Report Sections
            </span>
            {[
              { id: 'summary', label: '1. Executive Summary' },
              { id: 'key-terms', label: '2. Key Loan Terms' },
              { id: 'checks', label: '3. Compliance Checks' },
              { id: 'decisions', label: '4. Needs Decision' },
              { id: 'evidence', label: '5. Source Evidence' },
              { id: 'audit-trail', label: '6. Audit Trail' },
              { id: 'technical', label: '7. Technical Details' },
            ].map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className={`flex items-center px-2.5 py-1.5 rounded-lg transition-colors ${activeSection === sec.id
                  ? 'bg-indigo-600/20 text-indigo-300 font-semibold border-l-2 border-indigo-400'
                  : 'text-zinc-300 hover:text-white hover:bg-white/[0.03]'
                  }`}
              >
                {sec.label}
              </a>
            ))}

            <div className="pt-3 mt-3 border-t border-white/[0.06] px-2 text-[10px] text-zinc-400">
              <span className="block font-medium text-white/80">Playbook Version</span>
              <span>{report.technical.playbook_version} (v1.0)</span>
            </div>
          </div>
        </aside>

        {/* ─── Center Full Report Article ────────────────────────────────────── */}
        <article className="flex-1 min-w-0 space-y-10 print:space-y-6">
          {/* ── 1. HEADER ───────────────────────────────────────────────────── */}
          <section
            id="header"
            className="p-6 md:p-8 rounded-2xl bg-[#0c101d] border border-white/[0.08] shadow-2xl relative overflow-hidden print:border-slate-300 print:bg-white print:p-0 print:shadow-none"
          >
            {/* Top decorative accent */}
            <div className="absolute top-0 left-0 right-0 h-1 bg-gradient-to-r from-indigo-500 via-purple-500 to-pink-500 print:hidden" />

            <div className="flex flex-col md:flex-row md:items-start justify-between gap-6 pb-6 border-b border-white/[0.08] print:border-slate-300">
              <div>
                <span className="text-[10px] font-bold tracking-widest uppercase text-indigo-400 bg-indigo-500/10 border border-indigo-500/25 px-2.5 py-1 rounded-md inline-block mb-3 print:border-slate-400 print:text-black">
                  REGULATORY COMPLIANCE MEMORANDUM
                </span>
                <h1 className="text-2xl md:text-3xl font-extrabold text-white tracking-tight print:text-black mb-2">
                  {report.document_info.filename || 'Loan Agreement Audit'}
                </h1>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/50 print:text-slate-600">
                  <span><strong>Document Type:</strong> {report.document_info.document_type}</span>
                  <span>•</span>
                  <span><strong>Pages:</strong> {report.document_info.pages}</span>
                  <span>•</span>
                  <span><strong>Review Date:</strong> {new Date(report.generated_at).toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                  <span>•</span>
                  <span><strong>Playbook:</strong> {report.technical.playbook_version}</span>
                </div>
              </div>

              {/* Large Overall Verdict & Risk Gauge */}
              <div className="flex items-center gap-4 shrink-0 bg-[#080b14]/80 p-4 rounded-xl border border-white/[0.06] print:border-slate-300 print:bg-white">
                {/* Verdict Badge */}
                <div className="text-center">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-white/40 block mb-1">
                    Overall Verdict
                  </span>
                  <div
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide border shadow-sm ${isCompliant
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                      : isViolation
                        ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                      }`}
                  >
                    {isCompliant ? (
                      <ShieldCheck className="w-4 h-4 text-emerald-400" />
                    ) : isViolation ? (
                      <AlertTriangle className="w-4 h-4 text-rose-400" />
                    ) : (
                      <Clock className="w-4 h-4 text-amber-400" />
                    )}
                    <span>{report.overall_verdict}</span>
                  </div>
                </div>

                <div className="h-10 w-px bg-white/10 print:bg-slate-300" />

                {/* Risk Gauge */}
                <div className="flex flex-col items-center">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-zinc-400 block mb-0.5">
                    Risk Score
                  </span>
                  <div className="flex items-baseline gap-1">
                    <span
                      className={`text-2xl font-black font-mono transition-colors duration-300 ${report.risk_score.score > 50
                        ? 'text-rose-400'
                        : report.risk_score.score > 20
                          ? 'text-amber-400'
                          : 'text-emerald-400'
                        }`}
                    >
                      {animatedScore}
                    </span>
                    <span className="text-[10px] text-zinc-400 font-mono">/ 100</span>
                  </div>
                  <span
                    className={`text-[9px] font-bold uppercase tracking-wider ${report.risk_score.score > 50
                      ? 'text-rose-300'
                      : report.risk_score.score > 20
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                      }`}
                  >
                    {report.risk_score.label} Risk
                  </span>
                </div>
              </div>
            </div>

            {/* One-line Risk Summary Reason */}
            <div className="pt-4 flex items-center gap-2 text-xs text-white/70 print:text-black">
              <Info className="w-4 h-4 text-indigo-400 shrink-0" />
              <span>
                <strong>Determination:</strong>{' '}
                {isCompliant
                  ? 'All loan parameters comply with Reserve Bank of India (RBI) microfinance regulations and statutory usury limits.'
                  : isViolation
                    ? `Identified ${report.risk_score.breakdown.length} statutory or contractual deviations requiring remediation.`
                    : 'Mandatory parameters could not be verified automatically; officer confirmation required.'}
              </span>
            </div>
          </section>

          {/* ── 2. EXECUTIVE SUMMARY ────────────────────────────────────────── */}
          <section id="summary" className="space-y-3 print:break-inside-avoid">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-indigo-400" />
              <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                1. Executive Summary
              </h2>
            </div>

            <div className="p-5 rounded-xl bg-[#0f1424] border-l-4 border-l-indigo-500 border border-white/[0.06] shadow-sm text-sm leading-relaxed text-white/90 print:bg-slate-50 print:text-black print:border-slate-300">
              <div className="space-y-2">
                {report.summary.map((sentence, idx) => (
                  <p key={idx}>{sentence}</p>
                ))}
              </div>
            </div>
          </section>

          {/* ── 3. KEY LOAN TERMS ──────────────────────────────────────────── */}
          <section id="key-terms" className="space-y-3 print:break-inside-avoid">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-indigo-400" />
                <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                  2. Key Loan Terms
                </h2>
              </div>
              <span className="text-xs text-zinc-400 print:text-slate-500">
                Grounding extracted with verbatim source offsets
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0c101d] overflow-x-auto subtle-scrollbar shadow-sm print:border-slate-300 print:bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] uppercase tracking-wider text-zinc-400 font-semibold print:bg-slate-100 print:text-black">
                    <th className="py-2.5 px-4">Parameter</th>
                    <th className="py-2.5 px-4">Contractual Value</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4">Clause Reference</th>
                    <th className="py-2.5 px-4 text-right print:hidden">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] text-xs print:divide-slate-200">
                  {report.key_terms.map((term, index) => {
                    const highlightId = `evidence-${term.field}-${term.start_offset}`;

                    return (
                      <tr key={index} className="hover:bg-white/[0.02] transition-colors print:text-black">
                        <td className="py-3 px-4 font-semibold text-zinc-200 capitalize print:text-black">
                          {term.field.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3 px-4 font-mono font-bold text-white print:text-black">
                          {term.value}
                        </td>
                        <td className="py-3 px-4">
                          <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Grounded</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-zinc-300 font-mono text-[11px] print:text-slate-700">
                          {term.clause || 'Clause Reference'}
                        </td>
                        <td className="py-3 px-4 text-right print:hidden">
                          <button
                            type="button"
                            onClick={() => scrollToEvidence(highlightId)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-indigo-500/15 hover:bg-indigo-500/25 border border-indigo-500/25 text-indigo-300 text-xs font-semibold transition cursor-pointer"
                          >
                            <Eye className="w-3 h-3" />
                            <span>View in document</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* ── 4. COMPLIANCE CHECKS (MF-001..004) ─────────────────────────── */}
          <section id="checks" className="space-y-4 print:break-inside-avoid">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-indigo-400" />
                <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                  3. Compliance Checks (Playbook MF-001..MF-004)
                </h2>
              </div>
              <span className="text-xs text-zinc-400 print:text-slate-500">
                Statutory limits verified against RBI NBFC-MFI directions
              </span>
            </div>

            <div className="grid grid-cols-1 gap-4">
              {report.checks.map((check) => {
                const isCheckCompliant = check.verdict === 'COMPLIANT';
                const isCheckViolation = check.verdict === 'VIOLATION';
                const checkHighlightId = `evidence-${check.rule_id}`;

                return (
                  <div
                    key={check.rule_id}
                    className={`p-5 rounded-xl border bg-[#0c101d] transition shadow-md print:bg-white print:border-slate-300 ${isCheckViolation
                      ? 'border-rose-500/40 bg-rose-950/10'
                      : isCheckCompliant
                        ? 'border-emerald-500/20'
                        : 'border-amber-500/30 bg-amber-950/10'
                      }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-white/[0.06] print:border-slate-200">
                      <div className="flex items-center gap-2.5">
                        <span className="font-mono font-bold text-xs px-2 py-0.5 rounded bg-white/[0.06] text-white/90 print:bg-slate-200 print:text-black">
                          {check.rule_id}
                        </span>
                        <h3 className="font-bold text-sm text-white print:text-black">
                          {check.rule_description}
                        </h3>
                      </div>

                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase border self-start sm:self-auto ${isCheckCompliant
                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                          : isCheckViolation
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                          }`}
                      >
                        {isCheckCompliant ? (
                          <CheckCircle2 className="w-3 h-3 text-emerald-400" />
                        ) : isCheckViolation ? (
                          <AlertTriangle className="w-3 h-3 text-rose-400" />
                        ) : (
                          <Clock className="w-3 h-3 text-amber-400" />
                        )}
                        <span>{check.verdict}</span>
                      </span>
                    </div>

                    <div className="mt-3.5 space-y-3">
                      {/* Threshold vs Value Comparison Bar */}
                      <div className="p-3 rounded-lg bg-black/30 border border-white/[0.04] print:bg-slate-50 print:border-slate-200">
                        <div className="flex items-center justify-between text-xs mb-1.5">
                          <span className="text-zinc-400 print:text-slate-600">
                            Threshold: <strong className="text-zinc-200">{check.threshold}</strong>
                          </span>
                          <span
                            className={`font-mono font-bold ${isCheckViolation
                              ? 'text-rose-300'
                              : isCheckCompliant
                                ? 'text-emerald-300'
                                : 'text-amber-300'
                              } print:text-black`}
                          >
                            Found: {check.value_found}
                          </span>
                        </div>

                        {/* Visual Range Indicator for APR and percentages */}
                        {check.rule_id === 'MF-001' && (
                          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden relative">
                            <div
                              className={`h-full ${isCheckViolation ? 'bg-rose-500' : 'bg-emerald-500'}`}
                              style={{
                                width: `${Math.min(
                                  100,
                                  (parseFloat(check.value_found) / 45.0) * 100
                                )}%`,
                              }}
                            />
                            {/* 36% threshold tick marker */}
                            <div
                              className="absolute top-0 bottom-0 w-0.5 bg-amber-400 z-10"
                              style={{ left: `${(36.0 / 45.0) * 100}%` }}
                              title="36% Statutory Usury Limit"
                            />
                          </div>
                        )}
                      </div>

                      {/* Explanation */}
                      <p className="text-xs text-zinc-200 leading-relaxed print:text-black">
                        <strong className="text-white">Finding:</strong> {check.explanation}
                      </p>

                      {/* Evidence Quote Callout */}
                      {check.evidence?.quote && (
                        <div className="p-2.5 rounded-lg bg-indigo-950/20 border border-indigo-500/20 text-xs text-indigo-200 flex items-start justify-between gap-3 print:bg-slate-100 print:border-slate-300 print:text-black">
                          <div className="italic leading-relaxed">
                            "{check.evidence.quote}"
                            {check.evidence.clause_ref && (
                              <span className="not-italic text-[10px] font-mono text-indigo-400 block mt-1">
                                Location: {check.evidence.clause_ref}
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => scrollToEvidence(checkHighlightId)}
                            className="shrink-0 p-1 rounded hover:bg-indigo-500/20 text-indigo-300 transition print:hidden cursor-pointer"
                            title="Scroll to evidence quote"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                        </div>
                      )}

                      {/* Recommended Action & Ask About This */}
                      <div className="pt-2 border-t border-white/[0.04] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                        <div className="text-xs flex items-start gap-1.5 text-white/70 print:text-black">
                          <span className="font-semibold text-indigo-300 print:text-black shrink-0">
                            Recommended Action:
                          </span>
                          <span>{check.recommended_action}</span>
                        </div>

                        <Link
                          to={`/chat?runId=${resolvedRunId}&q=${encodeURIComponent(
                            `Explain ${check.rule_id} (${check.rule_description}): Finding: ${check.explanation}`
                          )}&findingId=${check.rule_id}`}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-300 hover:text-indigo-200 border border-indigo-500/30 transition shrink-0 self-start sm:self-auto print:hidden cursor-pointer"
                          title={`Ask AI assistant about ${check.rule_id}`}
                        >
                          <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Ask about this</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* ── 5. NEEDS YOUR DECISION ─────────────────────────────────────── */}
          <section id="decisions" className="space-y-3 print:break-inside-avoid">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-amber-400" />
              <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                4. Needs Your Decision
              </h2>
            </div>

            {report.needs_review && report.needs_review.length > 0 ? (
              <div className="space-y-3">
                {report.needs_review.map((item, idx) => {
                  const itemId = `decision-item-${idx}`;
                  const isSubmitting = decisionSubmitting[itemId];

                  return (
                    <div
                      key={idx}
                      className="p-5 rounded-xl border border-amber-500/30 bg-amber-950/15 space-y-3 print:bg-white print:border-slate-300"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-amber-300 uppercase tracking-wider">
                          Requires Human Determination: {item.rule_id}
                        </span>
                        <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-500/30">
                          Pending Officer Sign-off
                        </span>
                      </div>

                      <p className="text-xs text-white/80 leading-relaxed print:text-black">
                        {item.explanation}
                      </p>

                      <div className="text-xs text-white/60">
                        <strong>Action Required:</strong> {item.recommended_action}
                      </div>

                      {/* Decision Input Controls (Hidden in Print) */}
                      <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center gap-2 print:hidden">
                        <input
                          type="text"
                          placeholder="Add compliance officer justification / note..."
                          value={decisionNotes[itemId] || ''}
                          onChange={(e) =>
                            setDecisionNotes((prev) => ({
                              ...prev,
                              [itemId]: e.target.value,
                            }))
                          }
                          className="flex-1 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-white placeholder:text-white/30 focus:outline-none focus:border-amber-400"
                        />
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleDecision(itemId, 'approved')}
                          className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={isSubmitting}
                          onClick={() => handleDecision(itemId, 'rejected')}
                          className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition disabled:opacity-50 cursor-pointer"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="p-4 rounded-xl bg-emerald-950/10 border border-emerald-500/20 flex items-center gap-3 print:border-slate-300 print:bg-white">
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                <span className="text-xs text-emerald-200 print:text-black">
                  No pending officer determinations required. All extracted terms were evaluated deterministically against policy thresholds.
                </span>
              </div>
            )}
          </section>

          {/* ── 6. SOURCE EVIDENCE & HIGHLIGHTED TEXT ───────────────────────── */}
          <section id="evidence" ref={evidenceRef} className="space-y-3 print:break-inside-avoid">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="w-2 h-2 rounded-full bg-indigo-400" />
                <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                  5. Source Document Grounding
                </h2>
              </div>
              <span className="text-xs text-white/40 print:text-slate-500">
                Audited excerpts highlighted directly in text
              </span>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0c101d] overflow-hidden shadow-sm print:border-slate-300 print:bg-white">
              <div className="px-4 py-2.5 border-b border-white/[0.06] bg-white/[0.02] flex items-center justify-between text-xs text-white/50 print:bg-slate-100 print:text-black">
                <span className="font-mono text-[11px]">{report.document_info.filename}</span>
                <span>{fullDocumentText.length} characters</span>
              </div>

              {/* Document Text Box */}
              <div className="p-5 max-h-[500px] overflow-y-auto font-mono text-xs leading-relaxed text-white/80 whitespace-pre-wrap select-text print:max-h-none print:overflow-visible print:text-black">
                {/* Render evidence passages with IDs so links scroll and flash */}
                {fullDocumentText ? (
                  <div>
                    {/* Render text with highlights */}
                    {renderHighlightedDocument(
                      fullDocumentText,
                      report.key_terms,
                      report.checks,
                      activeHighlightId
                    )}
                  </div>
                ) : (
                  <div className="py-8 text-center text-white/40 italic">
                    Document text content is available via pipeline ingest logs.
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* ── 7. AUDIT TRAIL AND METHODOLOGY ─────────────────────────────── */}
          <section id="audit-trail" className="space-y-4 print:break-inside-avoid">
            <div className="flex items-center gap-2">
              <div className="w-2 h-2 rounded-full bg-indigo-400" />
              <h2 className="text-base font-bold text-white uppercase tracking-wider print:text-black">
                6. Audit Trail & Verification Methodology
              </h2>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-[#0c101d] overflow-hidden shadow-sm print:border-slate-300 print:bg-white">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-white/[0.06] bg-white/[0.02] text-[11px] uppercase tracking-wider text-white/40 font-semibold print:bg-slate-100 print:text-black">
                    <th className="py-2.5 px-4">Timestamp (UTC)</th>
                    <th className="py-2.5 px-4">Action / Scope</th>
                    <th className="py-2.5 px-4">Actor / Reviewer</th>
                    <th className="py-2.5 px-4">Status / Decision</th>
                    <th className="py-2.5 px-4">Justification</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.04] text-xs print:divide-slate-200">
                  {report.audit_trail.map((item, index) => (
                    <tr key={index} className="hover:bg-white/[0.02] transition-colors print:text-black">
                      <td className="py-3 px-4 font-mono text-[11px] text-white/50 print:text-slate-600">
                        {item.decided_at ? new Date(item.decided_at).toLocaleString() : '—'}
                      </td>
                      <td className="py-3 px-4 font-medium text-white/80 print:text-black">
                        {item.summary}
                      </td>
                      <td className="py-3 px-4 text-white/70 print:text-slate-700">
                        {item.reviewer_id || 'System Verification Engine'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${item.decision === 'approved' || item.decision === 'verified'
                            ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                            : item.decision === 'rejected'
                              ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                              : 'bg-indigo-500/15 text-indigo-300 border border-indigo-500/30'
                            }`}
                        >
                          {item.decision || item.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-white/50 italic print:text-slate-600">
                        {item.justification || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Methodology Note & Statutory Disclaimer */}
            <div className="p-4 rounded-xl bg-white/[0.02] border border-white/[0.06] text-xs text-white/60 space-y-2 print:border-slate-300 print:text-slate-600">
              <p>
                <strong>Methodology:</strong> Automated analysis was conducted using deterministic regex
                pattern extractors and the Anchora Rule Engine v1.0. Effective APR reflects nominal
                interest compounding frequency plus annualized processing fees amortized over the contractual
                loan tenure under standard internal rate of return (IRR) formulations.
              </p>
              <p className="text-[11px] italic text-white/40 print:text-slate-500">
                <strong>Disclaimer:</strong> This automated compliance report provides decision support
                and audit verification for compliance officers. It does not constitute a formal legal
                determination. Officers must confirm terms in according with institutional policy and
                prevailing Reserve Bank of India (RBI) NBFC-MFI directions.
              </p>
            </div>
          </section>

          {/* ── 8. TECHNICAL DETAILS (COLLAPSED ACCORDION) ──────────────────── */}
          <section id="technical" className="pt-2 print:hidden">
            <div className="rounded-xl border border-white/[0.08] bg-[#0c101d] overflow-hidden">
              <button
                type="button"
                onClick={() => setTechnicalOpen(!technicalOpen)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-left text-xs font-semibold text-white/70 hover:text-white hover:bg-white/[0.02] transition cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Technical Details & Pipeline Execution Metadata</span>
                </div>
                {technicalOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {technicalOpen && (
                <div className="p-5 border-t border-white/[0.06] bg-black/20 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs font-mono">
                  <div>
                    <span className="text-[10px] text-white/40 block mb-1">Execution Duration</span>
                    <span className="text-white font-bold">{report.technical.duration_ms} ms</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-white/40 block mb-1">Nodes Completed</span>
                    <span className="text-white font-bold">
                      {report.technical.nodes_completed} / {report.technical.nodes_total}
                    </span>
                  </div>
                  <div>
                    <span className="text-[10px] text-white/40 block mb-1">Tokens (In / Out / Total)</span>
                    <span className="text-white font-bold">{report.technical.total_tokens}</span>
                  </div>
                  <div>
                    <span className="text-[10px] text-white/40 block mb-1">LLM Execution Cost</span>
                    <span className="text-white font-bold">
                      ${report.technical.cost_usd.toFixed(4)} USD
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>
        </article>
      </div>
    </div>
  );
};

// ─── Document Highlighting Renderer ─────────────────────────────────────────

function renderHighlightedDocument(
  text: string,
  keyTerms: KeyTerm[],
  checks: RuleCheck[],
  activeHighlightId: string | null
): React.ReactNode {
  // Collect all spans to highlight
  interface SpanMark {
    id: string;
    start: number;
    end: number;
    type: 'violation' | 'compliant' | 'review';
    label: string;
  }

  const spans: SpanMark[] = [];

  // Spans from checks
  for (const c of checks) {
    if (
      c.evidence?.start_offset != null &&
      c.evidence?.end_offset != null &&
      c.evidence.start_offset < c.evidence.end_offset
    ) {
      spans.push({
        id: `evidence-${c.rule_id}`,
        start: c.evidence.start_offset,
        end: c.evidence.end_offset,
        type: c.verdict === 'VIOLATION' ? 'violation' : c.verdict === 'COMPLIANT' ? 'compliant' : 'review',
        label: c.rule_id,
      });
    }
  }

  // Spans from key terms
  for (const t of keyTerms) {
    if (t.start_offset != null && t.end_offset != null && t.start_offset < t.end_offset) {
      spans.push({
        id: `evidence-${t.field}-${t.start_offset}`,
        start: t.start_offset,
        end: t.end_offset,
        type: 'compliant',
        label: t.field,
      });
    }
  }

  // Sort spans by start offset
  spans.sort((a, b) => a.start - b.start);

  // Filter overlapping spans
  const nonOverlapping: SpanMark[] = [];
  let lastEnd = 0;
  for (const sp of spans) {
    if (sp.start >= lastEnd && sp.end <= text.length) {
      nonOverlapping.push(sp);
      lastEnd = sp.end;
    }
  }

  if (nonOverlapping.length === 0) {
    return text;
  }

  const elements: React.ReactNode[] = [];
  let cursor = 0;

  nonOverlapping.forEach((sp, idx) => {
    // Text before span
    if (sp.start > cursor) {
      elements.push(
        <span key={`text-${cursor}`}>{text.slice(cursor, sp.start)}</span>
      );
    }

    const isActive = activeHighlightId === sp.id;
    const highlightClasses =
      sp.type === 'violation'
        ? 'bg-rose-500/25 text-rose-200 border-b-2 border-rose-400'
        : sp.type === 'review'
          ? 'bg-amber-500/25 text-amber-200 border-b-2 border-amber-400'
          : 'bg-emerald-500/20 text-emerald-200 border-b-2 border-emerald-400';

    elements.push(
      <mark
        id={sp.id}
        key={`mark-${sp.id}-${idx}`}
        className={`px-1 py-0.5 rounded transition-all duration-300 ${highlightClasses} ${isActive ? 'ring-4 ring-indigo-400 animate-pulse font-bold' : ''
          }`}
        title={`${sp.label} citation`}
      >
        {text.slice(sp.start, sp.end)}
      </mark>
    );

    cursor = sp.end;
  });

  // Remaining text
  if (cursor < text.length) {
    elements.push(<span key={`text-${cursor}`}>{text.slice(cursor)}</span>);
  }

  return elements;
}

export default ComplianceReportPage;


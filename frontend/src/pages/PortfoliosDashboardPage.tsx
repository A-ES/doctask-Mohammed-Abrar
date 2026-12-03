import React, { useCallback, useEffect, useState } from 'react';
import {
  Folder,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  ShieldAlert,
  AlertTriangle,
  FileClock,
  Upload,
  CheckCircle2,
  Clock,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

import {
  fetchPiles,
  fetchPipelineRuns,
  createPile,
  uploadToPile,
  startPipelineWithPile,
  seedDemo,
  deleteAllRuns,
  PileListItem,
  RunListItem,
} from '@/services/pipelineApi';
import { formatRunTitle } from '@/utils/runTitle';
import { EmptyState } from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useCountUp } from '@/hooks/useCountUp';
import { AppSidebar } from '@/components/navigation/AppSidebar';

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? '';

interface PortfolioReportDoc {
  run_id: string;
  document_name: string;
  verdict: 'COMPLIANT' | 'VIOLATION' | 'NEEDS_REVIEW' | 'PENDING';
  risk_score: number;
  risk_label: string;
  issues_count: number;
  generated_at?: string;
}

export const PortfoliosDashboardPage: React.FC = () => {
  const navigate = useNavigate();

  // ─── State ───────────────────────────────────────────────────────────────────
  const [portfolios, setPortfolios] = useState<PileListItem[]>([]);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [portfolioDocs, setPortfolioDocs] = useState<PortfolioReportDoc[]>([]);
  const [loading, setLoading] = useState(true);

  // Upload & Analyze modal
  const [isUploadModalOpen, setIsUploadModalOpen] = useState(false);
  const [selectedUploadPortfolioId, setSelectedUploadPortfolioId] = useState<string>('');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // New portfolio modal
  const [isNewPortfolioModalOpen, setIsNewPortfolioModalOpen] = useState(false);
  const [newPortfolioName, setNewPortfolioName] = useState('');

  // Sample seeding state
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSeedingPreset, setIsSeedingPreset] = useState(false);
  const [runningPortfolioId, setRunningPortfolioId] = useState<string | null>(null);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [isDeletingAll, setIsDeletingAll] = useState(false);

  // Sidebar collapse
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // ─── Data Loading ────────────────────────────────────────────────────────────
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [pilesData, runsData] = await Promise.all([
        fetchPiles(),
        fetchPipelineRuns(),
      ]);

      // Filter out cleaned demo data
      const cleanedPiles = pilesData.filter(
        (p) =>
          !['Pil1 1', 'Run Pile', 'Actual Microfinance Corpus (Satin, Svamaan, Equitas)'].includes(
            p.name
          )
      );

      setPortfolios(cleanedPiles);
      setRuns(runsData);

      if (cleanedPiles.length > 0 && !selectedUploadPortfolioId) {
        setSelectedUploadPortfolioId(cleanedPiles[0].id);
      }

      // Fetch portfolio report summary if available
      try {
        const res = await fetch(`${BASE_URL}/api/v1/runs/portfolio`);
        if (res.ok) {
          const reportJson = await res.json();
          setPortfolioDocs(reportJson.documents || []);
        }
      } catch {
        // ignore
      }
    } catch (err) {
      console.error('Failed to load dashboard data:', err);
    } finally {
      setLoading(false);
    }
  }, [selectedUploadPortfolioId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // ─── Handlers ────────────────────────────────────────────────────────────────
  const handleSeedSample = async () => {
    try {
      setIsSeeding(true);
      setSeedError(null);
      const result = await seedDemo();
      await loadData();
      if (result?.pile_id) {
        navigate(`/reviews/portfolio?pileId=${result.pile_id}`);
      } else {
        setSeedError('Sample portfolio created, but no portfolio ID was returned.');
      }
    } catch (err) {
      console.error('Failed to seed sample:', err);
      setSeedError(err instanceof Error ? err.message : 'Failed to create sample portfolio');
    } finally {
      setIsSeeding(false);
    }
  };

  const handleRunLoanTestFiles = async () => {
    try {
      setIsSeedingPreset(true);
      setSeedError(null);
      const result = await seedDemo('loan_test_files');
      await loadData();
      if (result?.pile_id) {
        navigate(`/reviews/portfolio?pileId=${result.pile_id}`);
      } else {
        setSeedError('Loan Test Files portfolio created, but no portfolio ID was returned.');
      }
    } catch (err) {
      console.error('Failed to run Loan Test Files:', err);
      setSeedError(err instanceof Error ? err.message : 'Failed to run Loan Test Files');
    } finally {
      setIsSeedingPreset(false);
    }
  };

  const handleRunPortfolio = async (portfolioId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    try {
      setRunningPortfolioId(portfolioId);
      setSeedError(null);
      await startPipelineWithPile(portfolioId);
      navigate(`/reviews/portfolio?pileId=${portfolioId}`);
    } catch (err) {
      console.error('Failed to start portfolio run:', err);
      setSeedError(err instanceof Error ? err.message : 'Failed to start portfolio analysis');
    } finally {
      setRunningPortfolioId(null);
    }
  };

  const handleDeleteAllReviews = async () => {
    if (runs.length === 0) return;
    if (!confirm(`Delete all ${runs.length} reviews? This cannot be undone.`)) return;
    try {
      setIsDeletingAll(true);
      await deleteAllRuns();
      await loadData();
    } catch (err) {
      console.error('Failed to delete all reviews:', err);
      setSeedError(err instanceof Error ? err.message : 'Failed to delete all reviews');
    } finally {
      setIsDeletingAll(false);
    }
  };

  const handleCreatePortfolio = async () => {
    if (!newPortfolioName.trim()) return;
    try {
      const created = await createPile(newPortfolioName.trim());
      setNewPortfolioName('');
      setIsNewPortfolioModalOpen(false);
      await loadData();
      setSelectedUploadPortfolioId(created.id);
    } catch (err) {
      console.error('Failed to create portfolio:', err);
    }
  };

  const handleStartAnalysis = async () => {
    if (!selectedUploadPortfolioId || uploadFiles.length === 0) return;
    try {
      setIsAnalyzing(true);
      setUploadError(null);

      // Upload file to portfolio
      const uploadRes = await uploadToPile(selectedUploadPortfolioId, uploadFiles);
      if (uploadRes.errors && uploadRes.errors.length > 0) {
        setUploadError(uploadRes.errors.join(', '));
        return;
      }

      // Start run with the portfolio
      const runRes = await startPipelineWithPile(selectedUploadPortfolioId);
      setIsUploadModalOpen(false);
      setUploadFiles([]);
      if (runRes.run_ids && runRes.run_ids.length > 1) {
        navigate(`/reviews/portfolio?pileId=${selectedUploadPortfolioId}`);
      } else {
        navigate(`/pipeline?runId=${runRes.run_id}&pileId=${selectedUploadPortfolioId}`);
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Analysis failed to start');
    } finally {
      setIsAnalyzing(false);
    }
  };

  // ─── Counters Calculation ───────────────────────────────────────────────────
  let compliantCount = 0;
  let violationsCount = 0;
  let needsReviewCount = 0;

  portfolioDocs.forEach((doc) => {
    if (doc.verdict === 'COMPLIANT') compliantCount++;
    else if (doc.verdict === 'VIOLATION') violationsCount++;
    else needsReviewCount++;
  });

  if (portfolioDocs.length === 0) {
    runs.forEach((r) => {
      if (r.status === 'completed') compliantCount++;
      else if (r.status === 'failed') violationsCount++;
      else needsReviewCount++;
    });
  }

  const animatedCompliant = useCountUp(compliantCount, 500);
  const animatedViolations = useCountUp(violationsCount, 500);
  const animatedNeedsReview = useCountUp(needsReviewCount, 500);

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-background text-foreground select-none">
      {/* ─── 1. Left Sidebar ─────────────────────────────────────────────────── */}
      <AppSidebar
        sidebarCollapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed(!sidebarCollapsed)}
        portfolios={portfolios}
        onNewPortfolio={() => setIsNewPortfolioModalOpen(true)}
      />

      {/* ─── 2. Main Dashboard Content ────────────────────────────────────────── */}
      <main className="flex-1 overflow-y-auto subtle-scrollbar flex flex-col bg-background">
        {/* Top Header Bar */}
        <header className="h-16 border-b border-border bg-background/80 backdrop-blur-md px-6 md:px-8 flex items-center justify-between shrink-0 sticky top-0 z-10">
          <div>
            <h1 className="text-lg md:text-xl font-bold text-foreground tracking-tight">Portfolios</h1>
            <p className="text-xs text-muted-foreground hidden sm:block">
              Manage document collections, compliance reviews, and audit trails.
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSeedSample}
              disabled={isSeeding || isSeedingPreset}
              className="text-xs border-primary/30 text-primary hover:bg-primary/10"
            >
              <Sparkles className="h-3.5 w-3.5 mr-1.5 text-primary" />
              {isSeeding ? 'Creating sample…' : 'Try a sample'}
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRunLoanTestFiles}
              disabled={isSeeding || isSeedingPreset}
              className="text-xs border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/10"
            >
              <Play className="h-3.5 w-3.5 mr-1.5" />
              {isSeedingPreset ? 'Starting test files…' : 'Run Loan Test Files'}
            </Button>

            <Button
              size="sm"
              onClick={() => setIsUploadModalOpen(true)}
              className="bg-primary hover:bg-primary/90 text-primary-foreground font-medium shadow-sm text-xs"
            >
              <Upload className="h-3.5 w-3.5 mr-1.5" />
              Analyze documents
            </Button>
          </div>
        </header>

        {/* Dashboard Body */}
        <div className="p-6 md:p-8 space-y-8 max-w-7xl w-full mx-auto">
          {seedError && (
            <div
              role="alert"
              className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-300 flex items-center justify-between gap-3"
            >
              <span>{seedError}</span>
              <button
                type="button"
                onClick={() => setSeedError(null)}
                className="text-rose-200 hover:text-white font-medium"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Summary Counters */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card className="border-border bg-card">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-emerald-400 uppercase tracking-wider block">Compliant</span>
                  <span className="text-2xl md:text-3xl font-bold text-foreground mt-1 block font-mono">{animatedCompliant}</span>
                  <span className="text-[11px] text-muted-foreground mt-0.5 block">Rules passed with verified evidence</span>
                </div>
                <div className="h-10 w-10 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                  <ShieldCheck className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-rose-400 uppercase tracking-wider block">Violations</span>
                  <span className="text-2xl md:text-3xl font-bold text-foreground mt-1 block font-mono">{animatedViolations}</span>
                  <span className="text-[11px] text-muted-foreground mt-0.5 block">Regulatory caps & rules breached</span>
                </div>
                <div className="h-10 w-10 rounded-xl bg-rose-500/10 border border-rose-500/20 flex items-center justify-center text-rose-400">
                  <ShieldAlert className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-border bg-card">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <span className="text-xs font-medium text-amber-400 uppercase tracking-wider block">Needs review</span>
                  <span className="text-2xl md:text-3xl font-bold text-foreground mt-1 block font-mono">{animatedNeedsReview}</span>
                  <span className="text-[11px] text-muted-foreground mt-0.5 block">Uncertain items requiring approval</span>
                </div>
                <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
                  <AlertTriangle className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ─── 3. Portfolio Cards Grid ──────────────────────────────────────── */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">Document Portfolios</h2>
                <p className="text-xs text-muted-foreground">Collections of loan agreements, schedules, and policy documents.</p>
              </div>
              <button
                onClick={() => setIsNewPortfolioModalOpen(true)}
                className="text-xs text-primary hover:underline font-medium"
              >
                + New Portfolio
              </button>
            </div>

            {loading ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {[...Array(3)].map((_, i) => (
                  <Card key={i} className="border-border bg-card p-5 space-y-4">
                    <div className="flex items-center gap-3">
                      <Skeleton className="h-9 w-9 rounded-lg" />
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-4 w-28" />
                        <Skeleton className="h-3 w-16" />
                      </div>
                    </div>
                    <Skeleton className="h-8 w-full rounded" />
                    <Skeleton className="h-4 w-24" />
                  </Card>
                ))}
              </div>
            ) : portfolios.length === 0 ? (
              <EmptyState
                icon={Folder}
                title="No portfolios yet"
                description="Create a portfolio or start with sample microfinance loan documents to run automated compliance checks."
                action={{
                  label: isSeeding ? 'Creating sample...' : 'Try a sample portfolio',
                  onClick: handleSeedSample,
                  icon: Sparkles,
                }}
                secondaryAction={{
                  label: 'Create custom portfolio',
                  onClick: () => setIsNewPortfolioModalOpen(true),
                }}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {portfolios.map((portfolio) => {
                  // Derive real status from runs belonging to this portfolio
                  const portRuns = runs.filter((r) => r.pile_id === portfolio.id);
                  const activePortRuns = portRuns.filter((r) => r.status === 'running' || r.status === 'pending');
                  const pausedPortRuns = portRuns.filter((r) => r.status === 'paused');
                  const failedPortRuns = portRuns.filter((r) => r.status === 'failed');
                  const latestRun = portRuns[0];
                  const portfolioOverviewUrl = `/reviews/portfolio?pileId=${portfolio.id}`;

                  return (
                    <Card
                      key={portfolio.id}
                      onClick={() => navigate(portfolioOverviewUrl)}
                      className="border-border bg-card hover:border-primary/50 transition-all p-5 flex flex-col justify-between group shadow-sm cursor-pointer"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-3 mb-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="h-9 w-9 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
                              <Folder className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-foreground group-hover:text-primary transition truncate">
                                {portfolio.name}
                              </h3>
                              <span className="text-[11px] text-muted-foreground">
                                {portfolio.document_count} {portfolio.document_count === 1 ? 'document' : 'documents'}
                              </span>
                            </div>
                          </div>

                          <Badge
                            variant="outline"
                            className={`text-[10px] font-semibold uppercase tracking-wider shrink-0 ${activePortRuns.length > 0
                              ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-300'
                              : 'border-emerald-500/30 bg-emerald-500/10 text-emerald-400'
                              }`}
                          >
                            {activePortRuns.length > 0 ? 'Running' : 'Active'}
                          </Badge>
                        </div>

                        <div className="py-3 border-y border-border my-3 space-y-1.5 text-xs text-muted-foreground">
                          <div className="flex justify-between items-center">
                            <span className="text-muted-foreground text-[11px]">Analysis Status:</span>
                            {activePortRuns.length > 0 ? (
                              <span className="font-medium text-indigo-300 flex items-center gap-1">
                                <Clock className="h-3 w-3 animate-spin" />
                                Processing ({activePortRuns.length} left)
                              </span>
                            ) : failedPortRuns.length > 0 ? (
                              <span className="font-medium text-rose-400 flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" />
                                {failedPortRuns.length} Failed
                              </span>
                            ) : pausedPortRuns.length > 0 ? (
                              <span className="font-medium text-amber-400 flex items-center gap-1">
                                <AlertTriangle className="h-3 w-3" />
                                {pausedPortRuns.length} Needs Review
                              </span>
                            ) : latestRun ? (
                              <span className="font-medium text-emerald-400 flex items-center gap-1">
                                <CheckCircle2 className="h-3 w-3" />
                                Completed
                              </span>
                            ) : (
                              <span className="font-medium text-muted-foreground">Not run yet</span>
                            )}
                          </div>
                          <div className="flex justify-between items-center">
                            <span className="text-muted-foreground text-[11px]">Runs Recorded:</span>
                            <span className="font-medium text-foreground font-mono">{portRuns.length}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 gap-2">
                        <Link
                          to={portfolioOverviewUrl}
                          onClick={(e) => e.stopPropagation()}
                          className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
                        >
                          <span>Open documents</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Link>

                        {portfolio.document_count > 0 && activePortRuns.length === 0 ? (
                          <button
                            type="button"
                            onClick={(e) => handleRunPortfolio(portfolio.id, e)}
                            disabled={runningPortfolioId === portfolio.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary/15 hover:bg-primary/25 border border-primary/30 text-primary text-[11px] font-semibold transition disabled:opacity-50"
                          >
                            <Play className="h-3 w-3" />
                            <span>{runningPortfolioId === portfolio.id ? 'Starting…' : 'Run Analysis'}</span>
                          </button>
                        ) : latestRun ? (
                          <Link
                            to={portfolioOverviewUrl}
                            onClick={(e) => e.stopPropagation()}
                            className="text-xs text-muted-foreground hover:text-foreground transition"
                          >
                            Portfolio report ↗
                          </Link>
                        ) : null}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* ─── 4. Recent Reviews List with Readable Titles ───────────────────── */}
          <div className="space-y-4 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-foreground">Recent Compliance Reviews</h2>
                <p className="text-xs text-muted-foreground">Completed and in-progress loan agreement assessments.</p>
              </div>

              <div className="flex items-center gap-4">
                {runs.length > 0 && (
                  <button
                    type="button"
                    onClick={handleDeleteAllReviews}
                    disabled={isDeletingAll}
                    className="text-xs text-rose-400 hover:text-rose-300 font-medium inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{isDeletingAll ? 'Deleting…' : 'Delete all'}</span>
                  </button>
                )}
                <Link
                  to="/reviews/portfolio"
                  className="text-xs text-primary hover:underline font-medium inline-flex items-center gap-1"
                >
                  <span>View full portfolio report</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>

            <Card className="border-border bg-card overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/40 text-muted-foreground uppercase tracking-wider text-[10px]">
                      <th className="py-3 px-4 font-semibold">Review Title</th>
                      <th className="py-3 px-4 font-semibold">Portfolio</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Verdict</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {runs.slice(0, 10).map((run) => {
                      const title = formatRunTitle(run);

                      return (
                        <tr key={run.id} className="hover:bg-muted/30 transition">
                          <td className="py-3 px-4 font-medium text-foreground max-w-xs truncate">
                            <Link
                              to={`/pipeline?runId=${run.id}`}
                              className="hover:text-primary transition"
                              title={title}
                            >
                              {title}
                            </Link>
                          </td>
                          <td className="py-3 px-4 text-muted-foreground truncate max-w-[150px]">
                            {run.pile_name || 'General Portfolio'}
                          </td>
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${run.status === 'completed'
                                ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                                : run.status === 'failed'
                                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                                  : 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                                }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${run.status === 'completed'
                                  ? 'bg-emerald-400'
                                  : run.status === 'failed'
                                    ? 'bg-rose-400'
                                    : 'bg-amber-400'
                                  }`}
                              />
                              {run.status === 'completed' ? 'Completed' : run.status === 'failed' ? 'Failed' : 'Needs Review'}
                            </span>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold text-emerald-400 text-xs">
                              {run.status === 'completed' ? 'Compliant' : 'Needs review'}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right space-x-2">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => navigate(`/reviews/${run.id}/report`)}
                              className="h-7 text-xs text-primary hover:text-primary-foreground hover:bg-primary"
                            >
                              View Report
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => navigate(`/chat?pileId=${run.pile_id}&runId=${run.id}`)}
                              className="h-7 text-xs text-muted-foreground hover:text-foreground hover:bg-accent"
                            >
                              Ask AI
                            </Button>
                          </td>
                        </tr>
                      );
                    })}

                    {runs.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-12 text-center text-xs">
                          <div className="flex flex-col items-center justify-center space-y-2">
                            <FileClock className="w-8 h-8 text-primary/50 mb-1" />
                            <div className="text-foreground font-medium">No compliance reviews yet</div>
                            <div className="text-muted-foreground max-w-sm">
                              Upload loan agreements or click "Try a sample" above to begin your first automated regulatory audit.
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>
          </div>
        </div>
      </main>

      {/* ─── Upload & Analyze Modal ──────────────────────────────────────────── */}
      {isUploadModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-foreground">Analyze Documents</h3>
                <p className="text-xs text-muted-foreground">Upload loan agreements to extract facts and verify compliance.</p>
              </div>
              <button
                onClick={() => setIsUploadModalOpen(false)}
                className="p-1 rounded text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-foreground/80 block mb-1.5">
                  Select Target Portfolio
                </label>
                <select
                  value={selectedUploadPortfolioId}
                  onChange={(e) => setSelectedUploadPortfolioId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {portfolios.map((p) => (
                    <option key={p.id} value={p.id} className="bg-card text-foreground">
                      {p.name} ({p.document_count} docs)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-foreground/80 block mb-1.5">
                  Upload Loan Document(s)
                </label>
                <div className="rounded-xl border border-dashed border-border bg-background/50 p-6 text-center hover:border-primary/50 transition cursor-pointer relative">
                  <input
                    type="file"
                    multiple
                    onChange={(e) => setUploadFiles(Array.from(e.target.files || []))}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <Upload className="h-6 w-6 text-primary mx-auto mb-2" />
                  <span className="text-xs font-medium text-foreground/90 block">
                    {uploadFiles.length > 0
                      ? `${uploadFiles.length} file(s) selected: ${uploadFiles.map((f) => f.name).join(', ')}`
                      : 'Drop loan files here or click to browse'}
                  </span>
                  <span className="text-[10px] text-muted-foreground block mt-1">Supports PDF, TXT, DOCX</span>
                </div>
              </div>

              {uploadError && <p className="text-xs text-rose-400">{uploadError}</p>}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsUploadModalOpen(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleStartAnalysis}
                disabled={isAnalyzing || uploadFiles.length === 0}
                className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium"
              >
                {isAnalyzing ? 'Starting Analysis…' : 'Analyze documents'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ─── New Portfolio Modal ─────────────────────────────────────────────── */}
      {isNewPortfolioModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-sm font-bold text-foreground">Create New Portfolio</h3>
              <button
                onClick={() => setIsNewPortfolioModalOpen(false)}
                className="p-1 rounded text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label className="text-xs text-muted-foreground block mb-1">Portfolio Name</label>
              <input
                type="text"
                value={newPortfolioName}
                onChange={(e) => setNewPortfolioName(e.target.value)}
                placeholder="e.g. Q4 2024 Microfinance Audit"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                autoFocus
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsNewPortfolioModalOpen(false)}
                className="text-xs text-muted-foreground hover:text-foreground"
              >
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleCreatePortfolio}
                disabled={!newPortfolioName.trim()}
                className="bg-primary hover:bg-primary/90 text-primary-foreground text-xs font-medium"
              >
                Create Portfolio
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};


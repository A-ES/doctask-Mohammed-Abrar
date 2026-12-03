import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  BackgroundVariant,
  Position,
  applyNodeChanges,
} from '@xyflow/react';
import type { Node, Edge, NodeChange } from '@xyflow/react';
import '@xyflow/react/dist/style.css';

import { PipelineNode } from '@/components/pipeline/PipelineNode';
import { MergeNode } from '@/components/pipeline/MergeNode';
import { AddNode } from '@/components/pipeline/AddNode';
import { SmoothEdge } from '@/components/pipeline/SmoothEdge';
import { NodeDetailPanel } from '@/components/pipeline/NodeDetailPanel';
import { PendingReviewPanel } from '@/components/pipeline/PendingReviewPanel';
import { ReviewProgressBar } from '@/components/pipeline/ReviewProgressBar';
import { ComplianceReportPage } from '@/pages/ComplianceReportPage';
import { RunChatDrawer } from '@/components/pipeline/RunChatDrawer';
import { usePipelineState } from '@/hooks/usePipelineState';
import { applyDagreLayout } from '@/utils/pipelineLayout';
import { fetchPipelineRuns, fetchRunCost, fetchRunHistory, resumeRun, deleteRun, deleteAllRuns } from '@/services/pipelineApi';
import type { RunListItem, PileListItem, SeedDemoResponse } from '@/services/pipelineApi';
import { fetchPileDetail, startPipelineWithPile } from '@/services/pipelineApi';
import { ResumeButton } from '@/components/review/ResumeButton';
import { PilesPanel } from '@/components/pipeline/PilesPanel';
import type { NodeStatus, EdgeDecision } from '@/types/pipeline';
import { motion } from 'framer-motion';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { formatRunTitle } from '@/utils/runTitle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Separator } from '@/components/ui/separator';
import {
  LayoutDashboard,
  BarChart3,
  FileClock,
  MessagesSquare,
  ChevronsUpDown,
  ChevronLeft,
  ChevronRight,
  UserCog,
  Blocks,
  Plus,
  Search,
  Settings,
  UserCircle,
  LogOut,
  Trash2,
  FolderOpen,
  SlidersHorizontal,
  Menu,
  X,
  Upload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Sparkles,
  Clock,
  Coins,
  Cpu,
  Layers,
} from 'lucide-react';

// ─── Custom Checkbox ─────────────────────────────────────────────────────────

function CustomCheckbox({ checked, onChange, label }: { checked: boolean; onChange: () => void; label: string }) {
  return (
    <label className="group flex items-center gap-2.5 px-2 py-1.5 -mx-2 rounded-md cursor-pointer hover:bg-white/[0.04] transition-colors">
      <button
        role="checkbox"
        aria-checked={checked}
        onClick={onChange}
        className={`
          flex items-center justify-center w-4 h-4 rounded border transition-all duration-150
          ${checked
            ? 'bg-indigo-500 border-indigo-500 shadow-sm shadow-indigo-500/30'
            : 'border-white/25 bg-white/[0.04] group-hover:border-white/40'
          }
        `}
      >
        {checked && (
          <svg className="w-2.5 h-2.5 text-white" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round">
            <path d="M2.5 6l2.5 2.5 4.5-5" />
          </svg>
        )}
      </button>
      <span className={`text-[13px] transition-colors ${checked ? 'text-white/90' : 'text-white/60 group-hover:text-white/80'}`}>
        {label}
      </span>
    </label>
  );
}

// ─── Collapsible Filter Section ──────────────────────────────────────────────

function FilterSection({ title, defaultOpen = true, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        className="flex items-center justify-between w-full py-1.5 group"
      >
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45 group-hover:text-white/60 transition-colors">
          {title}
        </span>
        <svg
          className={`w-3 h-3 text-white/30 group-hover:text-white/50 transition-all duration-200 ${open ? '' : '-rotate-90'}`}
          viewBox="0 0 12 12"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <path d="M3 4.5l3 3 3-3" />
        </svg>
      </button>
      {open && (
        <div className="mt-1.5 space-y-0.5">
          {children}
        </div>
      )}
    </div>
  );
}

// ─── Sidebar ─────────────────────────────────────────────────────────────────

const STATUS_DOT_COLOR: Record<string, string> = {
  running: 'bg-indigo-400',
  completed: 'bg-emerald-400',
  failed: 'bg-rose-400',
  paused: 'bg-amber-400',
  cancelled: 'bg-amber-400',
  pending: 'bg-white/40',
};

const SIDEBAR_EXPANDED_WIDTH = 280;
const SIDEBAR_COLLAPSED_WIDTH = 64;

const sidebarVariants = {
  open: {
    width: SIDEBAR_EXPANDED_WIDTH,
  },
  closed: {
    width: SIDEBAR_COLLAPSED_WIDTH,
  },
};

const transitionProps = {
  type: 'tween',
  ease: 'easeOut',
  duration: 0.2,
} as const;

export function Sidebar({
  collapsed,
  onToggle,
  runs,
  activeRunId,
  onRunSelect,
  onRunDelete,
  onDeleteAllRuns,
  selectedPileId,
  onPileSelect,
  onDocumentsUploaded,
  onDemoSeeded,
  pendingApprovalsCount = 0,
  isMobile = false,
  mobileOpen = false,
  onCloseMobile,
}: {
  collapsed: boolean;
  onToggle: () => void;
  runs: RunListItem[];
  activeRunId: string | null;
  onRunSelect: (run: RunListItem) => void;
  onRunDelete: (runId: string) => void;
  onDeleteAllRuns?: () => void;
  selectedPileId: string | null;
  onPileSelect: (pile: PileListItem) => void;
  onDocumentsUploaded: () => void;
  onDemoSeeded: (result: SeedDemoResponse) => Promise<void>;
  pendingApprovalsCount?: number;
  isMobile?: boolean;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}) {
  const location = useLocation();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilters, setStatusFilters] = useState<Record<string, boolean>>({});
  const [docTypeFilters, setDocTypeFilters] = useState<Record<string, boolean>>({});
  const [playbookFilters, setPlaybookFilters] = useState<Record<string, boolean>>({});

  const orgName = 'Acme Financial';

  const toggle = (setter: React.Dispatch<React.SetStateAction<Record<string, boolean>>>, key: string) => {
    setter((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const filteredRuns = useMemo(() => {
    return runs.filter((r) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = (r.pile_name ?? '').toLowerCase().includes(q);
        const matchFile = (r.filename ?? '').toLowerCase().includes(q);
        const matchId = r.id.toLowerCase().includes(q);
        if (!matchName && !matchFile && !matchId) return false;
      }
      const hasStatusFilter = Object.values(statusFilters).some(Boolean);
      if (hasStatusFilter) {
        const statusKey = r.status.charAt(0).toUpperCase() + r.status.slice(1);
        if (!statusFilters[statusKey]) return false;
      }
      const hasDocTypeFilter = Object.values(docTypeFilters).some(Boolean);
      if (hasDocTypeFilter) {
        const fileLower = (r.filename ?? '').toLowerCase();
        const matchesDocType = Object.entries(docTypeFilters).some(([type, checked]) => {
          if (!checked) return false;
          if (type === 'Loan Agreement') return fileLower.includes('loan') || fileLower.includes('agreement');
          if (type === 'Disclosure') return fileLower.includes('disclosure') || fileLower.includes('disc');
          if (type === 'Policy Manual') return fileLower.includes('policy') || fileLower.includes('manual');
          if (type === 'Amendment') return fileLower.includes('amendment') || fileLower.includes('statement') || fileLower.includes('repayment');
          return fileLower.includes(type.toLowerCase());
        });
        if (!matchesDocType) return false;
      }
      const hasPlaybookFilter = Object.values(playbookFilters).some(Boolean);
      if (hasPlaybookFilter) {
        const pileLower = (r.pile_name ?? '').toLowerCase();
        const fileLower = (r.filename ?? '').toLowerCase();
        const matchesPlaybook = Object.entries(playbookFilters).some(([playbook, checked]) => {
          if (!checked) return false;
          if (playbook === 'Microfinance v1') return pileLower.includes('microfinance') || fileLower.includes('microfinance');
          if (playbook === 'Consumer Lending') return pileLower.includes('consumer') || pileLower.includes('lending');
          if (playbook === 'Regulatory Check') return pileLower.includes('regulatory') || pileLower.includes('compliance');
          return pileLower.includes(playbook.toLowerCase());
        });
        if (!matchesPlaybook) return false;
      }
      return true;
    });
  }, [runs, searchQuery, statusFilters, docTypeFilters, playbookFilters]);

  const renderContent = (isCollapsed: boolean) => (
    <>
      {/* ─── Header: Org Selector & Collapse Toggle ─── */}
      {isCollapsed ? (
        <div className="flex h-[54px] w-full shrink-0 items-center justify-between border-b border-white/[0.08] px-1.5 box-border min-w-0">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                className="flex h-7 w-7 items-center justify-center rounded text-white/90 hover:bg-white/[0.06] transition shrink-0"
                title={orgName}
                aria-label={orgName}
              >
                <Avatar className="size-5 rounded shrink-0 bg-indigo-600">
                  <AvatarFallback className="bg-indigo-600 text-[10px] text-white font-semibold">
                    {orgName.charAt(0)}
                  </AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 bg-[#131828] border-white/[0.1] text-white">
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <UserCog className="h-4 w-4" /> Manage members
              </DropdownMenuItem>
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <Blocks className="h-4 w-4" /> Integrations
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-white/[0.08]" />
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer">
                <Plus className="h-4 w-4" /> Create or join organization
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            onClick={onToggle}
            className="flex items-center justify-center h-7 w-7 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            title="Expand sidebar"
            aria-label="Expand sidebar"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      ) : (
        <div className="flex h-[54px] w-full shrink-0 items-center justify-between border-b border-white/[0.08] px-3.5 box-border min-w-0">
          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="flex items-center gap-2 px-1.5 py-1 text-white/90 hover:bg-white/[0.06] hover:text-white min-w-0"
              >
                <Avatar className="size-5 rounded shrink-0 bg-indigo-600">
                  <AvatarFallback className="bg-indigo-600 text-[10px] text-white font-semibold">
                    {orgName.charAt(0)}
                  </AvatarFallback>
                </Avatar>
                <div className="flex items-center gap-1.5 text-left min-w-0">
                  <span className="text-xs font-semibold tracking-tight text-white/90 truncate max-w-[120px]">
                    {orgName}
                  </span>
                  <ChevronsUpDown className="h-3.5 w-3.5 text-white/40 shrink-0" />
                </div>
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 bg-[#131828] border-white/[0.1] text-white">
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <UserCog className="h-4 w-4" /> Manage members
              </DropdownMenuItem>
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <Blocks className="h-4 w-4" /> Integrations
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-white/[0.08]" />
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer">
                <Plus className="h-4 w-4" /> Create or join organization
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            onClick={isMobile ? onCloseMobile : onToggle}
            className="flex items-center justify-center h-7 w-7 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition-colors shrink-0"
            title={isMobile ? 'Close sidebar' : 'Collapse sidebar'}
            aria-label={isMobile ? 'Close sidebar' : 'Collapse sidebar'}
          >
            {isMobile ? <X className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>
      )}

      {/* ─── Primary Navigation ─── */}
      {isCollapsed ? (
        <div className="px-2 py-2 shrink-0 space-y-2 border-b border-white/[0.06] flex flex-col items-center box-border">
          <Link
            to="/"
            className={`flex h-8 w-8 items-center justify-center rounded-md transition ${location.pathname === '/' || location.pathname.includes('/portfolios') || location.pathname.includes('/pipeline')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Portfolios"
            aria-label="Portfolios"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0 text-indigo-400" />
          </Link>
          <Link
            to="/demo"
            className={`flex h-8 w-8 items-center justify-center rounded-md transition ${location.pathname.includes('/demo') || location.pathname.includes('/app-1')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="App-1 Dashboard"
            aria-label="App-1 Dashboard"
          >
            <BarChart3 className="h-4 w-4 shrink-0 text-indigo-400" />
          </Link>
          <Link
            to={activeRunId ? `/review?runId=${activeRunId}` : '/review'}
            className={`flex h-8 w-8 items-center justify-center rounded-md transition relative ${location.pathname.includes('/review')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Review queue"
            aria-label="Review queue"
          >
            <FileClock className="h-4 w-4 shrink-0 text-sky-400" />
            {pendingApprovalsCount > 0 && (
              <span className="w-2 h-2 rounded-full bg-amber-400 absolute top-1 right-1" />
            )}
          </Link>
          <Link
            to="/chat"
            className={`flex h-8 w-8 items-center justify-center rounded-md transition ${location.pathname.includes('/chat')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Ask AI"
            aria-label="Ask AI"
          >
            <MessagesSquare className="h-4 w-4 shrink-0 text-purple-400" />
          </Link>
        </div>
      ) : (
        <div className="px-3.5 py-2 shrink-0 space-y-1 border-b border-white/[0.06] box-border min-w-0">
          <Link
            to="/"
            onClick={isMobile ? onCloseMobile : undefined}
            className={`flex h-8 items-center rounded-md px-2 transition min-w-0 ${location.pathname === '/' || location.pathname.includes('/portfolios') || location.pathname.includes('/pipeline')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Portfolios"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0 text-indigo-400" />
            <span className="ml-2.5 text-xs truncate">Portfolios</span>
          </Link>
          <Link
            to="/demo"
            onClick={isMobile ? onCloseMobile : undefined}
            className={`flex h-8 items-center rounded-md px-2 transition min-w-0 ${location.pathname.includes('/demo') || location.pathname.includes('/app-1')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="App-1 Dashboard"
          >
            <BarChart3 className="h-4 w-4 shrink-0 text-indigo-400" />
            <span className="ml-2.5 text-xs truncate">Analytics & Stats</span>
          </Link>
          <Link
            to={activeRunId ? `/review?runId=${activeRunId}` : '/review'}
            onClick={isMobile ? onCloseMobile : undefined}
            className={`flex h-8 items-center rounded-md px-2 transition min-w-0 ${location.pathname.includes('/review')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Review queue"
          >
            <FileClock className="h-4 w-4 shrink-0 text-sky-400" />
            <div className="ml-2.5 flex items-center justify-between flex-1 min-w-0">
              <span className="text-xs truncate">Review queue</span>
              {pendingApprovalsCount > 0 && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 border-none bg-amber-500/20 text-amber-300 font-semibold shrink-0">
                  {pendingApprovalsCount}
                </Badge>
              )}
            </div>
          </Link>
          <Link
            to="/chat"
            onClick={isMobile ? onCloseMobile : undefined}
            className={`flex h-8 items-center rounded-md px-2 transition min-w-0 ${location.pathname.includes('/chat')
                ? 'bg-indigo-500/15 text-indigo-300 font-medium'
                : 'text-white/60 hover:bg-white/[0.05] hover:text-white/90'
              }`}
            title="Ask AI"
          >
            <MessagesSquare className="h-4 w-4 shrink-0 text-purple-400" />
            <span className="ml-2.5 text-xs truncate">Ask AI</span>
          </Link>
        </div>
      )}

      {/* ─── Scrollable Workspace (Portfolios, Recent Reviews, Filters) ─── */}
      {isCollapsed ? (
        <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0 subtle-scrollbar">
          <div className="flex flex-col items-center py-4 space-y-3 text-white/40">
            <button
              onClick={onToggle}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06] hover:text-white transition"
              title="Search runs"
              aria-label="Search runs"
            >
              <Search className="h-4 w-4" />
            </button>
            <button
              onClick={onToggle}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06] hover:text-white transition"
              title="Portfolios"
              aria-label="Portfolios"
            >
              <FolderOpen className="h-4 w-4" />
            </button>
            <button
              onClick={onToggle}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06] hover:text-white transition relative"
              title="Recent Reviews"
              aria-label="Recent Reviews"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 absolute top-1.5 right-1.5 animate-pulse" />
              <FileClock className="h-4 w-4" />
            </button>
            <button
              onClick={onToggle}
              className="flex h-8 w-8 items-center justify-center rounded-md hover:bg-white/[0.06] hover:text-white transition"
              title="Filters"
              aria-label="Filters"
            >
              <SlidersHorizontal className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overflow-x-hidden min-h-0 min-w-0 px-3.5 py-3 space-y-4 subtle-scrollbar box-border">
          {/* Search */}
          <div className="relative w-full min-w-0 box-border">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-white/30 pointer-events-none" />
            <input
              type="text"
              placeholder="Search runs..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full box-border rounded-lg border border-white/[0.08] bg-white/[0.03] pl-8 pr-3 py-1.5 text-xs text-white/90 placeholder-white/30 transition-all focus:border-indigo-500/60 focus:outline-none focus:ring-1 focus:ring-indigo-500/30 hover:border-white/[0.15]"
            />
          </div>

          {/* Portfolios Section */}
          <PilesPanel
            selectedPileId={selectedPileId}
            onPileSelect={(pile) => {
              onPileSelect(pile);
              if (isMobile) onCloseMobile?.();
            }}
            onDocumentsUploaded={onDocumentsUploaded}
            onDemoSeeded={onDemoSeeded}
          />

          <Separator className="bg-white/[0.06]" />

          {/* Recent Reviews Section */}
          <div className="w-full min-w-0 box-border">
            <div className="flex items-center justify-between mb-2">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
                Recent Reviews ({filteredRuns.length})
              </span>
              {runs.length > 0 && onDeleteAllRuns && (
                <button
                  type="button"
                  onClick={onDeleteAllRuns}
                  className="inline-flex items-center gap-1 text-[10px] font-medium text-rose-400/80 hover:text-rose-300 transition-colors cursor-pointer"
                  title="Delete all reviews"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Delete all</span>
                </button>
              )}
            </div>
            <div className="space-y-1.5 w-full min-w-0 box-border">
              {filteredRuns.length === 0 && (
                <div className="py-2.5 px-2 text-center rounded-md border border-white/[0.05] bg-white/[0.02]">
                  <p className="text-[12px] text-white/40 italic">No reviews match active filters</p>
                  {(Object.values(statusFilters).some(Boolean) ||
                    Object.values(docTypeFilters).some(Boolean) ||
                    Object.values(playbookFilters).some(Boolean) ||
                    searchQuery.trim().length > 0) && (
                      <button
                        onClick={() => {
                          setSearchQuery('');
                          setStatusFilters({});
                          setDocTypeFilters({});
                          setPlaybookFilters({});
                        }}
                        className="mt-1.5 text-[11px] text-indigo-400 hover:text-indigo-300 underline block mx-auto cursor-pointer"
                      >
                        Clear all filters
                      </button>
                    )}
                </div>
              )}
              {filteredRuns.map((run) => {
                const isActive = run.id === activeRunId;
                const readableTitle = formatRunTitle(run, run.pile_name ?? undefined);
                return (
                  <div
                    key={run.id}
                    onClick={() => {
                      onRunSelect(run);
                      if (isMobile) onCloseMobile?.();
                    }}
                    className={`
                      group rounded-lg border px-2.5 py-2 cursor-pointer transition-all duration-150 w-full min-w-0 box-border
                      ${isActive
                        ? 'border-indigo-500/40 bg-indigo-500/[0.09] border-l-[3px] border-l-indigo-500'
                        : 'border-white/[0.06] bg-white/[0.02] hover:border-white/[0.14] hover:bg-white/[0.04]'
                      }
                    `}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full flex-shrink-0 ${STATUS_DOT_COLOR[run.status] ?? 'bg-white/30'
                          } ${run.status === 'running' ? 'animate-pulse' : ''}`}
                      />
                      <div className="min-w-0 flex-1">
                        <span
                          className={`text-xs font-medium truncate block ${isActive ? 'text-white/95' : 'text-white/60 group-hover:text-white/80'
                            }`}
                          title={readableTitle}
                        >
                          {readableTitle}
                        </span>
                        {run.pile_name && (
                          <span className="text-[10px] text-white/30 truncate block" title={run.pile_name}>
                            Portfolio: {run.pile_name}
                          </span>
                        )}
                      </div>
                      {(run.needs_recheck_count ?? 0) > 0 && (
                        <span
                          className="flex-shrink-0 inline-flex items-center rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-amber-500/15 text-amber-300 border border-amber-500/30"
                          title="Flagged for re-review"
                        >
                          {run.needs_recheck_count}
                        </span>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onRunDelete(run.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 rounded text-white/30 hover:text-rose-400 hover:bg-rose-500/10 transition-all shrink-0"
                        title="Delete run"
                        aria-label="Delete run"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <Separator className="bg-white/[0.06]" />

          {/* Filters Section */}
          <div className="space-y-3 w-full min-w-0 box-border">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/45">
                Filters
              </span>
              {(Object.values(statusFilters).some(Boolean) ||
                Object.values(docTypeFilters).some(Boolean) ||
                Object.values(playbookFilters).some(Boolean)) && (
                  <button
                    onClick={() => {
                      setStatusFilters({});
                      setDocTypeFilters({});
                      setPlaybookFilters({});
                    }}
                    className="text-[10px] text-indigo-400 hover:text-indigo-300 font-medium cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
            </div>
            <FilterSection title="Status">
              {['Running', 'Completed', 'Failed', 'Paused'].map((s) => (
                <CustomCheckbox
                  key={s}
                  label={s}
                  checked={!!statusFilters[s]}
                  onChange={() => toggle(setStatusFilters, s)}
                />
              ))}
            </FilterSection>

            <FilterSection title="Document Type">
              {['Loan Agreement', 'Disclosure', 'Policy Manual', 'Amendment'].map((t) => (
                <CustomCheckbox
                  key={t}
                  label={t}
                  checked={!!docTypeFilters[t]}
                  onChange={() => toggle(setDocTypeFilters, t)}
                />
              ))}
            </FilterSection>

            <FilterSection title="Playbook">
              {['Microfinance v1', 'Consumer Lending', 'Regulatory Check'].map((p) => (
                <CustomCheckbox
                  key={p}
                  label={p}
                  checked={!!playbookFilters[p]}
                  onChange={() => toggle(setPlaybookFilters, p)}
                />
              ))}
            </FilterSection>
          </div>
        </div>
      )}

      {/* ─── Footer: Settings & User Account (Alex Morgan) ─── */}
      {isCollapsed ? (
        <div className="px-2 py-2.5 border-t border-white/[0.08] shrink-0 space-y-2 flex flex-col items-center box-border">
          <button
            onClick={onToggle}
            className="flex h-8 w-8 items-center justify-center rounded-md text-white/60 hover:bg-white/[0.06] hover:text-white transition"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4 shrink-0 text-white/50" />
          </button>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                className="flex h-8 w-8 items-center justify-center rounded-md text-white/70 hover:bg-white/[0.06] hover:text-white transition"
                title="Alex Morgan (Compliance Officer)"
                aria-label="Alex Morgan (Compliance Officer)"
              >
                <Avatar className="size-5 shrink-0 rounded-full">
                  <AvatarFallback className="bg-indigo-600 text-[10px] text-white">AM</AvatarFallback>
                </Avatar>
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="right" sideOffset={8} align="end" className="w-56 bg-[#131828] border-white/[0.1] text-white">
              <div className="flex items-center gap-2.5 p-2">
                <Avatar className="size-7 rounded-full">
                  <AvatarImage src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80" />
                  <AvatarFallback className="bg-indigo-600 text-xs text-white">AM</AvatarFallback>
                </Avatar>
                <div className="flex flex-col text-left min-w-0">
                  <span className="text-xs font-semibold text-white truncate">Alex Morgan</span>
                  <span className="text-[11px] text-white/50 truncate">Compliance Officer</span>
                </div>
              </div>
              <DropdownMenuSeparator className="bg-white/[0.08]" />
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <UserCircle className="h-4 w-4" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-rose-400 hover:text-rose-300 cursor-pointer">
                <LogOut className="h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : (
        <div className="px-3.5 py-2.5 border-t border-white/[0.08] shrink-0 space-y-1 box-border min-w-0">
          <button
            onClick={isMobile ? onCloseMobile : onToggle}
            className="flex h-8 w-full items-center rounded-md px-2 text-white/60 hover:bg-white/[0.06] hover:text-white transition min-w-0"
            title="Settings"
            aria-label="Settings"
          >
            <Settings className="h-4 w-4 shrink-0 text-white/50" />
            <span className="ml-2.5 text-xs truncate">Settings</span>
          </button>

          <DropdownMenu modal={false}>
            <DropdownMenuTrigger asChild>
              <button
                className="flex h-9 w-full items-center gap-2 rounded-md px-2 text-white/70 hover:bg-white/[0.06] hover:text-white transition min-w-0"
                title="Alex Morgan (Compliance Officer)"
                aria-label="Alex Morgan (Compliance Officer)"
              >
                <Avatar className="size-5 shrink-0 rounded-full">
                  <AvatarImage src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80" />
                  <AvatarFallback className="bg-indigo-600 text-[10px] text-white">AM</AvatarFallback>
                </Avatar>
                <div className="flex flex-col text-left truncate flex-1 min-w-0">
                  <span className="text-xs font-medium text-white truncate">Alex Morgan</span>
                  <span className="text-[10px] text-white/40 truncate">Compliance Officer</span>
                </div>
                <ChevronsUpDown className="h-3.5 w-3.5 text-white/40 shrink-0" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent side="top" sideOffset={6} align="start" className="w-56 bg-[#131828] border-white/[0.1] text-white">
              <div className="flex items-center gap-2.5 p-2">
                <Avatar className="size-7 rounded-full">
                  <AvatarImage src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80" />
                  <AvatarFallback className="bg-indigo-600 text-xs text-white">AM</AvatarFallback>
                </Avatar>
                <div className="flex flex-col text-left min-w-0">
                  <span className="text-xs font-semibold text-white truncate">Alex Morgan</span>
                  <span className="text-[11px] text-white/50 truncate">alex.morgan@anchora.compliance</span>
                </div>
              </div>
              <DropdownMenuSeparator className="bg-white/[0.08]" />
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <UserCircle className="h-4 w-4" /> Profile
              </DropdownMenuItem>
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-rose-400 hover:text-rose-300 cursor-pointer">
                <LogOut className="h-4 w-4" /> Sign out
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      )}
    </>
  );

  if (isMobile) {
    return (
      <>
        {mobileOpen && (
          <div
            className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm transition-opacity"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
        )}
        <aside
          className={`sidebar fixed inset-y-0 left-0 z-50 h-full w-[280px] border-r border-white/[0.08] bg-[#0c101d] flex flex-col select-none overflow-hidden overflow-x-hidden box-border shadow-2xl transition-transform duration-300 ease-in-out min-w-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full pointer-events-none'
            }`}
          aria-label="Sidebar navigation"
        >
          {renderContent(false)}
        </aside>
      </>
    );
  }

  return (
    <motion.aside
      className="sidebar relative z-30 h-full shrink-0 border-r border-white/[0.08] bg-[#0c101d] flex flex-col select-none overflow-hidden overflow-x-hidden box-border min-w-0"
      initial={collapsed ? 'closed' : 'open'}
      animate={collapsed ? 'closed' : 'open'}
      variants={sidebarVariants}
      transition={transitionProps}
      aria-label="Sidebar navigation"
    >
      {renderContent(collapsed)}
    </motion.aside>
  );
}

// ─── TopBar with Exactly 3 Tabs & 3 Summary Counters ────────────────────────

interface TopBarProps {
  activeTab: 'report' | 'review_queue' | 'details';
  onTabChange: (tab: 'report' | 'review_queue' | 'details') => void;
  runStatus: string;
  connectionLost: boolean;
  activeRun: RunListItem | null;
  selectedPileName: string | null;
  summaryCounters: {
    compliant: number;
    violations: number;
    needs_review: number;
  };
  pendingCount: number;
  onStartAnalysis: () => void;
  isUploading: boolean;
  canResume: boolean;
  isResuming: boolean;
  onResume: () => void;
  onAskAboutReport: () => void;
  onToggleMobileMenu?: () => void;
}

function TopBar({
  activeTab,
  onTabChange,
  runStatus,
  connectionLost,
  activeRun,
  selectedPileName,
  summaryCounters,
  pendingCount,
  onStartAnalysis,
  isUploading,
  canResume,
  isResuming,
  onResume,
  onAskAboutReport,
  onToggleMobileMenu,
}: TopBarProps) {
  const readableTitle = activeRun
    ? formatRunTitle(activeRun, selectedPileName ?? undefined)
    : selectedPileName
      ? `${selectedPileName} · Review`
      : 'Loan Agreement Review';

  return (
    <div className="flex items-center justify-between h-14 px-3 sm:px-4 border-b border-white/[0.06] bg-[#0c0f1a]/85 backdrop-blur-md min-w-0 shrink-0 gap-2 sm:gap-3">
      {/* Left: Readable Title & Summary Counters */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            onClick={onToggleMobileMenu}
            className="md:hidden p-1.5 -ml-1 text-white/70 hover:text-white rounded-md hover:bg-white/[0.06] transition-colors shrink-0"
            title="Open sidebar"
            aria-label="Open sidebar"
          >
            <Menu className="h-5 w-5" />
          </button>
        )}

        <div className="min-w-0 flex items-center gap-1.5 sm:gap-2">
          <span
            className="text-xs sm:text-sm font-semibold text-white/95 truncate max-w-[130px] sm:max-w-[200px] md:max-w-[280px] lg:max-w-[360px]"
            title={readableTitle}
          >
            {readableTitle}
          </span>

          {connectionLost && (
            <span className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-medium text-amber-300 border border-amber-500/30 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Reconnecting
            </span>
          )}

          {!connectionLost && runStatus === 'running' && (
            <span className="flex items-center gap-1 rounded-full bg-indigo-500/20 px-2 py-0.5 text-[10px] font-medium text-indigo-300 border border-indigo-500/30 shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
              Analyzing
            </span>
          )}
        </div>

        {/* Exactly: Compliant, Violations, Needs review counters */}
        <div className="hidden xl:flex items-center gap-2 border-l border-white/[0.08] pl-3">
          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>Compliant</span>
            <span className="font-bold text-white bg-emerald-500/30 px-1.5 py-0.2 rounded-full text-[10px]">
              {summaryCounters.compliant}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-rose-500/15 text-rose-300 border border-rose-500/30">
            <XCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            <span>Violations</span>
            <span className="font-bold text-white bg-rose-500/30 px-1.5 py-0.2 rounded-full text-[10px]">
              {summaryCounters.violations}
            </span>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-amber-500/15 text-amber-300 border border-amber-500/30">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
            <span>Needs review</span>
            <span className="font-bold text-white bg-amber-500/30 px-1.5 py-0.2 rounded-full text-[10px]">
              {summaryCounters.needs_review}
            </span>
          </div>
        </div>
      </div>

      {/* Center: The Exactly 3 Tabs */}
      <div className="flex items-center rounded-lg border border-white/[0.08] bg-white/[0.03] p-0.5 shrink-0 overflow-x-auto subtle-scrollbar">
        <button
          onClick={() => onTabChange('report')}
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${activeTab === 'report'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
            }`}
        >
          Report
        </button>
        <button
          onClick={() => onTabChange('review_queue')}
          className={`relative px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors flex items-center gap-1.5 ${activeTab === 'review_queue'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
            }`}
        >
          <span>Review queue</span>
          {pendingCount > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-amber-500 text-[10px] font-bold text-black shadow-sm">
              {pendingCount}
            </span>
          )}
        </button>
        <button
          onClick={() => onTabChange('details')}
          className={`px-2.5 sm:px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors ${activeTab === 'details'
              ? 'bg-indigo-600 text-white shadow-sm'
              : 'text-white/60 hover:text-white hover:bg-white/[0.04]'
            }`}
        >
          Details
        </button>
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={onAskAboutReport}
          className="flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold bg-indigo-600/20 text-indigo-200 border border-indigo-500/30 hover:bg-indigo-600/30 transition-colors"
          title="Ask AI about this compliance report"
        >
          <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
          <span className="hidden sm:inline">Ask about this report</span>
        </button>

        <button
          onClick={onStartAnalysis}
          disabled={isUploading || runStatus === 'running'}
          className={`flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition-all shadow-sm ${isUploading || runStatus === 'running'
              ? 'bg-indigo-600/50 cursor-not-allowed'
              : 'bg-indigo-600 hover:bg-indigo-500 shadow-indigo-600/20'
            }`}
        >
          <Upload className="w-3.5 h-3.5" />
          <span>{isUploading ? 'Analyzing...' : runStatus === 'running' ? 'Running...' : 'Analyze documents'}</span>
        </button>

        <ResumeButton canResume={canResume} isResuming={isResuming} onResume={onResume} />
      </div>
    </div>
  );
}

// ─── Node/Edge definitions for DAG Details Graph ─────────────────────────────

interface NodeDef {
  id: string;
  label: string;
  icon: string;
  type: 'stageNode' | 'mergeNode' | 'addNode';
}

const GRAPH_NODES: NodeDef[] = [
  { id: 'start', label: 'Start', icon: 'play', type: 'stageNode' },
  { id: 'ingest', label: 'Ingest', icon: 'download', type: 'stageNode' },
  { id: 'extract_text', label: 'Extract Text', icon: 'document', type: 'stageNode' },
  { id: 'classify_document', label: 'Classify', icon: 'brain', type: 'stageNode' },
  { id: 'chunk', label: 'Chunk', icon: 'document', type: 'stageNode' },
  { id: 'embed', label: 'Embed', icon: 'document', type: 'stageNode' },
  { id: 'extract_claims', label: 'Extract Claims', icon: 'search', type: 'stageNode' },
  { id: 'match_rules', label: 'Match Rules', icon: 'search', type: 'stageNode' },
  { id: 'match_rules_against_sources', label: 'Match Sources', icon: 'search', type: 'stageNode' },
  { id: 'merge_findings', label: 'Merge Findings', icon: 'merge', type: 'mergeNode' },
  { id: 'score_confidence', label: 'Score', icon: 'brain', type: 'stageNode' },
  { id: 'route_to_queue', label: 'Route to Queue', icon: 'shield', type: 'stageNode' },
  { id: 'human_review', label: 'Human Review', icon: 'shield', type: 'stageNode' },
  { id: 'finalize', label: 'Finalize', icon: 'play', type: 'stageNode' },
];

const GRAPH_EDGES: Array<[string, string]> = [
  ['start', 'ingest'],
  ['ingest', 'extract_text'],
  ['extract_text', 'classify_document'],
  ['classify_document', 'chunk'],
  ['chunk', 'embed'],
  ['embed', 'extract_claims'],
  ['extract_claims', 'match_rules'],
  ['extract_claims', 'match_rules_against_sources'],
  ['match_rules', 'merge_findings'],
  ['match_rules_against_sources', 'merge_findings'],
  ['merge_findings', 'score_confidence'],
  ['score_confidence', 'route_to_queue'],
  ['route_to_queue', 'human_review'],
  ['human_review', 'finalize'],
];

function buildNodes(nodeStatuses: Record<string, NodeStatus>): Node[] {
  return GRAPH_NODES.map((def) => {
    const status: NodeStatus =
      def.id === 'start'
        ? (nodeStatuses['ingest'] === 'complete' || nodeStatuses['ingest'] === 'processing')
          ? 'complete'
          : 'ready'
        : (nodeStatuses[def.id] ?? 'ready');

    return {
      id: def.id,
      type: def.type,
      position: { x: 0, y: 0 },
      data: { label: def.label, status, icon: def.icon },
      draggable: true,
      sourcePosition: Position.Bottom,
      targetPosition: Position.Top,
    };
  });
}

function buildEdges(
  nodeStatuses: Record<string, NodeStatus>,
  edgeDecisions: Record<string, EdgeDecision>
): Edge[] {
  const edges: Edge[] = GRAPH_EDGES.map(([src, tgt]) => {
    const edgeId = `e-${src}-${tgt}`;
    const decision = edgeDecisions[edgeId] ?? undefined;
    return {
      id: edgeId,
      source: src,
      target: tgt,
      type: 'smoothEdge',
      data: { sourceStatus: nodeStatuses[src] ?? 'ready', decision },
    };
  });

  for (const [nodeName, status] of Object.entries(nodeStatuses)) {
    if (status === 'escalated' && nodeName !== 'route_to_queue') {
      edges.push({
        id: `e-escalate-${nodeName}-rtq`,
        source: nodeName,
        target: 'route_to_queue',
        type: 'smoothEdge',
        data: { sourceStatus: 'escalated', decision: 'escalate' as EdgeDecision },
      });
    }
  }

  return edges;
}

// ─── Main PipelineCanvas Component ──────────────────────────────────────────

export function PipelineCanvas() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlRunId = searchParams.get('runId');
  const urlPileId = searchParams.get('pileId');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('sidebar_collapsed');
      return saved !== null ? JSON.parse(saved) : false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('sidebar_collapsed', JSON.stringify(sidebarCollapsed));
    } catch {
      // ignore
    }
  }, [sidebarCollapsed]);

  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 768;
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) {
        setMobileDrawerOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // ─── Exactly Three Tabs ───────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<'report' | 'review_queue' | 'details'>('report');

  // Details Tab Sub-View: 'graph' | 'history' | 'cost'
  const [detailsOverlayMode, setDetailsOverlayMode] = useState<'graph' | 'history' | 'cost'>('graph');

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedNodeLabel, setSelectedNodeLabel] = useState('');

  // Runs and active state
  const [activeRunId, setActiveRunId] = useState<string | null>(urlRunId);
  const [_activeFilename, setActiveFilename] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [_runs, setRuns] = useState<RunListItem[]>([]);

  // Portfolio state
  const [selectedPileId, setSelectedPileId] = useState<string | null>(urlPileId);
  const [selectedPileName, setSelectedPileName] = useState<string | null>(null);

  // Run Chat drawer state
  const [chatDrawerOpen, setChatDrawerOpen] = useState(false);
  const [chatDrawerQuestion, setChatDrawerQuestion] = useState('');

  const activeRun = useMemo(() => {
    return _runs.find((r) => r.id === activeRunId) ?? null;
  }, [_runs, activeRunId]);

  const effectivePileId = useMemo(() => {
    return activeRun?.pile_id ?? selectedPileId;
  }, [activeRun, selectedPileId]);

  // Live SSE / polling state
  const { nodeStatuses, edgeDecisions, recentTransitions, runState, connectionLost } = usePipelineState(activeRunId);

  // Technical details data (cost and history)
  const [costData, setCostData] = useState<Record<string, { time: string; cost: string }>>({});
  const [totalCostLabel, setTotalCostLabel] = useState<string | null>(null);
  const [historyCounts, setHistoryCounts] = useState<Record<string, number>>({});
  const [runTechnicalData, setRunTechnicalData] = useState<{
    duration_ms?: number;
    tokens?: number;
    cost_usd?: number;
    playbook_version?: string;
  }>({});

  // Resume state
  const [isResuming, setIsResuming] = useState(false);

  // Pending approvals count
  const [pendingApprovalsCount, setPendingApprovalsCount] = useState(0);

  // Summary counters: Compliant, Violations, Needs review
  const [summaryCounters, setSummaryCounters] = useState({
    compliant: 0,
    violations: 0,
    needs_review: 0,
  });

  // Fetch summary counters from report endpoint
  useEffect(() => {
    if (!activeRunId) {
      setSummaryCounters({ compliant: 0, violations: 0, needs_review: 0 });
      return;
    }

    const fetchReportCounts = async () => {
      try {
        const res = await fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/api/v1/runs/${activeRunId}/report`);
        if (res.ok) {
          const data = await res.json();
          if (data && data.checks) {
            const comp = data.checks.filter((c: any) => c.verdict === 'COMPLIANT').length;
            const viol = data.checks.filter((c: any) => c.verdict === 'VIOLATION').length;
            const nr = data.checks.filter((c: any) => c.verdict === 'NEEDS_REVIEW').length + (data.needs_review?.length || 0);
            setSummaryCounters({
              compliant: comp,
              violations: viol,
              needs_review: nr,
            });
            if (data.technical) {
              setRunTechnicalData({
                duration_ms: data.technical.duration_ms,
                tokens: data.technical.total_tokens,
                cost_usd: data.technical.cost_usd,
                playbook_version: data.technical.playbook_version,
              });
            }
            return;
          }
        }
      } catch {
        // fallback
      }

      setSummaryCounters({
        compliant: runState?.run_status === 'completed' ? 4 : 0,
        violations: 0,
        needs_review: pendingApprovalsCount,
      });
    };

    fetchReportCounts();
  }, [activeRunId, runState?.run_status, pendingApprovalsCount]);

  // Fetch cost data for Details tab (refreshes as nodes complete)
  useEffect(() => {
    if (activeTab !== 'details' || !activeRunId) return;

    fetchRunCost(activeRunId)
      .then((result) => {
        const perNode: Record<string, { time: string; cost: string }> = {};
        for (const stage of result.stages) {
          const timeSec = stage.duration_ms != null ? `${(stage.duration_ms / 1000).toFixed(1)}s` : '—';
          const costUsd = stage.cost_usd != null ? `$${stage.cost_usd.toFixed(4)}` : '—';
          perNode[stage.stage] = { time: timeSec, cost: costUsd };
        }
        setCostData(perNode);
        const totalSec = (result.total_duration_ms / 1000).toFixed(1);
        setTotalCostLabel(`$${result.total_cost_usd.toFixed(4)} · ${totalSec}s`);
      })
      .catch(() => {
        setCostData({});
        setTotalCostLabel(null);
      });
  }, [activeTab, activeRunId, runState?.completed_nodes?.length, runState?.run_status]);

  // Fetch history data for Details tab (refreshes as nodes complete)
  useEffect(() => {
    if (activeTab !== 'details' || !activeRunId) return;

    fetchRunHistory(activeRunId)
      .then((result) => {
        const counts: Record<string, number> = {};
        for (const entry of result.entries) {
          const key = entry.entity_id;
          counts[key] = (counts[key] ?? 0) + 1;
        }
        setHistoryCounts(counts);
      })
      .catch(() => {
        setHistoryCounts({});
      });
  }, [activeTab, activeRunId, runState?.completed_nodes?.length, runState?.run_status]);

  // Live poll pending approvals
  useEffect(() => {
    if (!activeRunId) {
      setPendingApprovalsCount(0);
      return;
    }

    let cancelled = false;
    const fetchPending = () => {
      fetch(`${import.meta.env.VITE_API_BASE_URL ?? ''}/approval/runs/${activeRunId}/queue`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (!cancelled && data) setPendingApprovalsCount(data.pending ?? 0);
        })
        .catch(() => { });
    };

    fetchPending();
    const interval = setInterval(fetchPending, 10_000);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [activeRunId]);

  // Sync URL query params (?runId=...&pileId=...) when navigated from dashboard
  useEffect(() => {
    if (urlPileId) {
      setSelectedPileId(urlPileId);
    }
    if (urlRunId) {
      setActiveRunId(urlRunId);
    }
  }, [urlRunId, urlPileId]);

  // Load existing runs on mount / URL navigation (only sets activeRunId on initial load or URL change)
  useEffect(() => {
    fetchPipelineRuns()
      .then((fetchedRuns) => {
        setRuns(fetchedRuns);
        if (urlRunId) {
          const matched = fetchedRuns.find((r) => r.id === urlRunId);
          setActiveRunId(urlRunId);
          if (matched) setActiveFilename(matched.filename);
          return;
        }
        if (urlPileId) {
          const pileRun =
            fetchedRuns.find((r) => r.pile_id === urlPileId && (r.status === 'running' || r.status === 'pending')) ??
            fetchedRuns.find((r) => r.pile_id === urlPileId);
          if (pileRun) {
            setActiveRunId(pileRun.id);
            setActiveFilename(pileRun.filename);
            return;
          }
        }
        const running = fetchedRuns.find((r) => r.status === 'running' || r.status === 'pending');
        if (running) {
          setActiveRunId((prev) => prev ?? running.id);
          setActiveFilename((prev) => prev ?? running.filename);
        } else if (fetchedRuns.length > 0) {
          setActiveRunId((prev) => prev ?? fetchedRuns[0].id);
          setActiveFilename((prev) => prev ?? fetchedRuns[0].filename);
        }
      })
      .catch(() => { });
  }, [urlRunId, urlPileId]);

  // Refresh sidebar run statuses when the active run's status changes without hijacking selection
  useEffect(() => {
    if (!runState?.run_status) return;
    fetchPipelineRuns()
      .then((fetchedRuns) => {
        setRuns(fetchedRuns);
      })
      .catch(() => { });
  }, [runState?.run_status]);

  // Handle "Analyze documents" (was Start pipeline)
  const handleStartAnalysis = useCallback(async () => {
    if (!selectedPileId) {
      alert('Please select a portfolio first.');
      return;
    }

    setIsUploading(true);
    try {
      const detail = await fetchPileDetail(selectedPileId);
      if (detail.documents.length === 0) {
        alert('The selected portfolio has no documents. Upload files first.');
        setIsUploading(false);
        return;
      }

      const firstDoc = detail.documents[0];
      const startResult = await startPipelineWithPile(selectedPileId);

      if (startResult.run_ids && startResult.run_ids.length > 1) {
        navigate(`/reviews/portfolio?pileId=${selectedPileId}`);
        return;
      }

      setActiveRunId(startResult.run_id);
      setActiveFilename(selectedPileName ?? detail.name);
      setActiveTab('report');

      setRuns((prev) => [
        {
          id: startResult.run_id,
          status: 'running',
          started_at: new Date().toISOString(),
          document_id: firstDoc.document_id,
          filename: firstDoc.filename,
          pile_id: selectedPileId,
          pile_name: selectedPileName ?? detail.name,
        },
        ...prev,
      ]);
    } catch (err) {
      console.error('Pipeline analysis start failed:', err);
      alert(`Failed to start analysis: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsUploading(false);
    }
  }, [selectedPileId, selectedPileName]);

  // Resume handler
  const handleResume = useCallback(async () => {
    if (!activeRunId) return;
    setIsResuming(true);
    try {
      await resumeRun(activeRunId);
      fetchPipelineRuns().then(setRuns).catch(() => { });
    } catch (err) {
      console.error('Resume failed:', err);
      alert(`Failed to resume: ${err instanceof Error ? err.message : 'Unknown error'}`);
    } finally {
      setIsResuming(false);
    }
  }, [activeRunId]);

  const canResume = Boolean(
    activeRunId &&
    runState &&
    ['paused', 'cancelled', 'failed'].includes(runState.run_status)
  );

  const handlePileSelect = useCallback((pile: PileListItem) => {
    setSelectedPileId(pile.id);
    setSelectedPileName(pile.name);
  }, []);

  const handleDemoSeeded = useCallback(async (result: SeedDemoResponse) => {
    if (!result.pile_id) return;
    navigate(`/reviews/portfolio?pileId=${result.pile_id}`);
  }, [navigate]);

  const handleDocumentsUploaded = useCallback(() => {
    // PilesPanel handles its own refresh
  }, []);

  const nodeTypes = useMemo(() => ({
    stageNode: PipelineNode,
    mergeNode: MergeNode,
    addNode: AddNode,
  }), []);

  const edgeTypes = useMemo(() => ({
    smoothEdge: SmoothEdge,
  }), []);

  const transitionedNodeIds = useMemo(
    () => new Set(recentTransitions.map((t) => t.nodeId)),
    [recentTransitions]
  );

  const edges = useMemo(() => buildEdges(nodeStatuses, edgeDecisions), [nodeStatuses, edgeDecisions]);

  const [nodes, setNodes] = useState<Node[]>(() => {
    const raw = buildNodes(nodeStatuses);
    const laid = applyDagreLayout(raw, edges, { nodesep: 100, ranksep: 120 });
    return laid.map((node) => ({
      ...node,
      data: {
        ...node.data,
        overlayMode: detailsOverlayMode === 'graph' ? 'none' : detailsOverlayMode,
        historyCount: historyCounts[node.id] ?? 0,
        costData: costData[node.id] ?? null,
      },
    }));
  });

  useEffect(() => {
    setNodes((currentNodes) =>
      currentNodes.map((node) => {
        const status: NodeStatus =
          node.id === 'start'
            ? (nodeStatuses['ingest'] === 'complete' || nodeStatuses['ingest'] === 'processing')
              ? 'complete'
              : 'ready'
            : (nodeStatuses[node.id] ?? 'ready');

        const nodeDef = GRAPH_NODES.find((n) => n.id === node.id);
        return {
          ...node,
          data: {
            label: nodeDef?.label ?? node.id,
            status,
            icon: nodeDef?.icon ?? 'document',
            justTransitioned: transitionedNodeIds.has(node.id),
            overlayMode: detailsOverlayMode === 'graph' ? 'none' : detailsOverlayMode,
            historyCount: historyCounts[node.id] ?? 0,
            costData: costData[node.id] ?? null,
          },
        };
      })
    );
  }, [nodeStatuses, transitionedNodeIds, detailsOverlayMode, costData, historyCounts]);

  const onNodesChange = useCallback((changes: NodeChange[]) => {
    setNodes((nds) => applyNodeChanges(changes, nds));
  }, []);

  const handleNodeClick = useCallback((_: unknown, node: Node) => {
    if (node.id === 'start') return;
    setSelectedNodeId(node.id);
    setSelectedNodeLabel((node.data as { label?: string }).label ?? node.id);
  }, []);

  const handleClosePanel = useCallback(() => {
    setSelectedNodeId(null);
  }, []);

  // Compute currentNode and completedNodes for 5-step progress bar
  const currentNodeId = useMemo(() => {
    for (const [nodeId, status] of Object.entries(nodeStatuses)) {
      if (status === 'processing') return nodeId;
    }
    return null;
  }, [nodeStatuses]);

  const completedNodeIds = useMemo(() => {
    return Object.entries(nodeStatuses)
      .filter(([_, status]) => status === 'complete')
      .map(([nodeId]) => nodeId);
  }, [nodeStatuses]);

  const isCurrentRunRunning =
    runState?.run_status === 'running' ||
    runState?.run_status === 'pending' ||
    (!runState && (activeRun?.status === 'running' || activeRun?.status === 'pending'));

  return (
    <div className="flex h-screen w-full bg-[#080b14] text-white overflow-hidden relative">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
        runs={_runs}
        activeRunId={activeRunId}
        onRunSelect={(run) => {
          setActiveRunId(run.id);
          setActiveFilename(run.filename);
          if (searchParams.has('runId')) {
            const next = new URLSearchParams(searchParams);
            next.set('runId', run.id);
            setSearchParams(next, { replace: true });
          }
        }}
        onRunDelete={async (runId) => {
          if (!confirm('Delete this review? This cannot be undone.')) return;
          try {
            await deleteRun(runId);
            setRuns((prev) => prev.filter((r) => r.id !== runId));
            if (activeRunId === runId) {
              setActiveRunId(null);
              setActiveFilename(null);
            }
          } catch (err) {
            alert(`Failed to delete: ${err instanceof Error ? err.message : 'Unknown error'}`);
          }
        }}
        onDeleteAllRuns={async () => {
          if (!confirm(`Delete all ${_runs.length} reviews? This cannot be undone.`)) return;
          try {
            await deleteAllRuns();
            setRuns([]);
            setActiveRunId(null);
            setActiveFilename(null);
            if (searchParams.has('runId')) {
              const next = new URLSearchParams(searchParams);
              next.delete('runId');
              setSearchParams(next, { replace: true });
            }
          } catch (err) {
            alert(`Failed to delete all reviews: ${err instanceof Error ? err.message : 'Unknown error'}`);
          }
        }}
        selectedPileId={selectedPileId}
        onPileSelect={handlePileSelect}
        onDocumentsUploaded={handleDocumentsUploaded}
        onDemoSeeded={handleDemoSeeded}
        pendingApprovalsCount={pendingApprovalsCount}
        isMobile={isMobile}
        mobileOpen={mobileDrawerOpen}
        onCloseMobile={() => setMobileDrawerOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden bg-[#0a0d18]">
        {/* TopBar with 3 Summary Counters & Exactly 3 Tabs */}
        <TopBar
          activeTab={activeTab}
          onTabChange={setActiveTab}
          runStatus={runState?.run_status ?? ''}
          connectionLost={connectionLost}
          activeRun={activeRun}
          selectedPileName={selectedPileName}
          summaryCounters={summaryCounters}
          pendingCount={pendingApprovalsCount}
          onStartAnalysis={handleStartAnalysis}
          isUploading={isUploading}
          canResume={canResume}
          isResuming={isResuming}
          onResume={handleResume}
          onAskAboutReport={() => setChatDrawerOpen(true)}
          onToggleMobileMenu={() => setMobileDrawerOpen((prev) => !prev)}
        />

        {/* ─── TAB 1: Report ─── */}
        {activeTab === 'report' && (
          <div className="flex-1 overflow-y-auto subtle-scrollbar flex flex-col relative bg-[#080b14]">
            {isCurrentRunRunning ? (
              <div className="flex-1 flex items-center justify-center p-6 md:p-12">
                <ReviewProgressBar
                  currentNode={currentNodeId}
                  completedNodes={completedNodeIds}
                  status="running"
                  durationMs={runTechnicalData.duration_ms}
                  onViewDetails={() => setActiveTab('details')}
                />
              </div>
            ) : activeRunId ? (
              <ComplianceReportPage
                runIdProp={activeRunId}
                runStatusProp={runState?.run_status}
                embedded={true}
                onAskAI={(q) => {
                  setChatDrawerQuestion(q ?? '');
                  setChatDrawerOpen(true);
                }}
              />
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center max-w-lg mx-auto space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 flex items-center justify-center text-indigo-400">
                  <FileClock className="w-7 h-7" />
                </div>
                <h3 className="text-lg font-bold text-white">No review selected</h3>
                <p className="text-xs text-white/50 leading-relaxed">
                  Select a past compliance review from the left sidebar, or click{' '}
                  <span className="text-white font-medium">Analyze documents</span> to run regulatory rules against a loan portfolio.
                </p>
                <Button
                  onClick={handleStartAnalysis}
                  className="bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold px-4"
                >
                  <Upload className="w-3.5 h-3.5 mr-1.5" />
                  Analyze documents
                </Button>
              </div>
            )}
          </div>
        )}

        {/* ─── TAB 2: Review Queue ─── */}
        {activeTab === 'review_queue' && (
          <div className="flex-1 overflow-y-auto p-4 md:p-6 bg-[#080b14] subtle-scrollbar">
            <PendingReviewPanel
              runId={activeRunId}
              open={true}
              embedded={true}
              onClose={() => { }}
              onPendingCountChange={setPendingApprovalsCount}
            />
          </div>
        )}

        {/* ─── TAB 3: Details (Technical Details, History, Cost & Pipeline DAG) ─── */}
        {activeTab === 'details' && (
          <div className="flex-1 flex flex-col min-w-0 overflow-hidden relative">
            {/* Technical Details Sub-Bar */}
            <div className="px-4 py-2.5 border-b border-white/[0.08] bg-[#0c101d]/90 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="flex flex-wrap items-center gap-3 sm:gap-4 text-xs text-zinc-300">
                <div className="flex items-center gap-1.5">
                  <span className="text-zinc-400">Run ID:</span>
                  <code className="text-white font-mono text-[11px] bg-white/[0.06] px-1.5 py-0.5 rounded border border-white/[0.1]">
                    {activeRunId ?? 'none'}
                  </code>
                </div>

                {runTechnicalData.duration_ms != null && (
                  <div className="flex items-center gap-1 font-mono text-zinc-300">
                    <Clock className="w-3.5 h-3.5 text-indigo-400" />
                    <span>{(runTechnicalData.duration_ms / 1000).toFixed(1)}s</span>
                  </div>
                )}

                {runTechnicalData.tokens != null && runTechnicalData.tokens > 0 && (
                  <div className="flex items-center gap-1 font-mono text-zinc-300">
                    <Cpu className="w-3.5 h-3.5 text-sky-400" />
                    <span>{runTechnicalData.tokens.toLocaleString()} tokens</span>
                  </div>
                )}

                {totalCostLabel && (
                  <div className="flex items-center gap-1 font-mono text-zinc-300">
                    <Coins className="w-3.5 h-3.5 text-amber-400" />
                    <span>{totalCostLabel}</span>
                  </div>
                )}

                <div className="hidden md:flex items-center gap-1 text-[11px] text-zinc-400">
                  <Layers className="w-3.5 h-3.5 text-purple-400" />
                  <span>Playbook {runTechnicalData.playbook_version ?? 'MF-001..MF-004 (v1.0)'}</span>
                </div>
              </div>

              {/* View Overlay Toggle */}
              <div className="flex items-center rounded-md border border-white/[0.08] bg-white/[0.03] p-0.5 shrink-0">
                {(['graph', 'history', 'cost'] as const).map((m) => (
                  <button
                    key={m}
                    onClick={() => setDetailsOverlayMode(m)}
                    className={`px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider rounded whitespace-nowrap transition-colors ${detailsOverlayMode === m
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-zinc-400 hover:text-white'
                      }`}
                  >
                    {m === 'graph' ? 'DAG Flow' : m}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive ReactFlow DAG Graph */}
            <div className="flex-1 relative">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onNodeClick={handleNodeClick}
                fitView
                fitViewOptions={{ padding: 0.2 }}
                proOptions={{ hideAttribution: true }}
                className="!bg-transparent"
              >
                <Background
                  variant={BackgroundVariant.Dots}
                  gap={20}
                  size={1}
                  color="rgba(255,255,255,0.04)"
                />
                <Controls
                  className="!bg-[#141927] !border-white/[0.08] !rounded-lg !shadow-xl [&>button]:!bg-transparent [&>button]:!text-white/50 [&>button]:!border-white/[0.06] [&>button:hover]:!bg-white/[0.05] [&>button:hover]:!text-white/80"
                  position="bottom-right"
                />
              </ReactFlow>

              {/* Node Detail slide-over */}
              <NodeDetailPanel
                nodeId={selectedNodeId}
                nodeLabel={selectedNodeLabel}
                onClose={handleClosePanel}
                runId={activeRunId}
              />
            </div>
          </div>
        )}
      </div>

      {/* Scoped Run Chat Drawer */}
      <RunChatDrawer
        open={chatDrawerOpen}
        onClose={() => setChatDrawerOpen(false)}
        runId={activeRunId}
        pileId={effectivePileId}
        initialQuestion={chatDrawerQuestion}
        onClearInitialQuestion={() => setChatDrawerQuestion('')}
      />
    </div>
  );
}

export default PipelineCanvas;

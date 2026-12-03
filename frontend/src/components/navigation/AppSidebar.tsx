import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Folder,
  LayoutDashboard,
  BarChart3,
  FileClock,
  MessagesSquare,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { fetchPiles } from '@/services/pipelineApi';

export interface AppSidebarProps {
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  portfolios?: Array<{ id: string; name: string; document_count: number }>;
  onNewPortfolio?: () => void;
}

export function AppSidebar({
  sidebarCollapsed,
  onToggleCollapse,
  portfolios: propPortfolios,
  onNewPortfolio,
}: AppSidebarProps) {
  const location = useLocation();
  const [internalPortfolios, setInternalPortfolios] = useState<Array<{ id: string; name: string; document_count: number }>>([]);

  useEffect(() => {
    if (!propPortfolios) {
      let isMounted = true;
      fetchPiles()
        .then((data) => {
          if (isMounted && Array.isArray(data)) {
            setInternalPortfolios(
              data.map((p: any) => ({
                id: p.id,
                name: p.name,
                document_count: p.document_count ?? 0,
              }))
            );
          }
        })
        .catch(() => { });
      return () => {
        isMounted = false;
      };
    }
  }, [propPortfolios]);

  const portfolios = propPortfolios ?? internalPortfolios;

  const isPortfoliosActive = location.pathname === '/' || location.pathname === '/portfolios';
  const isAnalyticsActive = location.pathname.includes('/demo') || location.pathname.includes('/app-1') || location.pathname.includes('/analytics');
  const isReviewActive = location.pathname.includes('/review');
  const isChatActive = location.pathname.includes('/chat');

  return (
    <aside
      className={`${sidebarCollapsed ? 'w-16' : 'w-64'
        } border-r border-border bg-card flex flex-col shrink-0 transition-all duration-200 z-30 select-none`}
    >
      {/* Org header */}
      <div className="flex h-14 items-center justify-between border-b border-border px-3">
        {!sidebarCollapsed ? (
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary font-bold text-xs text-primary-foreground">
              A
            </div>
            <div className="flex flex-col min-w-0">
              <span className="text-xs font-bold text-foreground tracking-tight truncate">Anchora</span>
              <span className="text-[10px] text-muted-foreground truncate">Acme Financial</span>
            </div>
          </div>
        ) : (
          <div className="mx-auto flex h-7 w-7 items-center justify-center rounded-lg bg-primary font-bold text-xs text-primary-foreground">
            A
          </div>
        )}
        <button
          onClick={onToggleCollapse}
          className="p-1 rounded text-muted-foreground hover:text-foreground transition"
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="p-2 space-y-1 border-b border-border">
        <Link
          to="/"
          className={`flex h-9 items-center rounded-lg px-2.5 text-xs font-semibold transition ${isPortfoliosActive
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
          title="Portfolios"
        >
          <LayoutDashboard className="h-4 w-4 shrink-0 text-primary" />
          {!sidebarCollapsed && <span className="ml-2.5">Portfolios</span>}
        </Link>
        <Link
          to="/demo"
          className={`flex h-9 items-center rounded-lg px-2.5 text-xs font-semibold transition ${isAnalyticsActive
              ? 'bg-primary/10 text-primary'
              : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
            } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
          title="Analytics & Stats"
        >
          <BarChart3 className="h-4 w-4 shrink-0 text-indigo-400" />
          {!sidebarCollapsed && <span className="ml-2.5">Analytics & Stats</span>}
        </Link>
        <Link
          to="/review"
          className={`flex h-9 items-center rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground transition ${isReviewActive ? 'bg-primary/10 text-primary font-semibold' : ''
            } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
          title="Review queue"
        >
          <FileClock className="h-4 w-4 shrink-0 text-sky-400" />
          {!sidebarCollapsed && <span className="ml-2.5">Review queue</span>}
        </Link>
        <Link
          to="/chat"
          className={`flex h-9 items-center rounded-lg px-2.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground transition ${isChatActive ? 'bg-primary/10 text-primary font-semibold' : ''
            } ${sidebarCollapsed ? 'justify-center px-0' : ''}`}
          title="Ask AI"
        >
          <MessagesSquare className="h-4 w-4 shrink-0 text-purple-400" />
          {!sidebarCollapsed && <span className="ml-2.5">Ask AI</span>}
        </Link>
      </nav>

      {/* Quick Portfolios List */}
      {!sidebarCollapsed && (
        <div className="flex-1 overflow-y-auto p-3 space-y-2 subtle-scrollbar">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-muted-foreground px-1">
            <span>Portfolios ({portfolios.length})</span>
            {onNewPortfolio && (
              <button
                onClick={onNewPortfolio}
                className="text-primary hover:underline transition"
              >
                + New
              </button>
            )}
          </div>
          <div className="space-y-1">
            {portfolios.map((p) => (
              <Link
                key={p.id}
                to={`/pipeline?pileId=${p.id}`}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:bg-accent hover:text-accent-foreground transition truncate"
                title={p.name}
              >
                <div className="flex items-center gap-2 truncate">
                  <Folder className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <span className="truncate">{p.name}</span>
                </div>
                <span className="text-[10px] text-muted-foreground ml-2 shrink-0">{p.document_count}</span>
              </Link>
            ))}
          </div>
        </div>
      )}

      <div className="flex-1" />

      {/* Footer User Alex Morgan */}
      <div className="p-3 border-t border-border">
        <div className="flex items-center gap-2.5">
          <Avatar className="h-7 w-7 rounded-full shrink-0">
            <AvatarImage src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80" />
            <AvatarFallback className="bg-primary text-[10px] text-primary-foreground">AM</AvatarFallback>
          </Avatar>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold text-foreground block truncate">Alex Morgan</span>
              <span className="text-[10px] text-muted-foreground block truncate">Compliance Officer</span>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}

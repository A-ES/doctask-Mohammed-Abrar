import React from 'react';
import { ChevronsUpDown, FolderKanban, PlayCircle, ShieldCheck } from 'lucide-react';
import { PileListItem, RunListItem } from '@/services/pipelineApi';
import { formatRunTitle } from '@/utils/runTitle';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ChatHeaderProps {
  piles: PileListItem[];
  selectedPile: PileListItem | null;
  onSelectPile: (pile: PileListItem) => void;
  runs: RunListItem[];
  selectedRunId: string | null;
  onSelectRunId: (runId: string | null) => void;
  isSidebarOpen?: boolean;
  onToggleSidebar?: () => void;
}

export const ChatHeader: React.FC<ChatHeaderProps> = ({
  piles,
  selectedPile,
  onSelectPile,
  runs,
  selectedRunId,
  onSelectRunId,
}) => {
  const selectedRun = runs.find((r) => r.id === selectedRunId);

  return (
    <header className="h-14 border-b border-white/[0.08] bg-[#0c0f1a]/80 backdrop-blur-md px-4 flex items-center justify-between shrink-0 z-20">
      {/* Left: Scoping Dropdowns */}
      <div className="flex items-center gap-2.5 flex-wrap">
        {/* Portfolio Selector Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#141928] hover:bg-white/[0.06] text-white transition text-xs font-medium focus-ring max-w-[240px]"
              title="Select document portfolio"
            >
              <FolderKanban className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
              <span className="truncate">{selectedPile?.name ?? 'Select Portfolio'}</span>
              <ChevronsUpDown className="h-3 w-3 text-white/40 shrink-0 ml-auto" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-64 bg-[#131828] border-white/[0.1] text-white">
            <DropdownMenuLabel className="text-[10px] uppercase font-semibold text-white/40 tracking-wider">
              Portfolios
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/[0.08]" />
            {piles.length === 0 ? (
              <div className="px-3 py-2 text-xs text-white/40">No portfolios found</div>
            ) : (
              piles.map((p) => (
                <DropdownMenuItem
                  key={p.id}
                  onClick={() => onSelectPile(p)}
                  className={`flex items-center gap-2 text-xs cursor-pointer ${
                    p.id === selectedPile?.id
                      ? 'bg-indigo-600/25 text-indigo-300 font-semibold'
                      : 'text-white/80 hover:text-white'
                  }`}
                >
                  <FolderKanban className="h-3.5 w-3.5 text-indigo-400 shrink-0" />
                  <span className="truncate">{p.name}</span>
                </DropdownMenuItem>
              ))
            )}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Review Scope Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/[0.1] bg-[#141928] hover:bg-white/[0.06] text-white transition text-xs font-medium focus-ring max-w-[260px]"
              title="Scope to specific review"
            >
              <PlayCircle className="h-3.5 w-3.5 text-sky-400 shrink-0" />
              <span className="truncate">
                {selectedRun ? formatRunTitle(selectedRun, selectedPile?.name) : 'All reviews in portfolio'}
              </span>
              <ChevronsUpDown className="h-3 w-3 text-white/40 shrink-0 ml-auto" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-80 bg-[#131828] border-white/[0.1] text-white">
            <DropdownMenuLabel className="text-[10px] uppercase font-semibold text-white/40 tracking-wider">
              Review Scope
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-white/[0.08]" />
            <DropdownMenuItem
              onClick={() => onSelectRunId(null)}
              className={`flex items-center gap-2 text-xs cursor-pointer ${
                !selectedRunId ? 'bg-indigo-600/25 text-indigo-300 font-semibold' : 'text-white/80'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />
              <span>All reviews in portfolio</span>
            </DropdownMenuItem>

            {runs.map((r) => {
              const isSelected = r.id === selectedRunId;
              return (
                <DropdownMenuItem
                  key={r.id}
                  onClick={() => onSelectRunId(r.id)}
                  className={`flex items-center justify-between text-xs cursor-pointer ${
                    isSelected ? 'bg-indigo-600/25 text-indigo-300 font-semibold' : 'text-white/80'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span
                      className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                        r.status === 'completed'
                          ? 'bg-emerald-400'
                          : r.status === 'failed'
                            ? 'bg-rose-400'
                            : 'bg-amber-400'
                      }`}
                    />
                    <span className="truncate">{formatRunTitle(r, selectedPile?.name)}</span>
                  </div>
                  <span className="text-[10px] text-white/40 capitalize shrink-0 ml-2">{r.status}</span>
                </DropdownMenuItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Right: AI Assistant Status */}
      <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-xs text-emerald-400 font-medium shrink-0">
        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
        <span>AI assistant: ready</span>
      </div>
    </header>
  );
};

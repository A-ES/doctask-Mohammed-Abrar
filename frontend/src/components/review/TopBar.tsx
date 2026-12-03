import type { RunSummary } from "@/types/review";
import { RunSelector } from "./RunSelector";
import { StatusBadge } from "./StatusBadge";
import { ResumeButton } from "./ResumeButton";

interface TopBarProps {
  runs: RunSummary[];
  selectedRunId: string | null;
  runStatus: "running" | "completed" | "failed" | "paused";
  onSelectRun: (runId: string) => void;
  /** Whether the run can be resumed (paused or failed) */
  canResume?: boolean;
  /** Whether a resume request is in-flight */
  isResuming?: boolean;
  /** Callback to trigger run resume */
  onResume?: () => void;
}

export function TopBar({
  runs,
  selectedRunId,
  runStatus,
  onSelectRun,
  canResume = false,
  isResuming = false,
  onResume,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-40 flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-4 border-b border-white/[0.06] bg-[#0c101d]/90 px-4 md:px-6 py-2.5 backdrop-blur-xl">
      {/* Left: selector + status */}
      <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 sm:gap-3 min-w-0">
        <RunSelector
          runs={runs}
          selectedRunId={selectedRunId}
          onSelectRun={onSelectRun}
        />
        <div className="shrink-0">
          <StatusBadge status={runStatus} />
        </div>
        {onResume && (
          <ResumeButton
            canResume={canResume}
            isResuming={isResuming}
            onResume={onResume}
          />
        )}
      </div>

      {/* Right: pipeline summary counts */}
      <div className="hidden items-center gap-2.5 text-xs text-white/50 sm:flex shrink-0">
        <span className="uppercase tracking-wider text-[11px] font-medium">Pipeline</span>
        <span className="h-3 w-px bg-white/10" aria-hidden="true" />
        <span className="text-white/80 font-medium capitalize">{runStatus}</span>
      </div>
    </header>
  );
}

export default TopBar;

import React from 'react';
import { Check, Loader2, ArrowRight } from 'lucide-react';

export interface ReviewProgressBarProps {
  currentNode: string | null;
  completedNodes: string[];
  status: string;
  durationMs?: number | null;
  onViewDetails?: () => void;
}

interface StepDef {
  id: string;
  label: string;
  description: string;
  nodes: string[];
}

const FIVE_STEPS: StepDef[] = [
  {
    id: 'read',
    label: 'Read',
    description: 'Ingesting & extracting document text',
    nodes: ['ingest', 'extract_text', 'classify_document'],
  },
  {
    id: 'extract',
    label: 'Extract',
    description: 'Chunking & extracting financial terms',
    nodes: ['chunk', 'embed', 'extract_claims'],
  },
  {
    id: 'verify',
    label: 'Verify',
    description: 'Verifying citations & grounding evidence',
    nodes: ['score_confidence'],
  },
  {
    id: 'check_rules',
    label: 'Check rules',
    description: 'Evaluating rules MF-001 through MF-004',
    nodes: ['match_rules', 'match_rules_against_sources', 'merge_findings'],
  },
  {
    id: 'ready',
    label: 'Ready',
    description: 'Compliance report ready for review',
    nodes: ['route_to_queue', 'human_review', 'finalize'],
  },
];

export const ReviewProgressBar: React.FC<ReviewProgressBarProps> = ({
  currentNode,
  completedNodes = [],
  status,
  durationMs,
  onViewDetails,
}) => {
  const isCompleted = status === 'completed';

  // Determine status of each of the 5 steps
  const getStepStatus = (step: StepDef, index: number): 'done' | 'active' | 'pending' => {
    if (isCompleted) return 'done';

    // If all nodes in step are completed
    const allDone = step.nodes.every((n) => completedNodes.includes(n));
    if (allDone) return 'done';

    // If current running node belongs to this step
    if (currentNode && step.nodes.includes(currentNode)) {
      return 'active';
    }

    // If any previous step is active or not done, this is pending
    for (let i = 0; i < index; i++) {
      const prevStep = FIVE_STEPS[i];
      const prevAllDone = prevStep.nodes.every((n) => completedNodes.includes(n));
      if (!prevAllDone) return 'pending';
    }

    // If some nodes in this step are done
    const someDone = step.nodes.some((n) => completedNodes.includes(n));
    if (someDone) return 'active';

    return 'pending';
  };

  const activeStep = FIVE_STEPS.find((s, idx) => getStepStatus(s, idx) === 'active') || FIVE_STEPS[0];

  return (
    <div className="w-full max-w-4xl mx-auto p-6 md:p-8 bg-[#0c101d]/90 border border-white/[0.08] rounded-2xl shadow-2xl backdrop-blur-md">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-white/[0.06]">
        <div>
          <span className="text-xs uppercase tracking-wider text-indigo-400 font-semibold block mb-1">
            Analysis In Progress
          </span>
          <h2 className="text-lg md:text-xl font-bold text-white tracking-tight">
            Reviewing loan agreement compliance
          </h2>
          <p className="text-xs text-white/50 mt-1">
            {activeStep.description}...
          </p>
        </div>

        {onViewDetails && (
          <button
            onClick={onViewDetails}
            className="inline-flex items-center gap-1.5 text-xs text-indigo-300 hover:text-indigo-200 transition bg-indigo-500/10 hover:bg-indigo-500/20 border border-indigo-500/30 px-3 py-1.5 rounded-lg shrink-0 self-start sm:self-center"
          >
            <span>View technical graph</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* 5-Step Visual Progress Bar */}
      <div className="py-8">
        <div className="flex items-center justify-between relative">
          {/* Connecting Background Line */}
          <div className="absolute left-6 right-6 top-5 h-0.5 bg-white/[0.08] -z-0" />

          {FIVE_STEPS.map((step, idx) => {
            const stepStatus = getStepStatus(step, idx);
            const isDone = stepStatus === 'done';
            const isActive = stepStatus === 'active';

            return (
              <div key={step.id} className="flex flex-col items-center relative z-10 flex-1">
                {/* Step Circle */}
                <div
                  className={`w-10 h-10 rounded-full flex items-center justify-center transition-all duration-300 shadow-md ${
                    isDone
                      ? 'bg-emerald-500 text-white shadow-emerald-500/30'
                      : isActive
                        ? 'bg-indigo-600 text-white ring-4 ring-indigo-500/30 shadow-indigo-500/40 animate-pulse'
                        : 'bg-[#151928] border border-white/[0.15] text-white/40'
                  }`}
                >
                  {isDone ? (
                    <Check className="w-5 h-5 stroke-[2.5]" />
                  ) : isActive ? (
                    <Loader2 className="w-5 h-5 animate-spin" />
                  ) : (
                    <span className="text-xs font-semibold">{idx + 1}</span>
                  )}
                </div>

                {/* Step Label */}
                <span
                  className={`mt-2.5 text-xs font-semibold tracking-wide transition-colors ${
                    isDone
                      ? 'text-emerald-400'
                      : isActive
                        ? 'text-indigo-300 font-bold'
                        : 'text-white/40'
                  }`}
                >
                  {step.label}
                </span>

                {/* Optional mini status subtitle on active */}
                {isActive && (
                  <span className="text-[10px] text-white/40 mt-0.5 hidden md:block text-center max-w-[120px] truncate">
                    {currentNode || 'Running...'}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Footer Info */}
      <div className="flex items-center justify-between pt-4 border-t border-white/[0.06] text-[11px] text-white/40">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-400 animate-ping" />
          <span>Evaluating MF-001 (APR cap), MF-002, MF-003, MF-004</span>
        </div>
        {durationMs != null && (
          <span className="font-mono text-white/50">
            {(durationMs / 1000).toFixed(1)}s elapsed
          </span>
        )}
      </div>
    </div>
  );
};


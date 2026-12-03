import React from 'react';
import {
  FileCheck,
  HelpCircle,
  MessagesSquare,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { ActionButton } from '@/components/ui/v0-ai-chat';

interface ChatEmptyStateProps {
  pileName?: string;
  runId?: string | null;
  onSelectQuestion: (question: string) => void;
}

export const ChatEmptyState: React.FC<ChatEmptyStateProps> = ({
  pileName = 'selected pile',
  runId,
  onSelectQuestion,
}) => {
  return (
    <div className="flex-1 flex flex-col items-center justify-center p-6 text-center max-w-4xl mx-auto my-auto w-full space-y-6">
      {/* Badge */}
      <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-neutral-900 border border-neutral-800 text-neutral-400 text-xs font-medium shadow-sm">
        <MessagesSquare className="w-3.5 h-3.5 text-indigo-400" />
        <span>Ask AI · Document Intelligence Chat</span>
      </div>

      {/* Hero Title */}
      <div className="space-y-2">
        <h1 className="text-3xl md:text-4xl font-bold text-white tracking-tight">
          What can I help you verify?
        </h1>
        <p className="text-xs md:text-sm text-neutral-400 max-w-lg mx-auto leading-relaxed">
          Ask questions strictly scoped to documents in{' '}
          <span className="text-white font-medium">{pileName}</span>
          {runId ? ' (scoped to this review)' : ''}. Every claim is verified with source citations.
        </p>
      </div>

      {/* V0 Action Buttons */}
      <div className="flex items-center justify-center gap-2.5 flex-wrap pt-2 max-w-2xl">
        <ActionButton
          icon={<ShieldAlert className="w-4 h-4 text-rose-400" />}
          label="Summarize compliance findings"
          onClick={() =>
            onSelectQuestion(
              'Summarize the main compliance findings and highlight any non-compliant rules.'
            )
          }
        />
        <ActionButton
          icon={<HelpCircle className="w-4 h-4 text-amber-400" />}
          label="Check unverified claims"
          onClick={() =>
            onSelectQuestion(
              'Which claims have no supporting source or require human review?'
            )
          }
        />
        <ActionButton
          icon={<FileCheck className="w-4 h-4 text-emerald-400" />}
          label="Inspect terms and rates"
          onClick={() =>
            onSelectQuestion(
              'What are the interest rates, fees, and repayment schedules across documents in this portfolio?'
            )
          }
        />
        <ActionButton
          icon={<Sparkles className="w-4 h-4 text-indigo-400" />}
          label="Cross-document contradictions"
          onClick={() =>
            onSelectQuestion(
              'Are there any contradictions or conflicts between the loan agreement and repayment ledger?'
            )
          }
        />
      </div>
    </div>
  );
};

export default ChatEmptyState;

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PendingReviewPanel } from './PendingReviewPanel';

describe('PendingReviewPanel human-friendly display', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('renders plain-English labels without p.null, offsets, LLM, or raw claim IDs', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/approval/runs/run-1/queue') {
        return {
          ok: true,
          json: async () => ({
            total: 1,
            pending: 1,
            items: [
              {
                id: 'item-1',
                run_id: 'run-1',
                item_type: 'finding',
                status: 'pending',
                queued_at: '2026-12-03T01:42:15Z',
                payload: {
                  summary: 'late_penalty: 8.00% overdue charge',
                  details: {
                    claim_id: 'loan_agreement.late_penalty_07',
                    confidence: 0.92,
                    severity: 'low',
                    evaluation_method: 'llm',
                  },
                  source_citations: [
                    {
                      claim_id: 'loan_agreement.late_penalty_07',
                      claim_text: 'late_penalty: 8.00% overdue charge',
                      citation_status: 'grounded',
                      snippet: 'late payment charge calculated at 8%',
                      source_location: {
                        document_id: 'doc-1',
                        document_version_id: 'ver-1',
                        page_number: null,
                        clause_ref: null,
                        section_id: null,
                        start_offset: 2104,
                        end_offset: 2140,
                      },
                    },
                  ],
                },
              },
            ],
          }),
        };
      }
      if (url === '/approval/items/item-1/decide' && init?.method === 'POST') {
        return { ok: true, json: async () => ({ status: 'approved' }) };
      }
      return { ok: false, status: 404, json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(<PendingReviewPanel runId="run-1" open={true} onClose={vi.fn()} embedded={true} />);

    await waitFor(() => {
      expect(screen.getByText('Late Payment Penalty: 8.00% overdue charge')).toBeInTheDocument();
    });

    expect(screen.getByText('Flagged Issue')).toBeInTheDocument();
    expect(screen.getByText('AI Review')).toBeInTheDocument();
    expect(screen.getByText('Low Priority')).toBeInTheDocument();
    expect(screen.getByText('92% (High)')).toBeInTheDocument();
    expect(screen.getByText('Evidence from Document')).toBeInTheDocument();
    expect(screen.getByText(/late payment charge calculated at 8%/)).toBeInTheDocument();
    expect(screen.getByText('Matched in document text')).toBeInTheDocument();

    // Technical jargon must not appear
    expect(screen.queryByText(/p\.null/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/offsets/i)).not.toBeInTheDocument();
    expect(screen.queryByText('LLM')).not.toBeInTheDocument();
    expect(screen.queryByText('loan_agreement.late_penalty_07')).not.toBeInTheDocument();

    // Confirm Issue triggers decision API
    const confirmBtn = screen.getByRole('button', { name: /confirm issue/i });
    await user.click(confirmBtn);

    await waitFor(() => {
      expect(screen.getByText('All caught up')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /show decided items \(1\)/i }));

    await waitFor(() => {
      expect(screen.getByText(/✓ Confirmed/)).toBeInTheDocument();
    });
  });
});

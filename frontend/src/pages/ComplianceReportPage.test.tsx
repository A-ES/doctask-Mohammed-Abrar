import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from '@/App';

vi.mock('@xyflow/react', () => ({
  ReactFlow: ({ children }: { children?: React.ReactNode }) => (
    <div data-testid="react-flow-mock">{children}</div>
  ),
  Background: () => null,
  Controls: () => null,
  BackgroundVariant: { Dots: 'dots' },
  Position: { Top: 'top', Bottom: 'bottom' },
  Handle: () => null,
  applyNodeChanges: (_changes: unknown, nodes: unknown[]) => nodes,
}));

describe('Portfolio Compliance Report routing & Try a sample flow', () => {
  const originalFetch = globalThis.fetch;
  const originalEventSource = globalThis.EventSource;

  beforeEach(() => {
    vi.restoreAllMocks();
    class MockEventSource {
      addEventListener() {}
      removeEventListener() {}
      close() {}
      onerror: ((ev: Event) => void) | null = null;
    }
    globalThis.EventSource = MockEventSource as unknown as typeof EventSource;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    globalThis.EventSource = originalEventSource;
  });

  it('loads and renders the portfolio report at /reviews/portfolio?pileId=...', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        portfolio_name: 'Sample Loan Portfolio',
        total_documents: 5,
        compliant_count: 1,
        non_compliant_count: 3,
        needs_review_count: 1,
        average_risk_score: 48,
        documents: [
          {
            run_id: 'run-doc-1',
            filename: 'doc1_compliant_loan.txt',
            document_type: 'loan_agreement',
            overall_verdict: 'COMPLIANT',
            risk_score: 5,
            risk_label: 'LOW',
            issues: [],
            needs_review_count: 0,
            status: 'completed',
            generated_at: '2026-01-01T00:00:00Z',
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/reviews/portfolio?pileId=pile-123']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('PORTFOLIO COMPLIANCE REPORT')).toBeInTheDocument();
    });

    expect(screen.getByText(/Sample Loan Portfolio/)).toBeInTheDocument();
    expect(screen.getByText('doc1_compliant_loan.txt')).toBeInTheDocument();
    expect(screen.queryByText('Report Not Ready')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/runs/portfolio?pileId=pile-123');
  });

  it('loads and renders the portfolio report at /review/portfolio', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        portfolio_name: 'Microfinance Portfolio',
        total_documents: 0,
        compliant_count: 0,
        non_compliant_count: 0,
        needs_review_count: 0,
        average_risk_score: 0,
        documents: [],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/review/portfolio']}>
        <App />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('PORTFOLIO COMPLIANCE REPORT')).toBeInTheDocument();
    });

    expect(fetchMock).toHaveBeenCalledWith('/api/v1/runs/portfolio');
  });

  it('navigates from Try a sample to the unified live portfolio page showing all documents processing together', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/piles') {
        return { ok: true, json: async () => [] };
      }
      if (url === '/runs') {
        return { ok: true, json: async () => [] };
      }
      if (url === '/demo/seed' && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            status: 'seeded',
            pile_id: 'sample-pile-42',
            run_id: 'sample-run-1',
            run_ids: ['sample-run-1', 'sample-run-2'],
            pipeline_started: true,
            document_count: 2,
          }),
        };
      }
      if (url === '/api/v1/runs/portfolio?pileId=sample-pile-42') {
        return {
          ok: true,
          json: async () => ({
            portfolio_name: 'Sample Loan Portfolio',
            pile_id: 'sample-pile-42',
            total_documents: 2,
            completed_documents: 1,
            active_count: 1,
            is_processing: false,
            compliant_count: 1,
            non_compliant_count: 0,
            needs_review_count: 0,
            average_risk_score: 5,
            total_duration_ms: 1400,
            total_cost_usd: 0.0014,
            documents: [
              {
                run_id: 'sample-run-1',
                filename: 'doc1_compliant_loan.txt',
                document_type: 'loan_agreement',
                overall_verdict: 'COMPLIANT',
                risk_score: 5,
                risk_label: 'LOW',
                issues: [],
                needs_review_count: 0,
                status: 'completed',
                current_stage: 'finalize',
                completed_stages: 13,
                total_stages: 13,
                duration_ms: 1400,
                cost_usd: 0.0014,
                generated_at: '2026-01-01T00:00:00Z',
              },
              {
                run_id: 'sample-run-2',
                filename: 'doc2_high_apr_loan.txt',
                document_type: 'loan_agreement',
                overall_verdict: 'PROCESSING',
                risk_score: 0,
                risk_label: 'PENDING',
                issues: [],
                needs_review_count: 0,
                status: 'running',
                current_stage: 'match_rules',
                completed_stages: 6,
                total_stages: 13,
                duration_ms: 500,
                cost_usd: 0.0006,
                generated_at: '2026-01-01T00:00:00Z',
              },
            ],
          }),
        };
      }
      if (url.startsWith('/api/v1/runs/portfolio')) {
        return {
          ok: true,
          json: async () => ({
            portfolio_name: 'Microfinance Portfolio',
            total_documents: 0,
            compliant_count: 0,
            non_compliant_count: 0,
            needs_review_count: 0,
            average_risk_score: 0,
            documents: [],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    const trySampleBtn = await screen.findByRole('button', { name: /try a sample$/i });
    await user.click(trySampleBtn);

    await waitFor(() => {
      expect(screen.getByText('PORTFOLIO COMPLIANCE REPORT')).toBeInTheDocument();
    });

    expect(screen.getByText('doc1_compliant_loan.txt')).toBeInTheDocument();
    expect(screen.getByText('doc2_high_apr_loan.txt')).toBeInTheDocument();
    expect(screen.getByText(/match_rules \(6\/13\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/\$0\.0014 · 1\.4s/).length).toBeGreaterThan(0);
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/runs/portfolio?pileId=sample-pile-42');
  });

  it('opens the portfolio documents overview when clicking Open documents on a portfolio card', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/piles') {
        return {
          ok: true,
          json: async () => [
            {
              id: 'pile-abc',
              name: 'Sample Loan Portfolio',
              status: 'active',
              created_at: '2026-01-01T00:00:00Z',
              document_count: 5,
            },
          ],
        };
      }
      if (url === '/runs') {
        return {
          ok: true,
          json: async () => [
            {
              id: 'run-doc-4',
              status: 'paused',
              started_at: '2026-01-01T00:00:00Z',
              document_id: 'doc-4',
              filename: 'doc4_excess_late_penalty_loan.txt',
              pile_id: 'pile-abc',
              pile_name: 'Sample Loan Portfolio',
            },
          ],
        };
      }
      if (url === '/api/v1/runs/portfolio?pileId=pile-abc') {
        return {
          ok: true,
          json: async () => ({
            portfolio_name: 'Sample Loan Portfolio',
            pile_id: 'pile-abc',
            total_documents: 2,
            completed_documents: 2,
            active_count: 0,
            is_processing: false,
            compliant_count: 1,
            non_compliant_count: 1,
            needs_review_count: 0,
            average_risk_score: 40,
            documents: [
              {
                run_id: 'run-doc-1',
                filename: 'doc1_compliant_loan.txt',
                document_type: 'loan_agreement',
                overall_verdict: 'COMPLIANT',
                risk_score: 5,
                risk_label: 'LOW',
                issues: [],
                needs_review_count: 0,
                status: 'completed',
                generated_at: '2026-01-01T00:00:00Z',
              },
              {
                run_id: 'run-doc-4',
                filename: 'doc4_excess_late_penalty_loan.txt',
                document_type: 'loan_agreement',
                overall_verdict: 'NON-COMPLIANT',
                risk_score: 75,
                risk_label: 'HIGH',
                issues: ['Penalty exceeds 5% cap'],
                needs_review_count: 1,
                status: 'paused',
                generated_at: '2026-01-01T00:00:00Z',
              },
            ],
          }),
        };
      }
      if (url === '/api/v1/runs/portfolio') {
        return {
          ok: true,
          json: async () => ({
            portfolio_name: 'Microfinance Portfolio',
            total_documents: 0,
            compliant_count: 0,
            non_compliant_count: 0,
            needs_review_count: 0,
            average_risk_score: 0,
            documents: [],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    const openDocsLink = await screen.findByRole('link', { name: /open documents/i });
    await user.click(openDocsLink);

    await waitFor(() => {
      expect(screen.getByText('PORTFOLIO COMPLIANCE REPORT')).toBeInTheDocument();
    });
    expect(screen.getByText('doc1_compliant_loan.txt')).toBeInTheDocument();
    expect(screen.getByText('doc4_excess_late_penalty_loan.txt')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/runs/portfolio?pileId=pile-abc');
  });

  it('displays 4-decimal DeepSeek cost in PipelineCanvas Details view', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/piles') return { ok: true, json: async () => [] };
      if (url === '/runs') {
        return {
          ok: true,
          json: async () => [
            {
              id: 'sample-run-42',
              status: 'running',
              started_at: '2026-01-01T00:00:00Z',
              document_id: 'doc-1',
              filename: 'doc1_compliant_loan.txt',
              pile_id: 'sample-pile-42',
              pile_name: 'Sample Loan Portfolio',
            },
          ],
        };
      }
      if (url === '/runs/sample-run-42/state') {
        return {
          ok: true,
          json: async () => ({
            run_id: 'sample-run-42',
            current_node: 'classify_document',
            node_status: 'running',
            completed_nodes: ['ingest', 'extract_text'],
            skipped_nodes: [],
            retries: {},
            error_type: null,
            error_detail: null,
            run_status: 'running',
          }),
        };
      }
      if (url === '/runs/sample-run-42/cost') {
        return {
          ok: true,
          json: async () => ({
            run_id: 'sample-run-42',
            total_duration_ms: 1400,
            total_input_tokens: 900,
            total_output_tokens: 250,
            total_cost_usd: 0.0014,
            stages: [
              {
                stage: 'classify_document',
                step_order: 3,
                status: 'completed',
                duration_ms: 1400,
                input_tokens: 900,
                output_tokens: 250,
                cost_usd: 0.0014,
              },
            ],
          }),
        };
      }
      if (url === '/runs/sample-run-42/history') {
        return { ok: true, json: async () => ({ entries: [] }) };
      }
      if (url === '/approval/runs/sample-run-42/queue') {
        return { ok: true, json: async () => ({ pending: 0 }) };
      }
      return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/pipeline?runId=sample-run-42&pileId=sample-pile-42']}>
        <App />
      </MemoryRouter>
    );

    const detailsTab = await screen.findByRole('button', { name: /^details$/i });
    await user.click(detailsTab);

    await waitFor(() => {
      expect(screen.getAllByText(/\$0\.0014 · 1\.4s/).length).toBeGreaterThan(0);
    });
  });

  it('navigates from Try a sample on the dashboard to the rendered portfolio report when already seeded', async () => {
    const user = userEvent.setup();
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === '/piles') {
        return { ok: true, json: async () => [] };
      }
      if (url === '/runs') {
        return { ok: true, json: async () => [] };
      }
      if (url === '/demo/seed' && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({
            status: 'seeded',
            pile_id: 'sample-pile-42',
            run_id: 'sample-run-42',
            document_count: 5,
          }),
        };
      }
      if (url.startsWith('/api/v1/runs/portfolio')) {
        return {
          ok: true,
          json: async () => ({
            portfolio_name: 'Sample Loan Portfolio',
            total_documents: 5,
            compliant_count: 1,
            non_compliant_count: 3,
            needs_review_count: 1,
            average_risk_score: 52,
            documents: [
              {
                run_id: 'run-high-apr',
                filename: 'doc2_high_apr_loan.txt',
                document_type: 'loan_agreement',
                overall_verdict: 'NON-COMPLIANT',
                risk_score: 85,
                risk_label: 'HIGH',
                issues: ['APR 44.10% exceeds 36.00% cap'],
                needs_review_count: 0,
                status: 'completed',
                generated_at: '2026-01-01T00:00:00Z',
              },
            ],
          }),
        };
      }
      return { ok: false, status: 404, statusText: 'Not Found', json: async () => ({}) };
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    render(
      <MemoryRouter initialEntries={['/']}>
        <App />
      </MemoryRouter>
    );

    const trySampleBtn = await screen.findByRole('button', { name: /try a sample$/i });
    await user.click(trySampleBtn);

    await waitFor(() => {
      expect(screen.getByText('PORTFOLIO COMPLIANCE REPORT')).toBeInTheDocument();
    });

    expect(screen.getByText('doc2_high_apr_loan.txt')).toBeInTheDocument();
    expect(screen.queryByText('Report Not Ready')).not.toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith('/api/v1/runs/portfolio?pileId=sample-pile-42');
  });
});

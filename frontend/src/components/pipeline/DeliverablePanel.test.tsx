import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { DeliverablePanel } from './DeliverablePanel';
import * as pipelineApi from '@/services/pipelineApi';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

vi.mock('@/services/pipelineApi', () => ({
  fetchRunDeliverable: vi.fn(),
  fetchRunHistory: vi.fn(),
}));

const mockDeliverableData: pipelineApi.RunDeliverable = {
  run_id: 'run-789',
  deliverable_hash: 'hash123456789abc',
  section_count: 1,
  claim_count: 2,
  created_at: '2026-11-04T10:00:00Z',
  sections: {
    executive_summary: {
      key: 'executive_summary',
      content_hash: 'hash12345678',
      claims: [
        {
          claim_id: 'CLM-001',
          claim_type: 'financial',
          extracted_text: 'Loan maturity is 36 months.',
          confidence: 0.98,
          source_document_id: 'doc-aaa-111',
          citation_status: 'verified',
          citation: {
            clause_ref: 'Sec 2.1',
            page_number: 4,
            section_id: 'term_length',
            snippet: 'The maturity term shall be thirty-six (36) months.',
          },
        },
        {
          claim_id: 'CLM-002',
          claim_type: 'financial',
          extracted_text: 'Borrower credit rating is BBB+.',
          confidence: 0.85,
          source_document_id: 'doc-bbb-222',
          citation_status: 'unverifiable',
          citation: null,
        },
      ],
    },
  },
};

describe('DeliverablePanel — "Ask about this" entry points', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (pipelineApi.fetchRunDeliverable as any).mockResolvedValue(mockDeliverableData);
    (pipelineApi.fetchRunHistory as any).mockResolvedValue({ entries: [] });
  });

  it('renders "Ask about this" button on each deliverable claim', async () => {
    render(
      <MemoryRouter>
        <DeliverablePanel
          runId="run-789"
          pileId="pile-999"
          open={true}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('CLM-001')).toBeInTheDocument();
      expect(screen.getByText('CLM-002')).toBeInTheDocument();
    });

    const askButtons = screen.getAllByRole('button', { name: /ask about this/i });
    expect(askButtons.length).toBe(2);
  });

  it('navigates to /chat with claimId, runId, pileId, and formatted question for unverifiable claim', async () => {
    render(
      <MemoryRouter>
        <DeliverablePanel
          runId="run-789"
          pileId="pile-999"
          open={true}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('CLM-002')).toBeInTheDocument();
    });

    const askButtons = screen.getAllByRole('button', { name: /ask about this/i });
    // Click the second claim button (CLM-002, unverifiable)
    fireEvent.click(askButtons[1]);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    const navArg = mockNavigate.mock.calls[0][0];
    expect(navArg).toContain('/chat?');
    expect(navArg).toContain('pileId=pile-999');
    expect(navArg).toContain('runId=run-789');
    expect(navArg).toContain('claimId=CLM-002');
    expect(navArg).toContain('Explain+why+claim+CLM-002+is+unverifiable');
  });

  it('invokes onAskInDrawer when clicking "Drawer" button if provided', async () => {
    const onAskInDrawerMock = vi.fn();

    render(
      <MemoryRouter>
        <DeliverablePanel
          runId="run-789"
          pileId="pile-999"
          open={true}
          onClose={vi.fn()}
          onAskInDrawer={onAskInDrawerMock}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('CLM-001')).toBeInTheDocument();
    });

    const drawerButtons = screen.getAllByRole('button', { name: /drawer/i });
    expect(drawerButtons.length).toBe(2);
    fireEvent.click(drawerButtons[0]);

    expect(onAskInDrawerMock).toHaveBeenCalledTimes(1);
    expect(onAskInDrawerMock).toHaveBeenCalledWith(
      expect.stringContaining('Explain claim CLM-001')
    );
  });
});

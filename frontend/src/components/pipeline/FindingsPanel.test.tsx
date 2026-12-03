import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { FindingsPanel } from './FindingsPanel';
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
  fetchRunFindings: vi.fn(),
}));

const mockFindingsData: pipelineApi.RunFindings = {
  run_id: 'run-123',
  total: 2,
  pending: 1,
  resolved: 1,
  items: [
    {
      finding_key: 'finding-1',
      rule_id: 'R-12',
      status: 'pending',
      severity: 'high',
      description: 'APR exceeds the statutory threshold of 36%',
      claim_id: 'claim-101',
      playbook_id: 'pb-loans',
      source_node: 'rule_evaluator',
      evaluation_method: 'llm',
      first_generated_at: '2026-11-04T10:00:00Z',
      citations: [
        {
          section_id: 's1',
          clause_ref: 'Clause 4.2',
          snippet: 'Annual percentage rate shall not exceed 36%.',
        },
      ],
      events: [],
    },
    {
      finding_key: 'finding-2',
      rule_id: 'R-05',
      status: 'approved',
      severity: 'medium',
      description: 'Fee schedule missing signature block',
      claim_id: 'claim-102',
      playbook_id: 'pb-loans',
      source_node: 'rule_evaluator',
      evaluation_method: 'regex',
      first_generated_at: '2026-11-04T10:05:00Z',
      citations: [],
      events: [],
    },
  ],
};

describe('FindingsPanel — "Ask about this" entry points', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (pipelineApi.fetchRunFindings as any).mockResolvedValue(mockFindingsData);
  });

  it('renders "Ask about this" button on each finding card', async () => {
    render(
      <MemoryRouter>
        <FindingsPanel
          runId="run-123"
          pileId="pile-456"
          open={true}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('R-12')).toBeInTheDocument();
    });

    const askButtons = screen.getAllByRole('button', { name: /ask about this/i });
    expect(askButtons.length).toBe(2);
  });

  it('navigates to /chat with pre-filled question, runId, pileId, and findingId when clicked', async () => {
    render(
      <MemoryRouter>
        <FindingsPanel
          runId="run-123"
          pileId="pile-456"
          open={true}
          onClose={vi.fn()}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('R-12')).toBeInTheDocument();
    });

    const askButtons = screen.getAllByRole('button', { name: /ask about this/i });
    fireEvent.click(askButtons[0]);

    expect(mockNavigate).toHaveBeenCalledTimes(1);
    const navArg = mockNavigate.mock.calls[0][0];
    expect(navArg).toContain('/chat?');
    expect(navArg).toContain('pileId=pile-456');
    expect(navArg).toContain('runId=run-123');
    expect(navArg).toContain('findingId=R-12');
    expect(navArg).toContain('Explain+why+this+claim+failed+rule+R-12');
  });

  it('invokes onAskInDrawer when clicking "Drawer" button if provided', async () => {
    const onAskInDrawerMock = vi.fn();

    render(
      <MemoryRouter>
        <FindingsPanel
          runId="run-123"
          pileId="pile-456"
          open={true}
          onClose={vi.fn()}
          onAskInDrawer={onAskInDrawerMock}
        />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('R-12')).toBeInTheDocument();
    });

    const drawerButtons = screen.getAllByRole('button', { name: /drawer/i });
    expect(drawerButtons.length).toBeGreaterThan(0);
    fireEvent.click(drawerButtons[0]);

    expect(onAskInDrawerMock).toHaveBeenCalledTimes(1);
    expect(onAskInDrawerMock).toHaveBeenCalledWith(
      expect.stringContaining('Explain why this claim failed rule R-12')
    );
  });
});


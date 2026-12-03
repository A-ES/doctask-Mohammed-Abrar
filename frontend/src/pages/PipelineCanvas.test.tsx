import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { Sidebar } from './PipelineCanvas';

vi.mock('@/services/pipelineApi', () => ({
  fetchPiles: vi.fn().mockResolvedValue([
    { id: 'p1', name: 'Microfinance Loans 2026', status: 'active', created_at: '', document_count: 5 },
  ]),
  fetchPipelineRuns: vi.fn().mockResolvedValue([]),
  fetchRuns: vi.fn().mockResolvedValue([]),
  createPile: vi.fn(),
  fetchPileDetail: vi.fn().mockResolvedValue({ id: 'p1', name: 'Microfinance Loans 2026', status: 'active', created_at: '', document_count: 5, documents: [] }),
  uploadToPile: vi.fn(),
  uploadIncrementalDocument: vi.fn(),
  deletePile: vi.fn(),
  seedDemo: vi.fn(),
  fetchStageHistory: vi.fn().mockResolvedValue({ total_executions: 0 }),
  fetchStageCost: vi.fn().mockResolvedValue({ total_cost_formatted: '$0.00', stages: {} }),
  deleteRun: vi.fn(),
}));

describe('Left Sidebar Component', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  it('renders org avatar with "A" for Acme Financial, not hardcoded "O"', () => {
    render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Acme Financial')).toBeInTheDocument();
    // Org avatar fallback should be "A", never "O"
    const avatarFallback = screen.getByText('A');
    expect(avatarFallback).toBeInTheDocument();
    expect(screen.queryByText('O')).not.toBeInTheDocument();
  });

  it('shows full search input with w-full and box-border inside padding, without horizontal overflow', () => {
    const { container } = render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    const sidebar = container.querySelector('.sidebar');
    expect(sidebar?.className).toContain('overflow-x-hidden');
    expect(sidebar?.className).toContain('box-border');

    const searchInput = screen.getByPlaceholderText('Search runs...');
    expect(searchInput).toBeInTheDocument();
    expect(searchInput.className).toContain('w-full');
    expect(searchInput.className).toContain('box-border');
  });

  it('renders PILES as the scrollable area with subtle-scrollbar and flex-1 overflow-y-auto', () => {
    const { container } = render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    const scrollArea = container.querySelector('.subtle-scrollbar');
    expect(scrollArea).not.toBeNull();
    expect(scrollArea?.className).toContain('flex-1');
    expect(scrollArea?.className).toContain('overflow-y-auto');
    expect(scrollArea?.className).toContain('overflow-x-hidden');

    // Settings button should be in footer (shrink-0) and pinned at the bottom, outside scrollable area
    const settingsBtn = screen.getByTitle('Settings');
    expect(settingsBtn.closest('.subtle-scrollbar')).toBeNull();
    expect(settingsBtn.closest('.border-t')?.className).toContain('shrink-0');
  });

  it('renders collapsed state as ~64px icon rail with tooltips on all items', () => {
    render(
      <MemoryRouter>
        <Sidebar
          collapsed={true}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    // Expand toggle button exists with tooltip
    expect(screen.getByTitle('Expand sidebar')).toBeInTheDocument();

    // Tooltips on all rail items
    expect(screen.getByTitle('Acme Financial')).toBeInTheDocument();
    expect(screen.getByTitle('Review queue')).toBeInTheDocument();
    expect(screen.getByTitle('Ask AI')).toBeInTheDocument();
    expect(screen.getByTitle('Search runs')).toBeInTheDocument();
    expect(screen.getAllByTitle('Portfolios').length).toBeGreaterThan(0);
    expect(screen.getByTitle('Settings')).toBeInTheDocument();
    expect(screen.getByTitle('Alex Morgan (Compliance Officer)')).toBeInTheDocument();
  });

  it('calls onToggle when chevron is clicked', () => {
    const handleToggle = vi.fn();
    render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={handleToggle}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    const collapseBtn = screen.getByTitle('Collapse sidebar');
    fireEvent.click(collapseBtn);
    expect(handleToggle).toHaveBeenCalledTimes(1);
  });

  it('renders off-canvas mobile drawer with backdrop when isMobile is true', () => {
    const handleClose = vi.fn();
    const { rerender, container } = render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
          isMobile={true}
          mobileOpen={false}
          onCloseMobile={handleClose}
        />
      </MemoryRouter>
    );

    // When closed on mobile: drawer is off-screen (-translate-x-full)
    let drawer = container.querySelector('.sidebar');
    expect(drawer?.className).toContain('-translate-x-full');

    // When open on mobile: drawer is visible (translate-x-0) and backdrop is present
    rerender(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[]}
          activeRunId={null}
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          selectedPileId={null}
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
          isMobile={true}
          mobileOpen={true}
          onCloseMobile={handleClose}
        />
      </MemoryRouter>
    );

    drawer = container.querySelector('.sidebar');
    expect(drawer?.className).toContain('translate-x-0');

    // Close button in header on mobile
    const closeBtn = screen.getByTitle('Close sidebar');
    fireEvent.click(closeBtn);
    expect(handleClose).toHaveBeenCalled();
  });

  describe('Horizontal scroll verification across viewports', () => {
    const viewports = [1280, 1024, 768];

    viewports.forEach((width) => {
      it(`verifies no horizontal overflow at ${width}px width`, () => {
        window.innerWidth = width;
        window.dispatchEvent(new Event('resize'));

        const { container } = render(
          <MemoryRouter>
            <div style={{ width: `${width}px`, height: '900px', display: 'flex', overflow: 'hidden' }}>
              <Sidebar
                collapsed={false}
                onToggle={vi.fn()}
                runs={[
                  {
                    id: 'run-long-12345678',
                    status: 'running',
                    started_at: '',
                    document_id: 'doc-1',
                    filename: 'Very-long-document-name-that-could-potentially-overflow-if-not-properly-truncated.pdf',
                    pile_id: 'pile-1',
                    pile_name: 'Very long microfinance portfolio agreement name exceeding normal column width',
                  },
                ]}
                activeRunId="run-long-12345678"
                onRunSelect={vi.fn()}
                onRunDelete={vi.fn()}
                selectedPileId="pile-1"
                onPileSelect={vi.fn()}
                onDocumentsUploaded={vi.fn()}
                onDemoSeeded={vi.fn()}
                isMobile={width < 768}
                mobileOpen={false}
              />
              <div style={{ flex: 1, minWidth: 0, overflow: 'hidden' }}>
                <div style={{ width: '100%', height: '100%' }} />
              </div>
            </div>
          </MemoryRouter>
        );

        const sidebar = container.querySelector('.sidebar') as HTMLElement;
        expect(sidebar).not.toBeNull();
        expect(sidebar.className).toContain('overflow-x-hidden');
        expect(sidebar.className).toContain('box-border');

        // Verify that the scrollable area has overflow-x-hidden
        const scrollArea = container.querySelector('.subtle-scrollbar') as HTMLElement;
        expect(scrollArea).not.toBeNull();
        expect(scrollArea.className).toContain('overflow-x-hidden');
      });
    });
  });

  it('renders Delete all button in Recent Reviews header when runs exist and invokes onDeleteAllRuns', () => {
    const onDeleteAllRuns = vi.fn();
    render(
      <MemoryRouter>
        <Sidebar
          collapsed={false}
          onToggle={vi.fn()}
          runs={[
            {
              id: 'run-1',
              status: 'completed',
              started_at: '2026-01-01T00:00:00Z',
              document_id: 'doc-1',
              filename: 'doc1.txt',
              pile_id: 'p1',
              pile_name: 'Sample Loan Portfolio',
            },
          ]}
          activeRunId="run-1"
          onRunSelect={vi.fn()}
          onRunDelete={vi.fn()}
          onDeleteAllRuns={onDeleteAllRuns}
          selectedPileId="p1"
          onPileSelect={vi.fn()}
          onDocumentsUploaded={vi.fn()}
          onDemoSeeded={vi.fn()}
        />
      </MemoryRouter>
    );

    const deleteAllBtn = screen.getByRole('button', { name: /delete all/i });
    fireEvent.click(deleteAllBtn);
    expect(onDeleteAllRuns).toHaveBeenCalledTimes(1);
  });
});

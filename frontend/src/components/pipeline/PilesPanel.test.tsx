import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { PilesPanel } from './PilesPanel';
import * as pipelineApi from '@/services/pipelineApi';

vi.mock('@/services/pipelineApi', () => ({
  fetchPiles: vi.fn(),
  createPile: vi.fn(),
  fetchPileDetail: vi.fn().mockResolvedValue({
    id: 'pile-1',
    name: 'Demo Pile',
    status: 'active',
    created_at: '',
    document_count: 3,
    documents: [],
  }),
  uploadToPile: vi.fn(),
  uploadIncrementalDocument: vi.fn(),
  deletePile: vi.fn(),
  seedDemo: vi.fn(),
}));

describe('PilesPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders Try a sample (was Run demo) button as full-width and clickable', async () => {
    vi.mocked(pipelineApi.fetchPiles).mockResolvedValue([]);
    render(
      <PilesPanel
        selectedPileId={null}
        onPileSelect={vi.fn()}
        onDocumentsUploaded={vi.fn()}
      />
    );

    const runDemoBtn = screen.getByRole('button', { name: /try a sample/i });
    expect(runDemoBtn).toBeInTheDocument();
    expect(runDemoBtn.className).toContain('w-full');
    expect(runDemoBtn.className).toContain('box-border');
  });

  it('truncates long pile names and shows title tooltip attribute', async () => {
    const longName = 'Very Long Microfinance Portfolio Agreement With Predatory Loan Modifications And Sanctions 2026';
    vi.mocked(pipelineApi.fetchPiles).mockResolvedValue([
      {
        id: 'pile-long-1',
        name: longName,
        status: 'active',
        created_at: '2026-01-01',
        document_count: 5,
      },
    ]);

    render(
      <PilesPanel
        selectedPileId={null}
        onPileSelect={vi.fn()}
        onDocumentsUploaded={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(longName)).toBeInTheDocument();
    });

    const span = screen.getByText(longName);
    expect(span.className).toContain('truncate');
    expect(span).toHaveAttribute('title', longName);

    const pileItem = span.closest('.group');
    expect(pileItem).toHaveAttribute('title', longName);
  });

  it('renders pile list items with matching nav height, padding, border radius and folder icon', async () => {
    vi.mocked(pipelineApi.fetchPiles).mockResolvedValue([
      {
        id: 'pile-1',
        name: 'Demo Pile',
        status: 'active',
        created_at: '2026-01-01',
        document_count: 3,
      },
    ]);

    const { rerender } = render(
      <PilesPanel
        selectedPileId={null}
        onPileSelect={vi.fn()}
        onDocumentsUploaded={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText('Demo Pile')).toBeInTheDocument();
    });

    const pileItem = screen.getByText('Demo Pile').closest('.group');
    expect(pileItem).not.toBeNull();
    // Check height h-8, padding px-2, border-radius rounded-md
    expect(pileItem?.className).toContain('h-8');
    expect(pileItem?.className).toContain('px-2');
    expect(pileItem?.className).toContain('rounded-md');

    // Folder icon glyph should be present inside the item
    const folderIcon = pileItem?.querySelector('svg.lucide-folder');
    expect(folderIcon).not.toBeNull();

    // Inactive state style
    expect(pileItem?.className).toContain('text-white/60');

    // Active state style when selected
    rerender(
      <PilesPanel
        selectedPileId="pile-1"
        onPileSelect={vi.fn()}
        onDocumentsUploaded={vi.fn()}
      />
    );

    const activeItem = screen.getByText('Demo Pile').closest('.group');
    expect(activeItem?.className).toContain('bg-indigo-500/15');
    expect(activeItem?.className).toContain('text-indigo-300');
  });
});

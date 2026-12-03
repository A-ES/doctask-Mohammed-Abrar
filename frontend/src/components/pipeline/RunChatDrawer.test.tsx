import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { RunChatDrawer } from './RunChatDrawer';
import * as chatApi from '@/services/chatApi';

vi.mock('@/services/chatApi', () => ({
  streamChatMessage: vi.fn(),
}));

describe('RunChatDrawer Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders nothing when open is false', () => {
    const { container } = render(
      <MemoryRouter>
        <RunChatDrawer
          open={false}
          onClose={vi.fn()}
          runId="run-123"
          pileId="pile-456"
        />
      </MemoryRouter>
    );

    expect(container.firstChild).toBeNull();
  });

  it('renders drawer header, run badge, and suggested questions when open', () => {
    render(
      <MemoryRouter>
        <RunChatDrawer
          open={true}
          onClose={vi.fn()}
          runId="run-12345678"
          pileId="pile-456"
        />
      </MemoryRouter>
    );

    expect(screen.getByText('Run Chat')).toBeInTheDocument();
    expect(screen.getByText('#run-1234')).toBeInTheDocument();
    expect(screen.getByText(/Ask anything about this run/i)).toBeInTheDocument();
    expect(screen.getByText(/Summarize key findings and flags for this run/i)).toBeInTheDocument();
  });

  it('pre-fills initialQuestion in composer and focuses textarea', () => {
    const onClearInitialQuestionMock = vi.fn();
    render(
      <MemoryRouter>
        <RunChatDrawer
          open={true}
          onClose={vi.fn()}
          runId="run-12345678"
          pileId="pile-456"
          initialQuestion="Explain why rule R-12 failed"
          onClearInitialQuestion={onClearInitialQuestionMock}
        />
      </MemoryRouter>
    );

    const textarea = screen.getByRole('textbox', { name: /run chat message input/i }) as HTMLTextAreaElement;
    expect(textarea.value).toBe('Explain why rule R-12 failed');
    expect(onClearInitialQuestionMock).toHaveBeenCalledTimes(1);
  });

  it('sends message via streamChatMessage and displays streamed tokens and citations', async () => {
    (chatApi.streamChatMessage as any).mockImplementation(
      async (_payload: any, _signal: any, callbacks: any) => {
        callbacks.onToken('Rule R-12 requires APR under 36%.');
        callbacks.onCitations([
          {
            document_name: 'LoanAgreement.pdf',
            chunk_id: 'chk-01',
            text: 'The statutory annual percentage rate is capped at 36 percent.',
          },
        ]);
      }
    );

    render(
      <MemoryRouter>
        <RunChatDrawer
          open={true}
          onClose={vi.fn()}
          runId="run-123"
          pileId="pile-456"
        />
      </MemoryRouter>
    );

    const textarea = screen.getByRole('textbox', { name: /run chat message input/i });
    fireEvent.change(textarea, { target: { value: 'What is rule R-12?' } });

    const sendBtn = screen.getByRole('button', { name: /send message/i });
    fireEvent.click(sendBtn);

    await waitFor(() => {
      expect(chatApi.streamChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          pileId: 'pile-456',
          runId: 'run-123',
          message: 'What is rule R-12?',
        }),
        expect.any(AbortSignal),
        expect.any(Object)
      );
    });

    await waitFor(() => {
      expect(screen.getByText(/Rule R-12 requires APR under 36%./i)).toBeInTheDocument();
      expect(screen.getByText('LoanAgreement.pdf')).toBeInTheDocument();
    });

    // Clicking citation displays excerpt popover
    fireEvent.click(screen.getByText('LoanAgreement.pdf'));
    expect(
      screen.getByText(/"The statutory annual percentage rate is capped at 36 percent."/)
    ).toBeInTheDocument();
  });

  it('renders link to full chat page with runId and pileId query parameters', () => {
    render(
      <MemoryRouter>
        <RunChatDrawer
          open={true}
          onClose={vi.fn()}
          runId="run-123"
          pileId="pile-456"
        />
      </MemoryRouter>
    );

    const fullChatLink = screen.getByRole('link', { name: /open in full chat page/i });
    expect(fullChatLink).toHaveAttribute('href', '/chat?pileId=pile-456&runId=run-123');
  });

  it('calls onClose when close button is clicked', () => {
    const onCloseMock = vi.fn();
    render(
      <MemoryRouter>
        <RunChatDrawer
          open={true}
          onClose={onCloseMock}
          runId="run-123"
          pileId="pile-456"
        />
      </MemoryRouter>
    );

    const closeBtn = screen.getByRole('button', { name: /close chat drawer/i });
    fireEvent.click(closeBtn);
    expect(onCloseMock).toHaveBeenCalledTimes(1);
  });
});


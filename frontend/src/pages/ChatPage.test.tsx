import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ChatPage } from './ChatPage';
import * as chatApi from '@/services/chatApi';
import * as pipelineApi from '@/services/pipelineApi';

// Mock chatApi and pipelineApi
vi.mock('@/services/chatApi', () => ({
  fetchChatConversations: vi.fn(),
  fetchChatConversation: vi.fn(),
  renameChatConversation: vi.fn(),
  deleteChatConversation: vi.fn(),
  streamChatMessage: vi.fn(),
}));

vi.mock('@/services/pipelineApi', () => ({
  fetchPiles: vi.fn(),
  fetchPipelineRuns: vi.fn(),
}));

const mockPiles = [
  { id: 'pile-1', name: 'Microfinance Loans Pile', document_count: 3 },
  { id: 'pile-2', name: 'Corporate Mortgages', document_count: 5 },
];

const mockRuns = [
  { id: 'run-1', pile_id: 'pile-1', status: 'completed', started_at: '2026-11-04' },
  { id: 'run-2', pile_id: 'pile-1', status: 'paused', started_at: '2026-11-04' },
];

const mockConversations: chatApi.ChatConversationItem[] = [
  {
    id: 'conv-1',
    org_id: 'org_acme_financial',
    pile_id: 'pile-1',
    title: 'Interest Rate Inquiries',
    created_at: '2026-11-04T10:00:00Z',
    updated_at: '2026-11-04T10:05:00Z',
    message_count: 2,
  },
];

const mockConversationDetail: chatApi.ChatConversationDetail = {
  id: 'conv-1',
  org_id: 'org_acme_financial',
  pile_id: 'pile-1',
  title: 'Interest Rate Inquiries',
  created_at: '2026-11-04T10:00:00Z',
  updated_at: '2026-11-04T10:05:00Z',
  messages: [
    {
      id: 'msg-1',
      conversation_id: 'conv-1',
      org_id: 'org_acme_financial',
      role: 'user',
      content: 'What is the annual interest rate?',
      citations: [],
      created_at: '2026-11-04T10:00:00Z',
    },
    {
      id: 'msg-2',
      conversation_id: 'conv-1',
      org_id: 'org_acme_financial',
      role: 'assistant',
      content: 'The interest rate is 12.5% according to [Loan_Agreement.pdf, chunk 2].',
      citations: [
        {
          document_id: 'doc-123',
          document_name: 'Loan_Agreement.pdf',
          chunk_id: 'chunk 2',
          chunk_index: 2,
          page_number: 3,
          text: 'Section 4.1: The annual interest rate is 12.5% per annum.',
        },
      ],
      created_at: '2026-11-04T10:01:00Z',
    },
  ],
};

describe('ChatPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (pipelineApi.fetchPiles as any).mockResolvedValue(mockPiles);
    (pipelineApi.fetchPipelineRuns as any).mockResolvedValue(mockRuns);
    (chatApi.fetchChatConversations as any).mockResolvedValue(mockConversations);
    (chatApi.fetchChatConversation as any).mockResolvedValue(mockConversationDetail);
  });

  afterEach(() => {
    vi.resetAllMocks();
  });

  it('renders initial state with pile selector and empty state or conversations', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    // Verify pile selector loaded
    await waitFor(() => {
      expect(screen.getAllByText('Microfinance Loans Pile')[0]).toBeInTheDocument();
    });

    // Verify conversation listed in sidebar
    await waitFor(() => {
      expect(screen.getByText('Interest Rate Inquiries')).toBeInTheDocument();
    });

    // Verify "New Chat" button is present
    expect(screen.getByRole('button', { name: /New Chat/i })).toBeInTheDocument();

    // Verify input composer is present
    expect(screen.getByPlaceholderText(/Ask anything about Microfinance Loans Pile/i)).toBeInTheDocument();
  });

  it('loads and displays conversation messages when clicking a conversation', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Interest Rate Inquiries')).toBeInTheDocument();
    });

    // Click conversation
    fireEvent.click(screen.getByText('Interest Rate Inquiries'));

    // Verify messages loaded
    await waitFor(() => {
      expect(screen.getByText('What is the annual interest rate?')).toBeInTheDocument();
    });

    expect(screen.getByText(/The interest rate is 12.5%/i)).toBeInTheDocument();

    // Verify citation chip rendered
    expect(screen.getByText(/Sources \(1\):/i)).toBeInTheDocument();
    expect(screen.getByText('Loan_Agreement.pdf')).toBeInTheDocument();
  });

  it('opens citation detail drawer when clicking citation chip and displays Document Review link', async () => {
    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Interest Rate Inquiries')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Interest Rate Inquiries'));

    await waitFor(() => {
      expect(screen.getByText('Loan_Agreement.pdf')).toBeInTheDocument();
    });

    // Click citation chip
    const chipButton = screen.getByRole('button', { name: /Citation: Loan_Agreement.pdf, chunk 2/i });
    fireEvent.click(chipButton);

    // Verify drawer opened
    await waitFor(() => {
      expect(screen.getByRole('dialog')).toBeInTheDocument();
    });

    expect(screen.getByText('Source Chunk Content')).toBeInTheDocument();
    expect(screen.getByText(/Section 4.1: The annual interest rate is 12.5%/i)).toBeInTheDocument();

    // Verify "Open in Document Review" link exists
    const reviewLink = screen.getByRole('link', { name: /Open in Document Review/i });
    expect(reviewLink).toBeInTheDocument();
    expect(reviewLink.getAttribute('href')).toContain('/review?documentId=doc-123');
  });

  it('triggers send when clicking a suggested question in the empty state', async () => {
    (chatApi.streamChatMessage as any).mockImplementation((_payload: any, _signal: any, callbacks: any) => {
      callbacks.onToken('Summary of findings: All rules compliant.');
      callbacks.onCitations([]);
      callbacks.onDone({ conversationId: 'conv-new-1', messageId: 'msg-new-1' });
      return Promise.resolve();
    });

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText(/Document Intelligence Chat/i)).toBeInTheDocument();
    });

    // Click suggested question
    const questionCard = screen.getByText('Summarize compliance findings');
    fireEvent.click(questionCard);

    await waitFor(() => {
      expect(chatApi.streamChatMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          pileId: 'pile-1',
          message: expect.stringContaining('Summarize the main compliance findings'),
        }),
        expect.anything(),
        expect.anything()
      );
    });
  });

  it('aborts streaming when Stop button is clicked', async () => {
    (chatApi.streamChatMessage as any).mockImplementation((_payload: any, signal: AbortSignal, callbacks: any) => {
      callbacks.onToken('Streaming partial text...');
      return new Promise<void>((resolve) => {
        signal.addEventListener('abort', () => {
          resolve();
        });
      });
    });

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    const textarea = await screen.findByPlaceholderText(/Ask anything about Microfinance Loans Pile/i);
    fireEvent.change(textarea, { target: { value: 'Analyze risks' } });

    const sendBtn = screen.getByTitle(/Send message/i);
    fireEvent.click(sendBtn);

    // Stop button should now be visible
    const stopBtn = await screen.findByTitle('Stop generating');
    expect(stopBtn).toBeInTheDocument();

    fireEvent.click(stopBtn);

    // Verify stop button disappears after abort
    await waitFor(() => {
      expect(screen.queryByTitle('Stop generating')).not.toBeInTheDocument();
    });
  });

  it('does not send on Shift+Enter, but sends on Enter', async () => {
    (chatApi.streamChatMessage as any).mockResolvedValue(undefined);

    render(
      <MemoryRouter initialEntries={['/chat']}>
        <ChatPage />
      </MemoryRouter>
    );

    const textarea = await screen.findByPlaceholderText(/Ask anything about Microfinance Loans Pile/i);
    fireEvent.change(textarea, { target: { value: 'Line 1' } });

    // Shift+Enter should NOT call streamChatMessage
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(chatApi.streamChatMessage).not.toHaveBeenCalled();

    // Enter without Shift should send
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(chatApi.streamChatMessage).toHaveBeenCalledTimes(1);
  });

  it('pre-fills input and sets context badge when q and findingId query parameters are provided', async () => {
    render(
      <MemoryRouter initialEntries={['/chat?pileId=pile-1&runId=run-1&findingId=R-12&q=Explain%20why%20this%20claim%20failed%20rule%20R-12']}>
        <ChatPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('R-12')).toBeInTheDocument();
      expect(screen.getByText(/Context:/i)).toBeInTheDocument();
    });

    const textarea = (await screen.findByRole('textbox', { name: /chat input/i })) as HTMLTextAreaElement;
    expect(textarea.value).toBe('Explain why this claim failed rule R-12');
  });
});

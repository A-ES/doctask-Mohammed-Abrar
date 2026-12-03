import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { VercelV0Chat, ActionButton } from './v0-ai-chat';
import { Sparkles } from 'lucide-react';

describe('VercelV0Chat Component', () => {
  it('renders default title, placeholder, and action buttons', () => {
    render(<VercelV0Chat />);

    expect(screen.getByText('What can I help you ship?')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Ask v0 a question...')).toBeInTheDocument();
    expect(screen.getByText('Clone a Screenshot')).toBeInTheDocument();
    expect(screen.getByText('Import from Figma')).toBeInTheDocument();
    expect(screen.getByText('Upload a Project')).toBeInTheDocument();
  });

  it('handles typing and invokes onSend when clicking Send or pressing Enter', () => {
    const onSendMock = vi.fn();
    render(<VercelV0Chat onSend={onSendMock} />);

    const textarea = screen.getByRole('textbox', { name: /chat input/i });
    fireEvent.change(textarea, { target: { value: 'Create a landing page' } });

    // Press Shift+Enter - should not trigger send
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: true });
    expect(onSendMock).not.toHaveBeenCalled();

    // Press Enter - triggers send
    fireEvent.keyDown(textarea, { key: 'Enter', shiftKey: false });
    expect(onSendMock).toHaveBeenCalledWith('Create a landing page');
  });

  it('renders stop button and calls onStop when isStreaming is true', () => {
    const onStopMock = vi.fn();
    render(<VercelV0Chat isStreaming={true} onStop={onStopMock} value="In progress" />);

    const stopButton = screen.getByRole('button', { name: /stop generating/i });
    expect(stopButton).toBeInTheDocument();

    fireEvent.click(stopButton);
    expect(onStopMock).toHaveBeenCalledTimes(1);
  });

  it('renders custom actions and invokes their handlers', () => {
    const actionClick = vi.fn();
    render(
      <VercelV0Chat
        title="Custom Assistant"
        actions={[
          {
            icon: <Sparkles className="w-4 h-4" />,
            label: 'Quick Review',
            onClick: actionClick,
          },
        ]}
      />
    );

    expect(screen.getByText('Custom Assistant')).toBeInTheDocument();
    const actionBtn = screen.getByText('Quick Review');
    expect(actionBtn).toBeInTheDocument();

    fireEvent.click(actionBtn);
    expect(actionClick).toHaveBeenCalledTimes(1);
  });
});

describe('ActionButton Component', () => {
  it('renders label and icon and handles clicks', () => {
    const onClick = vi.fn();
    render(
      <ActionButton
        icon={<Sparkles data-testid="sparkles-icon" className="w-4 h-4" />}
        label="Test Action"
        onClick={onClick}
      />
    );

    expect(screen.getByText('Test Action')).toBeInTheDocument();
    expect(screen.getByTestId('sparkles-icon')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Test Action'));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});


import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  BarChart3,
  Blocks,
  ChevronLeft,
  ChevronsUpDown,
  FileClock,
  LayoutDashboard,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Settings,
  UserCog,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import {
  ChatConversationItem,
  ChatMessageItem as MessageItem,
  CitationItem,
  deleteChatConversation,
  fetchChatConversation,
  fetchChatConversations,
  renameChatConversation,
  streamChatMessage,
} from '@/services/chatApi';
import { fetchPipelineRuns, fetchPiles, PileListItem, RunListItem } from '@/services/pipelineApi';

import { ChatComposer } from '@/components/chat/ChatComposer';
import { ChatEmptyState } from '@/components/chat/ChatEmptyState';
import { ChatHeader } from '@/components/chat/ChatHeader';
import { ChatMessageItem } from '@/components/chat/ChatMessageItem';
import { CitationDetailDrawer } from '@/components/chat/CitationDetailDrawer';
import { ConversationList } from '@/components/chat/ConversationList';

export const ChatPage: React.FC = () => {
  const location = useLocation();

  // ─── App Sidebar state ────────────────────────────────────────────────────────
  const [appSidebarCollapsed, setAppSidebarCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem('supa_sidebar_collapsed') === 'true';
    } catch {
      return false;
    }
  });
  const [chatListVisible, setChatListVisible] = useState(true);

  // ─── Scoping & Data State ───────────────────────────────────────────────────
  const [piles, setPiles] = useState<PileListItem[]>([]);
  const [selectedPile, setSelectedPile] = useState<PileListItem | null>(null);
  const [runs, setRuns] = useState<RunListItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [contextFindingId, setContextFindingId] = useState<string | null>(null);

  // ─── Conversations & Messages ───────────────────────────────────────────────
  const [conversations, setConversations] = useState<ChatConversationItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<MessageItem[]>([]);
  const [input, setInput] = useState('');
  const [isStreaming, setIsStreaming] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [lastUserPrompt, setLastUserPrompt] = useState<string>('');

  // ─── Citations & Drawer ─────────────────────────────────────────────────────
  const [activeCitation, setActiveCitation] = useState<CitationItem | null>(null);

  // ─── Scroll & Streaming Refs ────────────────────────────────────────────────
  const messagesScrollRef = useRef<HTMLDivElement>(null);
  const [userScrolledUp, setUserScrolledUp] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Persist sidebar collapsed state
  const toggleAppSidebar = () => {
    setAppSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('supa_sidebar_collapsed', String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  // ─── Load Piles & Runs ───────────────────────────────────────────────────────
  useEffect(() => {
    async function loadInitialData() {
      try {
        const [pilesList, runsList] = await Promise.all([fetchPiles(), fetchPipelineRuns()]);
        setPiles(pilesList);
        setRuns(runsList);

        // Auto-select pile from URL query params or first pile
        const queryParams = new URLSearchParams(location.search);
        const queryPileId = queryParams.get('pileId');
        const queryRunId = queryParams.get('runId');
        const queryFindingId = queryParams.get('findingId') || queryParams.get('claimId');
        const queryQ = queryParams.get('q') || queryParams.get('question');

        if (queryPileId && pilesList.some((p) => p.id === queryPileId)) {
          const match = pilesList.find((p) => p.id === queryPileId)!;
          setSelectedPile(match);
        } else if (pilesList.length > 0) {
          setSelectedPile(pilesList[0]);
        }

        if (queryRunId) {
          setSelectedRunId(queryRunId);
        }

        if (queryFindingId) {
          setContextFindingId(queryFindingId);
        }

        if (queryQ) {
          setInput(queryQ);
        }
      } catch (err) {
        console.error('Failed to load initial chat data:', err);
      }
    }
    loadInitialData();
  }, [location.search]);

  // Filter runs for the currently selected pile
  const filteredRuns = React.useMemo(() => {
    if (!selectedPile) return runs;
    return runs.filter((r) => r.pile_id === selectedPile.id);
  }, [runs, selectedPile]);

  // ─── Load Conversations when Pile changes ───────────────────────────────────
  const reloadConversations = useCallback(async () => {
    if (!selectedPile) return;
    try {
      const convs = await fetchChatConversations(selectedPile.id);
      setConversations(convs);
    } catch (err) {
      console.error('Failed to load conversations:', err);
    }
  }, [selectedPile]);

  useEffect(() => {
    if (selectedPile) {
      reloadConversations();
      // Reset active conversation when pile changes
      setActiveConversationId(null);
      setMessages([]);
    }
  }, [selectedPile, reloadConversations]);

  // ─── Load Messages when Active Conversation changes ─────────────────────────
  useEffect(() => {
    if (!activeConversationId) {
      setMessages([]);
      return;
    }

    async function loadConversationDetail() {
      try {
        const detail = await fetchChatConversation(activeConversationId!);
        setMessages(detail.messages || []);
      } catch (err) {
        console.error('Failed to load conversation messages:', err);
      }
    }
    loadConversationDetail();
  }, [activeConversationId]);

  // ─── Auto-Scroll Management ─────────────────────────────────────────────────
  const scrollToBottom = useCallback((smooth = true) => {
    const el = messagesScrollRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') {
      el.scrollTo({
        top: el.scrollHeight,
        behavior: smooth ? 'smooth' : 'auto',
      });
    } else {
      el.scrollTop = el.scrollHeight;
    }
    setUserScrolledUp(false);
  }, []);

  const handleScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceToBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setUserScrolledUp(distanceToBottom > 80);
  };

  useEffect(() => {
    if (!userScrolledUp) {
      scrollToBottom(false);
    }
  }, [messages, isStreaming, userScrolledUp, scrollToBottom]);

  // ─── Send Message & Stream ──────────────────────────────────────────────────
  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend ?? input).trim();
    if (!query || !selectedPile || isStreaming) return;

    setInput('');
    setHasError(false);
    setLastUserPrompt(query);

    const userMsgId = `temp-user-${Date.now()}`;
    const assistantMsgId = `temp-assistant-${Date.now()}`;

    const newUserMessage: MessageItem = {
      id: userMsgId,
      conversation_id: activeConversationId || '',
      org_id: '',
      pile_id: selectedPile.id,
      run_id: selectedRunId,
      role: 'user',
      content: query,
      citations: [],
      created_at: new Date().toISOString(),
    };

    const initialAssistantMessage: MessageItem = {
      id: assistantMsgId,
      conversation_id: activeConversationId || '',
      org_id: '',
      pile_id: selectedPile.id,
      run_id: selectedRunId,
      role: 'assistant',
      content: '',
      citations: [],
      created_at: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, newUserMessage, initialAssistantMessage]);
    setIsStreaming(true);
    setUserScrolledUp(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;

    // Prepend rule context if contextFindingId is set and not already in query
    let promptToSend = query;
    if (contextFindingId && !query.includes(contextFindingId)) {
      promptToSend = `[Context: Regarding Rule ${contextFindingId}]\n${query}`;
    }

    try {
      await streamChatMessage(
        {
          pileId: selectedPile.id,
          runId: selectedRunId,
          conversationId: activeConversationId,
          message: promptToSend,
        },
        controller.signal,
        {
          onToken: (token) => {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  content: updated[lastIdx].content + token,
                };
              }
              return updated;
            });
          },
          onCitations: (citations) => {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  citations,
                };
              }
              return updated;
            });
          },
          onDone: (data) => {
            const newConvId = data.conversationId || data.conversation_id;
            if (newConvId && newConvId !== activeConversationId) {
              setActiveConversationId(newConvId);
              reloadConversations();
            }
          },
          onError: (errMsg) => {
            setHasError(true);
            setMessages((prev) => {
              const updated = [...prev];
              const lastIdx = updated.length - 1;
              if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
                updated[lastIdx] = {
                  ...updated[lastIdx],
                  isError: true,
                  errorMessage: errMsg,
                  content: updated[lastIdx].content,
                };
              }
              return updated;
            });
          },
        }
      );
    } catch (err: any) {
      if (err.name !== 'AbortError') {
        setHasError(true);
        const errMsg = err?.message || 'An error occurred while generating the response.';
        setMessages((prev) => {
          const updated = [...prev];
          const lastIdx = updated.length - 1;
          if (lastIdx >= 0 && updated[lastIdx].role === 'assistant') {
            updated[lastIdx] = {
              ...updated[lastIdx],
              isError: true,
              errorMessage: errMsg,
              content: updated[lastIdx].content,
            };
          }
          return updated;
        });
      }
    } finally {
      setIsStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleStop = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsStreaming(false);
    }
  };

  const handleRetry = () => {
    if (!lastUserPrompt || isStreaming) return;
    setHasError(false);
    // Remove the failed assistant message and preceding user message to prevent stacked empty bubbles
    setMessages((prev) => {
      const updated = [...prev];
      if (updated.length > 0 && updated[updated.length - 1].role === 'assistant') {
        updated.pop();
      }
      if (updated.length > 0 && updated[updated.length - 1].role === 'user') {
        updated.pop();
      }
      return updated;
    });
    handleSendMessage(lastUserPrompt);
  };

  const handleNewChat = () => {
    if (isStreaming) handleStop();
    setActiveConversationId(null);
    setMessages([]);
    setHasError(false);
    setInput('');
  };

  const handleRename = async (id: string, newTitle: string) => {
    try {
      await renameChatConversation(id, newTitle);
      setConversations((prev) =>
        prev.map((c) => (c.id === id ? { ...c, title: newTitle } : c))
      );
    } catch (err) {
      console.error('Failed to rename conversation:', err);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await deleteChatConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) {
        handleNewChat();
      }
    } catch (err) {
      console.error('Failed to delete conversation:', err);
    }
  };

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-surface-base text-white font-sans">
      {/* ─── 1. App Primary Sidebar (Leftmost) ─────────────────────────────────── */}
      <aside
        className={`hidden md:flex flex-col border-r border-white/[0.08] bg-[#0c0f1a] transition-all duration-200 shrink-0 select-none ${
          appSidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        {/* Top: Org Branding & Collapse Toggle */}
        <div className="h-14 px-3 flex items-center justify-between border-b border-white/[0.08]">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                className={`p-1 hover:bg-white/[0.05] h-9 ${
                  appSidebarCollapsed ? 'w-9 justify-center' : 'w-full justify-start gap-2.5'
                }`}
              >
                <Avatar className="h-7 w-7 rounded-lg shrink-0">
                  <AvatarFallback className="bg-indigo-600 text-xs font-bold text-white">A</AvatarFallback>
                </Avatar>
                {!appSidebarCollapsed && (
                  <div className="flex items-center justify-between flex-1 min-w-0 text-left">
                    <span className="text-xs font-semibold text-white/90 truncate">Acme Financial</span>
                    <ChevronsUpDown className="h-3 w-3 text-white/40" />
                  </div>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-56 bg-[#131828] border-white/[0.1] text-white">
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <UserCog className="h-4 w-4" /> Manage members
              </DropdownMenuItem>
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer">
                <Blocks className="h-4 w-4" /> Integrations
              </DropdownMenuItem>
              <DropdownMenuSeparator className="bg-white/[0.08]" />
              <DropdownMenuItem className="flex items-center gap-2 text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer">
                <Plus className="h-4 w-4" /> Create or join organization
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            onClick={toggleAppSidebar}
            className="flex items-center justify-center h-7 w-7 rounded-md text-white/40 hover:text-white hover:bg-white/[0.06] transition"
            title={appSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            aria-label={appSidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <ChevronLeft className={`h-4 w-4 transition-transform duration-200 ${appSidebarCollapsed ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* Primary Navigation Links */}
        <div className="p-2 space-y-1 border-b border-white/[0.06]">
          <Link
            to="/"
            className={`flex h-8 items-center rounded-md px-2.5 text-xs transition ${
              appSidebarCollapsed ? 'justify-center w-8 px-0 mx-auto' : ''
            } text-white/60 hover:bg-white/[0.05] hover:text-white/90`}
            title="Portfolios"
          >
            <LayoutDashboard className="h-4 w-4 shrink-0 text-indigo-400" />
            {!appSidebarCollapsed && <span className="ml-2.5 truncate">Portfolios</span>}
          </Link>

          <Link
            to="/demo"
            className={`flex h-8 items-center rounded-md px-2.5 text-xs transition ${
              appSidebarCollapsed ? 'justify-center w-8 px-0 mx-auto' : ''
            } text-white/60 hover:bg-white/[0.05] hover:text-white/90`}
            title="App-1 Dashboard"
          >
            <BarChart3 className="h-4 w-4 shrink-0 text-indigo-400" />
            {!appSidebarCollapsed && <span className="ml-2.5 truncate">Analytics & Stats</span>}
          </Link>

          <Link
            to="/review"
            className={`flex h-8 items-center rounded-md px-2.5 text-xs transition ${
              appSidebarCollapsed ? 'justify-center w-8 px-0 mx-auto' : ''
            } text-white/60 hover:bg-white/[0.05] hover:text-white/90`}
            title="Review queue"
          >
            <FileClock className="h-4 w-4 shrink-0 text-sky-400" />
            {!appSidebarCollapsed && <span className="ml-2.5 truncate">Review queue</span>}
          </Link>

          <Link
            to="/chat"
            className={`flex h-8 items-center rounded-md px-2.5 text-xs font-semibold bg-indigo-500/15 text-indigo-300 transition ${
              appSidebarCollapsed ? 'justify-center w-8 px-0 mx-auto' : ''
            }`}
            title="Ask AI"
          >
            <MessagesSquare className="h-4 w-4 shrink-0 text-purple-400" />
            {!appSidebarCollapsed && <span className="ml-2.5 truncate">Ask AI</span>}
          </Link>
        </div>

        {/* Middle spacer */}
        <div className="flex-1" />

        {/* Bottom Profile */}
        <div className="p-2 border-t border-white/[0.08] space-y-1">
          <Link
            to="/pipeline"
            className={`flex h-8 items-center rounded-md px-2.5 text-xs text-white/50 hover:bg-white/[0.05] hover:text-white transition ${
              appSidebarCollapsed ? 'justify-center w-8 px-0 mx-auto' : ''
            }`}
            title="Settings"
          >
            <Settings className="h-4 w-4 shrink-0" />
            {!appSidebarCollapsed && <span className="ml-2.5 truncate">Settings</span>}
          </Link>

          <div
            className={`flex items-center gap-2 p-1.5 rounded-lg hover:bg-white/[0.04] transition cursor-pointer ${
              appSidebarCollapsed ? 'justify-center' : ''
            }`}
          >
            <Avatar className="h-7 w-7 rounded-full shrink-0">
              <AvatarImage src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&auto=format&fit=crop&q=80" />
              <AvatarFallback className="bg-indigo-700 text-[10px] text-white">AM</AvatarFallback>
            </Avatar>
            {!appSidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <span className="text-xs font-medium text-white/90 block truncate">Alex Morgan</span>
                <span className="text-[10px] text-white/40 block truncate">Compliance Officer</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* ─── 2. Chat Conversation Sidebar ───────────────────────────────────────── */}
      {chatListVisible && (
        <div className="flex flex-col h-full shrink-0">
          <ConversationList
            conversations={conversations}
            activeConversationId={activeConversationId}
            onSelectConversation={(id) => setActiveConversationId(id)}
            onNewChat={handleNewChat}
            onRenameConversation={handleRename}
            onDeleteConversation={handleDelete}
          />
        </div>
      )}

      {/* ─── 3. Main Chat Interface ────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col h-full min-w-0 bg-[#0a0d18] relative">
        {/* Header */}
        <div className="flex items-center">
          <button
            onClick={() => setChatListVisible((v) => !v)}
            className="hidden lg:flex items-center justify-center h-14 w-10 border-b border-r border-white/[0.08] text-white/40 hover:text-white bg-[#0c0f1a]/80 transition shrink-0"
            title={chatListVisible ? 'Hide conversation history' : 'Show conversation history'}
            aria-label="Toggle conversation history"
          >
            {chatListVisible ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>

          <div className="flex-1 min-w-0">
            <ChatHeader
              piles={piles}
              selectedPile={selectedPile}
              onSelectPile={(pile) => setSelectedPile(pile)}
              runs={filteredRuns}
              selectedRunId={selectedRunId}
              onSelectRunId={(runId) => setSelectedRunId(runId)}
            />
          </div>
        </div>

        {/* Message Thread Scroll Area */}
        <div
          ref={messagesScrollRef}
          onScroll={handleScroll}
          className="flex-1 overflow-y-auto px-4 md:px-8 py-6 space-y-4 subtle-scrollbar relative"
        >
          {messages.length === 0 ? (
            <ChatEmptyState
              pileName={selectedPile?.name}
              runId={selectedRunId}
              onSelectQuestion={(q) => handleSendMessage(q)}
            />
          ) : (
            <div className="max-w-4xl mx-auto w-full space-y-3">
              {messages.map((msg, index) => (
                <ChatMessageItem
                  key={msg.id || index}
                  message={msg}
                  isStreaming={isStreaming && index === messages.length - 1 && msg.role === 'assistant'}
                  onSelectCitation={(citation) => setActiveCitation(citation)}
                  onRetry={handleRetry}
                />
              ))}
            </div>
          )}
        </div>

        {/* Floating Scroll to Bottom Button */}
        {userScrolledUp && (
          <button
            onClick={() => scrollToBottom(true)}
            className="absolute bottom-24 right-8 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-indigo-600/90 hover:bg-indigo-500 text-white shadow-lg text-xs font-semibold backdrop-blur transition-all duration-150 animate-bounce cursor-pointer z-10"
            title="Jump to latest message"
          >
            <ArrowDown className="h-3.5 w-3.5" />
            <span>Latest</span>
          </button>
        )}

        {/* Sticky Composer */}
        <div className="border-t border-white/[0.06] bg-[#0c0f1a]/95 backdrop-blur-md shrink-0">
          <ChatComposer
            input={input}
            setInput={setInput}
            isStreaming={isStreaming}
            hasError={hasError}
            onSend={() => handleSendMessage()}
            onStop={handleStop}
            onRetry={handleRetry}
            scopeLabel={selectedPile?.name}
            contextFindingId={contextFindingId}
            onClearContextFinding={() => setContextFindingId(null)}
            onSelectSuggestedQuestion={(q) => handleSendMessage(q)}
            placeholder={
              selectedPile
                ? `Ask anything about ${selectedPile.name}... (Enter to send, Shift+Enter for newline)`
                : 'Select a portfolio to start chatting...'
            }
          />
        </div>
      </div>

      {/* ─── 4. Citation Inspection Drawer ─────────────────────────────────────── */}
      {activeCitation && (
        <CitationDetailDrawer
          citation={activeCitation}
          runId={selectedRunId}
          onClose={() => setActiveCitation(null)}
        />
      )}
    </div>
  );
};
export default ChatPage;

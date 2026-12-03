import React, { useState } from 'react';
import { Check, Edit2, MessageSquare, MoreVertical, Plus, Trash2, X } from 'lucide-react';
import { ChatConversationItem } from '@/services/chatApi';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ConversationListProps {
  conversations: ChatConversationItem[];
  activeConversationId: string | null;
  onSelectConversation: (id: string) => void;
  onNewChat: () => void;
  onRenameConversation: (id: string, newTitle: string) => void;
  onDeleteConversation: (id: string) => void;
}

export const ConversationList: React.FC<ConversationListProps> = ({
  conversations,
  activeConversationId,
  onSelectConversation,
  onNewChat,
  onRenameConversation,
  onDeleteConversation,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');

  const startRename = (conv: ChatConversationItem, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setEditingId(conv.id);
    setEditTitle(conv.title || 'Conversation');
  };

  const confirmRename = (id: string, e?: React.FormEvent) => {
    e?.preventDefault();
    if (editTitle.trim()) {
      onRenameConversation(id, editTitle.trim());
    }
    setEditingId(null);
  };

  const cancelRename = () => {
    setEditingId(null);
  };

  return (
    <div className="w-64 border-r border-white/[0.08] bg-[#0c0f1a] flex flex-col h-full shrink-0 select-none">
      {/* Header: New Chat Button */}
      <div className="p-3 border-b border-white/[0.06]">
        <button
          onClick={onNewChat}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-md shadow-indigo-600/20 transition cursor-pointer focus-ring"
          title="Start a new chat thread"
        >
          <Plus className="h-4 w-4" />
          <span>New Chat</span>
        </button>
      </div>

      {/* Conversations List */}
      <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1 subtle-scrollbar">
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em] text-white/40 block px-2 py-1">
          History ({conversations.length})
        </span>

        {conversations.length === 0 ? (
          <div className="p-4 text-center text-xs text-white/35">
            No previous chats for this portfolio. Click "New Chat" to begin.
          </div>
        ) : (
          conversations.map((conv) => {
            const isActive = conv.id === activeConversationId;
            const isEditing = editingId === conv.id;

            if (isEditing) {
              return (
                <form
                  key={conv.id}
                  onSubmit={(e) => confirmRename(conv.id, e)}
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white/[0.06] border border-indigo-500/50"
                >
                  <input
                    type="text"
                    value={editTitle}
                    onChange={(e) => setEditTitle(e.target.value)}
                    autoFocus
                    className="flex-1 bg-transparent text-xs text-white focus:outline-none min-w-0"
                  />
                  <button
                    type="submit"
                    className="p-1 text-emerald-400 hover:text-emerald-300"
                    title="Confirm rename"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cancelRename}
                    className="p-1 text-white/40 hover:text-white"
                    title="Cancel"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>
              );
            }

            return (
              <div
                key={conv.id}
                onClick={() => onSelectConversation(conv.id)}
                className={`group flex items-center justify-between px-2.5 py-2 rounded-lg text-xs cursor-pointer transition-all duration-150 ${
                  isActive
                    ? 'bg-indigo-500/15 text-indigo-300 font-medium border border-indigo-500/30'
                    : 'text-white/65 hover:bg-white/[0.04] hover:text-white/90 border border-transparent'
                }`}
                title={conv.title || 'Conversation'}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1 mr-1">
                  <MessageSquare className={`h-3.5 w-3.5 shrink-0 ${isActive ? 'text-indigo-400' : 'text-white/40'}`} />
                  <span className="truncate">{conv.title || 'Conversation'}</span>
                </div>

                {/* Actions Dropdown */}
                <div className="opacity-0 group-hover:opacity-100 transition-opacity shrink-0">
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button
                        onClick={(e) => e.stopPropagation()}
                        className="p-1 rounded hover:bg-white/[0.1] text-white/50 hover:text-white"
                        title="Conversation actions"
                      >
                        <MoreVertical className="h-3.5 w-3.5" />
                      </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-36 bg-[#131828] border-white/[0.1] text-white">
                      <DropdownMenuItem
                        onClick={(e) => startRename(conv, e)}
                        className="flex items-center gap-2 text-xs text-white/80 hover:text-white cursor-pointer"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                        <span>Rename</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteConversation(conv.id);
                        }}
                        className="flex items-center gap-2 text-xs text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};


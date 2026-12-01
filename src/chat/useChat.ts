import { useEffect } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useChatStore } from './chatStore';
import type { ChatMessage } from './types';

const emptyMessages: ChatMessage[] = [];

export function useChatPage() {
  const chat = useChatStore(useShallow((state) => ({
    conversations: state.conversations,
    conversationId: typeof state.activeKey === 'string' ? state.activeKey : null,
    refreshConversations: state.refreshConversations,
    reset: state.reset,
    loadConversation: state.loadConversation,
    deleteConversation: state.deleteConversation,
    sendMessage: state.sendMessage,
    publishWork: state.publishWork,
  })));
  const { refreshConversations } = chat;
  useEffect(() => {
    void refreshConversations();
  }, [refreshConversations]);
  return chat;
}

export function useActiveChatSession() {
  return useChatStore(useShallow((state) => {
    const session = state.activeKey === null ? undefined : state.sessions.get(state.activeKey);
    return {
      messages: session?.messages ?? emptyMessages,
      isSending: Boolean(session?.generation),
      historyStatus: session?.history?.status ?? 'ready',
      hasOlderMessages: Boolean(session?.history?.nextCursor),
      loadOlderMessages: state.loadOlderMessages,
      stopGenerating: state.stopGenerating,
    };
  }));
}

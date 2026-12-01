import { create } from 'zustand';
import {
  createConversationApi,
  deleteConversationApi,
  fetchConversationDetail,
  fetchConversations,
  type Conversation,
  type ConversationMessage,
} from '@/api/chat';
import { chatErrorMessage, streamChat } from '@/api/chatStream';
import { updateWork } from '@/api/works';
import { useAuthStore, useUIStore } from '@/stores';
import { preferredModel, useModelsStore } from '@/stores/models';
import { createReplyTextBuffer } from './replyTextBuffer';
import type { ChatComposePayload, ChatHistoryStatus, ChatMessage } from './types';

type SessionKey = string | symbol;
type ChatHistory = {
  nextCursor: number | null;
  status: ChatHistoryStatus;
  request?: AbortController;
};

type ChatSession = {
  messages: ChatMessage[];
  fromHistory?: boolean;
  history?: ChatHistory;
  generation?: AbortController;
};

type ChatState = {
  activeKey: SessionKey | null;
  sessions: Map<SessionKey, ChatSession>;
  conversations: Conversation[];
  refreshConversations: () => Promise<void>;
  reset: () => void;
  loadConversation: (id: string) => Promise<void>;
  loadOlderMessages: () => Promise<void>;
  deleteConversation: (id: string) => Promise<void>;
  stopGenerating: () => void;
  sendMessage: (payload: ChatComposePayload) => Promise<void>;
  publishWork: (
    workId: number,
    isPublic: boolean
  ) => Promise<void>;
};

let listRevision = 0;
let accountRevision = 0;
const sidebarPageSize = 30;

function historyMessage(message: ConversationMessage): ChatMessage {
  const blocks = Array.isArray(message.content) ? message.content : [];
  const image = blocks.findLast((block) => block.type === 'image');
  return {
    id: message.id,
    type: message.role === 'user' ? 'user' : 'ai',
    content: typeof message.content === 'string'
      ? message.content
      : blocks.filter((block) => block.type === 'text').map((block) => block.text || '').join(''),
    attachment: image?.attachment,
    imageUnavailable: Boolean(image && !image.attachment),
    time: new Date(message.createdAt).getTime(),
  };
}

function cancelHistory(session: ChatSession): ChatSession {
  const history = session.history;
  if (!history?.request) return session;
  history.request.abort();
  return { ...session, history: { nextCursor: history.nextCursor, status: 'ready' } };
}

export const useChatStore = create<ChatState>((
  set,
  get
) => {
  function selectSession(key: SessionKey | null) {
    const { activeKey, sessions } = get();
    if (activeKey === key) return;
    const previous = activeKey === null ? undefined : sessions.get(activeKey);
    // 只取消离开的历史读取。生成任务继续写入自己的对话。
    if (activeKey !== null && previous) {
      const discardPrevious = previous.fromHistory || (typeof activeKey === 'symbol' && !previous.generation);
      const stopped = cancelHistory(previous);
      const next = new Map(sessions);
      if (discardPrevious) next.delete(activeKey);
      else next.set(activeKey, stopped);
      set({ activeKey: key, sessions: next });
    } else {
      set({ activeKey: key });
    }
  }

  function setSession(
    key: SessionKey,
    session: ChatSession
  ) {
    set(({ sessions }) => ({ sessions: new Map(sessions).set(key, session) }));
  }

  async function requestHistory(
    id: string,
    session: ChatSession,
    before?: number
  ) {
    const older = before !== undefined;
    const request = new AbortController();
    const nextCursor = before ?? null;
    setSession(id, {
      ...session,
      history: { nextCursor, request, status: older ? 'loading-older' : 'loading' },
    });
    try {
      const page = await fetchConversationDetail(id, { before, signal: request.signal });
      const current = get().sessions.get(id);
      if (request.signal.aborted || current?.history?.request !== request) return;
      const messages = page.messages.map(historyMessage);
      const knownIds = new Set(current.messages.map((message) => message.id));
      setSession(id, {
        ...current,
        messages: older ? [...messages.filter((message) => !knownIds.has(message.id)), ...current.messages] : messages,
        history: { nextCursor: page.nextCursor ?? null, status: 'ready' },
      });
    } catch {
      const current = get().sessions.get(id);
      if (request.signal.aborted || current?.history?.request !== request) return;
      setSession(id, {
        ...current,
        history: { nextCursor, status: older ? 'older-error' : 'load-error' },
      });
    }
  }

  function bindConversationId(
    key: SessionKey,
    id: string
  ): SessionKey {
    if (key === id) return key;
    const { activeKey, sessions, conversations } = get();
    const session = sessions.get(key);
    const destination = sessions.get(id);
    if (!session || destination?.generation) return key;

    destination?.history?.request?.abort();
    const next = new Map(sessions);
    next.delete(key);
    next.set(id, cancelHistory(session));
    const nextConversations = conversations.some((conversation) => conversation.id === key)
      ? conversations.some((conversation) => conversation.id === id)
        ? conversations.filter((conversation) => conversation.id !== key)
        : conversations.map((conversation) => conversation.id === key ? { ...conversation, id } : conversation)
      : conversations;
    set({ sessions: next, activeKey: activeKey === key ? id : activeKey, conversations: nextConversations });
    return id;
  }

  return {
    activeKey: null,
    sessions: new Map(),
    conversations: [],

    refreshConversations: async () => {
      const revision = ++listRevision;
      try {
        const data = await fetchConversations(1, sidebarPageSize);
        if (revision === listRevision) set({ conversations: data.conversations || [] });
      } catch {
        // 侧栏刷新失败时保留已有列表。
      }
    },

    reset: () => selectSession(null),

    loadConversation: async (id) => {
      selectSession(id);
      const session = get().sessions.get(id);
      if (session && session.history?.status !== 'load-error') return;
      await requestHistory(id, { messages: [], fromHistory: true });
    },

    loadOlderMessages: async () => {
      const { activeKey, sessions } = get();
      if (typeof activeKey !== 'string') return;
      const session = sessions.get(activeKey);
      if (!session?.history?.nextCursor || session.history.request) return;
      await requestHistory(activeKey, session, session.history.nextCursor);
    },

    deleteConversation: async (id) => {
      const account = accountRevision;
      await deleteConversationApi(id);
      if (account !== accountRevision) return;
      // 使删除前发出的列表请求失效。
      listRevision++;
      const { activeKey, sessions, conversations } = get();
      const session = sessions.get(id);
      session?.history?.request?.abort();
      session?.generation?.abort();
      const next = new Map(sessions);
      next.delete(id);
      set({
        activeKey: activeKey === id ? null : activeKey,
        sessions: next,
        conversations: conversations.filter((conversation) => conversation.id !== id),
      });
    },

    stopGenerating: () => {
      const { activeKey, sessions } = get();
      if (activeKey !== null) sessions.get(activeKey)?.generation?.abort();
    },

    sendMessage: async (payload) => {
      const { activeKey, sessions } = get();
      let key = activeKey ?? Symbol();
      const current = sessions.get(key);
      if (current?.generation || current?.history?.status === 'loading' || current?.history?.status === 'load-error') return;

      const prompt = payload.text.trim();
      if (!prompt && !payload.attachment) return;
      const isReference = Boolean(payload.referenceWorkId);
      const mode = isReference ? 'adjust' : payload.mode || 'new';
      const { user } = useAuthStore.getState();
      const { accountId, profiles } = useModelsStore.getState();
      const profile = user && accountId === String(user.id) && (payload.modelProfileId
        ? profiles.find((item) => item.id === payload.modelProfileId)
        : preferredModel(profiles));
      if (!profile) {
        useUIStore.getState().showToast('error', '请在模型管理中配置自己的 API Key 后再生成。');
        return;
      }

      const controller = new AbortController();
      const aiMessageId = crypto.randomUUID();
      const messages: ChatMessage[] = [...(current?.messages ?? []), {
        id: crypto.randomUUID(),
        type: 'user',
        content: prompt,
        attachment: payload.attachment,
        time: Date.now(),
        reference: isReference
          ? { workId: payload.referenceWorkId!, title: payload.referenceTitle || '' }
          : undefined,
      }, { id: aiMessageId, type: 'ai', content: '', time: Date.now() }];
      set({
        activeKey: key,
        sessions: new Map(sessions).set(key, { ...current, fromHistory: false, messages, generation: controller }),
      });

      const getSession = () => {
        const session = get().sessions.get(key);
        return session?.generation === controller ? session : undefined;
      };
      const updateReply = (update: (message: ChatMessage) => ChatMessage) => {
        const session = getSession();
        if (!session) return;
        setSession(key, {
          ...session,
          messages: session.messages.map((message) => message.id === aiMessageId ? update(message) : message),
        });
      };
      const appendReplyText = (text: string) => {
        if (text) updateReply((message) => ({ ...message, content: message.content + text }));
      };
      const textBuffer = createReplyTextBuffer(appendReplyText, controller.signal);

      try {
        let id: string;
        if (typeof key === 'string') {
          id = key;
        } else {
          const title = (isReference ? `引用：${payload.referenceTitle || ''}` : prompt).slice(0, 50);
          let createdConversation: Conversation | undefined;
          try {
            const created = await createConversationApi(title, controller.signal);
            id = created.conversationId;
            createdConversation = { id, title, createdAt: new Date().toISOString() };
          } catch (error) {
            if (controller.signal.aborted) throw error;
            id = Date.now().toString();
          }
          controller.signal.throwIfAborted();
          key = bindConversationId(key, id);
          if (createdConversation) {
            const { conversations } = get();
            if (!conversations.some((conversation) => conversation.id === id)) {
              // 会话创建成功后立即显示，避免等待列表刷新才出现生成状态。
              listRevision++;
              set({ conversations: [createdConversation, ...conversations].slice(0, sidebarPageSize) });
            }
          } else {
            void get().refreshConversations();
          }
        }

        for await (const event of streamChat({
          message: prompt,
          conversationId: id,
          mode,
          attachmentId: payload.attachment?.id,
          refreshImageDescription: payload.refreshImageDescription || undefined,
          modelProfileId: profile.id,
          referenceWorkId: isReference ? payload.referenceWorkId : undefined,
        }, controller.signal)) {
          if (!getSession()) return;
          switch (event.type) {
            case 'conversation':
              key = bindConversationId(key, event.conversationId);
              break;
            case 'text':
              textBuffer.append(event.text);
              break;
            case 'work':
              updateReply((message) => ({
                ...message,
                savedWork: { id: event.workId, title: payload.referenceTitle || '引用调整的作品', isPublic: false },
              }));
              break;
          }
        }

        controller.signal.throwIfAborted();
        appendReplyText(textBuffer.take());
      } catch (error) {
        if (!getSession()) return;
        const stopped = controller.signal.aborted;
        const text = textBuffer.take();
        const failure = stopped ? null : chatErrorMessage(error);
        if (failure !== null) {
          console.error('[chat] AI 服务请求失败', error);
          if (get().activeKey === key) useUIStore.getState().showToast('error', failure);
        }
        updateReply((message) => ({
          ...message,
          failed: !stopped,
          content: failure ?? (message.content + text || '（已停止生成）'),
        }));
      } finally {
        textBuffer.take();
        const session = getSession();
        if (session) {
          const { activeKey, sessions } = get();
          const next = new Map(sessions);
          if (typeof key === 'symbol' && activeKey !== key) next.delete(key);
          else next.set(key, { ...session, generation: undefined });
          set({ sessions: next });
          void get().refreshConversations();
        }
      }
    },

    /** 引用生成的作品已保存为私有；用户确认后才公开，也可撤回。 */
    publishWork: async (
      workId,
      isPublic
    ) => {
      const account = accountRevision;
      await updateWork(workId, { isPublic });
      if (account !== accountRevision) return;
      const sessions = new Map(get().sessions);
      for (const [key, session] of sessions) {
        if (!session.messages.some((message) => message.savedWork?.id === workId)) continue;
        const messages = session.messages.map((message) => message.savedWork?.id === workId
          ? { ...message, savedWork: { ...message.savedWork, isPublic } }
          : message);
        sessions.set(key, { ...session, messages });
      }
      set({ sessions });
    },
  };
});

useAuthStore.subscribe((
  state,
  previous
) => {
  const loggedOut = previous.token && !state.token;
  const switchedAccount = previous.user && state.user && previous.user.id !== state.user.id;
  if (!loggedOut && !switchedAccount) return;

  accountRevision++;
  listRevision++;
  for (const session of useChatStore.getState().sessions.values()) {
    session.history?.request?.abort();
    session.generation?.abort();
  }
  useChatStore.setState({ activeKey: null, sessions: new Map(), conversations: [] });
});

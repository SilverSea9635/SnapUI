import { type ComponentProps, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { CodeSurface } from '@/components/Works/CodeSurface';
import { useUIStore } from '@/stores';
import { usePersonalModels } from '@/stores/models';
import { ChatSessionPanel } from './ChatSessionPanel';
import { ChatConversationSidebar } from './ChatConversationSidebar';
import { useActiveChatSession, useChatPage } from './useChat';
import type { ChatComposePayload, ChatRouteState, ReferenceContext } from './types';
import './ChatPage.css';

type ActiveChatSessionProps = Pick<ComponentProps<typeof ChatSessionPanel>, 'models' | 'onSendMessage' | 'onLastCodeChange' | 'onPublishWork'> & {
  conversationId: string | null;
  loadConversation: (id: string) => Promise<void>;
  reference: ReferenceContext | null;
};

function ActiveChatSession({ conversationId, loadConversation, reference, ...chatProps }: ActiveChatSessionProps) {
  const { messages, isSending, historyStatus, hasOlderMessages, loadOlderMessages, stopGenerating } = useActiveChatSession();
  const historyUnavailable = historyStatus === 'loading' || historyStatus === 'load-error';

  return (
    <ChatSessionPanel
      {...chatProps}
      messages={messages}
      sessionKey={conversationId || 'new'}
      history={{
        status: historyStatus,
        hasOlder: hasOlderMessages,
        loadOlder: loadOlderMessages,
        retry: () => { if (conversationId) void loadConversation(conversationId); },
      }}
      onStop={stopGenerating}
      disabled={isSending || historyUnavailable}
      isSending={isSending}
      referenceMode={Boolean(reference)}
      showStarterPrompts={!historyUnavailable}
      welcomeText={reference ? `调整《${reference.title}》` : '对话创作'}
      welcomeDescription={reference ? '写下要调整的布局、样式或交互。' : '描述组件的布局和交互，或上传一张参考图。'}
      inputPlaceholder={reference ? '需要调整哪些细节？' : '例如，做一个支持搜索和分页的订单列表。'}
    />
  );
}

/** 页面处理路由入口、作品引用上下文和布局，会话状态由 chatStore 管理。 */
function ChatPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const showToast = useUIStore((s) => s.showToast);
  const {
    conversations, conversationId, sendMessage, reset, loadConversation, deleteConversation, publishWork,
  } = useChatPage();
  const [sidebarOpen, setSidebarOpen] = useState(() => !window.matchMedia('(max-width: 768px)').matches);
  const [reference, setReference] = useState<ReferenceContext | null>(null);
  const [referenceCodeOpen, setReferenceCodeOpen] = useState(false);
  const state = location.state as ChatRouteState;
  const models = usePersonalModels();
  const hasModel = models.profiles.length > 0;

  // 统一消费首页需求、历史会话和作品引用入口。清理可避免 StrictMode 重复提交。
  useEffect(() => {
    if (!state) return;
    if ((state.prompt || state.attachment) && !hasModel) return;
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      navigate(location.pathname, { replace: true, state: null });
      if (state.reference) {
        reset();
        setReference(state.reference);
        setReferenceCodeOpen(false);
      } else if (state.prompt || state.attachment) {
        reset();
        setReference(null);
        setReferenceCodeOpen(false);
        void sendMessage({ text: state.prompt ?? '', attachment: state.attachment });
      } else if (state.conversationId) {
        setReference(null);
        setReferenceCodeOpen(false);
        void loadConversation(state.conversationId);
      }
    });
    return () => { cancelled = true; };
  }, [state, hasModel, navigate, location.pathname, reset, sendMessage, loadConversation]);

  const handleNewChat = () => {
    if (window.matchMedia('(max-width: 768px)').matches) setSidebarOpen(false);
    if (state?.prompt || state?.attachment) navigate(location.pathname, { replace: true, state: null });
    reset();
    setReference(null);
    setReferenceCodeOpen(false);
  };

  const handleSelectConvo = (id: string) => {
    if (window.matchMedia('(max-width: 768px)').matches) setSidebarOpen(false);
    if (id === conversationId) return;
    if (state?.prompt || state?.attachment) navigate(location.pathname, { replace: true, state: null });
    setReference(null);
    setReferenceCodeOpen(false);
    void loadConversation(id);
  };

  const handleSendMessage = (payload: ChatComposePayload) => {
    void sendMessage({
      ...payload,
      referenceWorkId: reference?.workId,
      referenceTitle: reference?.title,
    });
  };

  const handleDeleteConversation = async (id: string) => {
    try {
      await deleteConversation(id);
    } catch {
      showToast('error', '删除对话失败，请稍后重试');
    }
  };

  // 引用组件产生新代码后，结束引用提示；来源仍保存在这轮用户消息上。
  const handleLastCodeChange = (code: string | null) => {
    if (reference && code && code.trim() !== reference.code.trim()) {
      setReference(null);
      setReferenceCodeOpen(false);
    }
  };

  const handlePublishWork = async (
    workId: number,
    isPublic: boolean
  ) => {
    try {
      await publishWork(workId, isPublic);
      showToast('success', isPublic ? '已发布到作品广场' : '已撤回，改为仅自己可见');
    } catch {
      showToast('error', isPublic ? '发布失败，请稍后重试' : '撤回失败，请稍后重试');
    }
  };

  return (
    <div className="chat-page">
      <ChatConversationSidebar
        conversations={conversations}
        conversationId={conversationId}
        sidebarOpen={sidebarOpen}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConvo}
        onDeleteConversation={handleDeleteConversation}
      />
      {/* ─── Sidebar Toggle ─── */}
      <button
        className="chat-sidebar-toggle"
        onClick={() => setSidebarOpen((v) => !v)}
        type="button"
        aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
        aria-expanded={sidebarOpen}
        aria-controls="chat-sidebar"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
        >
          <polyline points={sidebarOpen ? '15 18 9 12 15 6' : '9 18 15 12 9 6'} />
        </svg>
        <span>对话列表</span>
      </button>

      {/* ─── Main ChatSessionPanel ─── */}
      <main className="chat-main">
        {reference ? (
          <>
            <div className="chat-reference">
              <span
                className="chat-reference__mark"
                aria-hidden="true"
              >↳
              </span>
              <span className="chat-reference__body">
                <span className="chat-reference__title">正在引用 {reference.author}《{reference.title}》</span>
                <span className="chat-reference__hint">
                  调整后的组件会保存到你的作品中。
                </span>
              </span>
              <button
                className="chat-reference__toggle"
                onClick={() => setReferenceCodeOpen((v) => !v)}
                type="button"
              >
                {referenceCodeOpen ? '收起源码' : '看源码'}
              </button>
              <button
                className="chat-reference__close"
                onClick={() => { setReference(null); setReferenceCodeOpen(false); }}
                type="button"
                aria-label="取消引用"
                title="取消引用"
              >
                ×
              </button>
            </div>
            {referenceCodeOpen ? (
              <div className="chat-reference__code">
                <CodeSurface
                  code={reference.code}
                  maxHeight={260}
                />
              </div>
            ) : null}
          </>
        ) : null}

        <ActiveChatSession
          conversationId={conversationId}
          loadConversation={loadConversation}
          reference={reference}
          models={models}
          onSendMessage={handleSendMessage}
          onLastCodeChange={handleLastCodeChange}
          onPublishWork={handlePublishWork}
        />
      </main>
    </div>
  );
}

export default ChatPage;

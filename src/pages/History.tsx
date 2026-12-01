import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fetchConversations } from '@/api/chat.ts';
import { useChatStore } from '@/chat/chatStore';
import { useUIStore } from '@/stores';
import { formatDateTime } from '@/utils/works';
import './History.css';

type ConversationItem = {
  id: string;
  title: string;
  createdAt: string;
};

function History() {
  const navigate = useNavigate();
  const showToast = useUIStore((s) => s.showToast);
  const deleteConversation = useChatStore((s) => s.deleteConversation);

  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const pageSize = 20;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(false);
    fetchConversations(page, pageSize, controller.signal)
      .then((data) => {
        if (controller.signal.aborted) return;
        setConversations(data.conversations || []);
        setTotal(data.total || 0);
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        setFailed(true);
        showToast('error', '对话历史加载失败');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [page, reloadNonce, showToast]);

  const totalPages = Math.ceil(total / pageSize);

  const handleDelete = async (convo: ConversationItem) => {
    if (deletingId || !window.confirm(`删除对话「${convo.title || '新对话'}」？此操作无法撤销。`)) return;
    setDeletingId(convo.id);
    try {
      await deleteConversation(convo.id);
      if (page > 1 && conversations.length === 1) setPage(page - 1);
      else setReloadNonce((n) => n + 1);
      showToast('success', '对话已删除');
    } catch {
      showToast('error', '对话删除失败，请重试');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <main className="history-page">
      <div className="history-container button-group-container">
        <button
          className="history-back"
          onClick={() => navigate(-1)}
          type="button"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <line
              x1="19"
              y1="12"
              x2="5"
              y2="12"
            />
            <polyline points="12 19 5 12 12 5" />
          </svg>
          返回
        </button>
        <header className="history-header">
          <h1 className="history-title">对话历史</h1>
          {!loading && !failed && <span className="history-count">{total} 条对话</span>}
        </header>

        {loading ? (
          <p role="status">正在读取对话…</p>
        ) : failed ? (
          <button
            className="retry-button"
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
          >重新加载对话
          </button>
        ) : conversations.length === 0 ? (
          <div className="history-empty">
            <p>暂无对话记录</p>
            <Link
              className="history-empty-btn"
              to="/chat"
            >
              开始新对话
            </Link>
          </div>
        ) : (
          <>
            <ul className="history-list">
              {conversations.map((convo) => (
                <li
                  key={convo.id}
                  className="history-row"
                >
                  <Link
                    className="history-row__link"
                    to="/chat"
                    state={{ conversationId: convo.id }}
                  >
                    <span>{convo.title || '新对话'}</span>
                    <time dateTime={convo.createdAt}>{formatDateTime(convo.createdAt)}</time>
                  </Link>
                  <button
                    className="history-row__delete"
                    onClick={() => void handleDelete(convo)}
                    disabled={deletingId !== null}
                    type="button"
                    aria-label={`删除对话「${convo.title || '新对话'}」`}
                    title="删除对话"
                  >
                    <svg
                      width="16"
                      height="16"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.5"
                      strokeLinecap="round"
                    >
                      <polyline points="3 6 5 6 21 6" />
                      <path d="M19 6v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>

            {totalPages > 1 && (
              <div className="history-pagination button-group">
                <button
                  className="history-page-btn"
                  disabled={page <= 1 || deletingId !== null}
                  onClick={() => setPage(page - 1)}
                  type="button"
                >
                  上一页
                </button>
                <span className="history-page-info">{page} / {totalPages}</span>
                <button
                  className="history-page-btn"
                  disabled={page >= totalPages || deletingId !== null}
                  onClick={() => setPage(page + 1)}
                  type="button"
                >
                  下一页
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}

export default History;

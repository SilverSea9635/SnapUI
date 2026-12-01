import { memo, type UIEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import { Link } from 'react-router-dom';
import remarkGfm from 'remark-gfm';
import { UserAvatar } from '@/components/UserAvatar';
import { LivePreview } from '@/components/Preview/LivePreview';
import type { ImageAttachment } from '@/api/attachments';
import { useAuthStore } from '@/stores';
import { ChatAttachmentImage } from './ChatAttachmentImage';
import { ChatWorkPublisher } from './ChatWorkPublisher';
import { ChatSourceCodeModal } from './ChatSourceCodeModal';
import { ChatFullscreenPreviewModal } from './ChatFullscreenPreviewModal';
import { formatTime, parseChatReply } from './chatUtils';
import type { ChatHistoryControls, ChatMessage } from './types';

type ChatMessageListProps = {
  messages: ChatMessage[];
  history: ChatHistoryControls;
  disabled: boolean;
  isSending: boolean;
  active: boolean;
  welcomeText: string;
  welcomeDescription: string;
  referenceMode: boolean;
  hasLastCode: boolean;
  imageUploading: boolean;
  onSelectImage: (attachment: ImageAttachment) => void;
  onPublishWork?: (
    workId: number,
    isPublic: boolean
  ) => void;
};

const markdownPlugins = [remarkGfm];
const ChatReplyMarkdown = memo(function ChatReplyMarkdown({ markdown }: { markdown: string }) {
  return (
    <div className="chat__markdown">
      <Markdown remarkPlugins={markdownPlugins}>{markdown}</Markdown>
    </div>
  );
});

function getVisibleMessage(node: HTMLDivElement) {
  const top = node.getBoundingClientRect().top;
  for (const message of node.querySelectorAll('.chat__message')) {
    const rect = message.getBoundingClientRect();
    if (rect.bottom > top) return { message, offset: rect.top - top };
  }
  return null;
}

/** 消息展示、历史截图入口与代码预览；输入草稿由 ChatSessionPanel 管理。 */
export function ChatMessageList({
  messages, history, disabled, isSending, active, welcomeText, welcomeDescription,
  referenceMode, hasLastCode, imageUploading, onSelectImage, onPublishWork,
}: ChatMessageListProps) {
  const user = useAuthStore((s) => s.user);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [canScroll, setCanScroll] = useState(false);
  const [viewingCode, setViewingCode] = useState<string | null>(null);
  const [fullscreenCode, setFullscreenCode] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | number | null>(null);
  const streamingReply = isSending ? messages.at(-1) : undefined;
  const position = useRef({ top: 0, followLatest: true, lastId: undefined as ChatMessage['id'] | undefined });
  const olderAnchor = useRef<ReturnType<typeof getVisibleMessage>>(null);

  useLayoutEffect(() => {
    const node = messagesRef.current;
    if (!node) return;
    const anchor = olderAnchor.current;
    const lastId = messages.at(-1)?.id;
    if (anchor && history.status !== 'loading-older') {
      if (history.status === 'ready' && node.contains(anchor.message)) {
        const offset = anchor.message.getBoundingClientRect().top - node.getBoundingClientRect().top;
        node.scrollTop += offset - anchor.offset;
      }
      olderAnchor.current = null;
    } else if (position.current.lastId !== lastId || (isSending && position.current.followLatest)) {
      node.scrollTop = node.scrollHeight;
    }
    position.current.lastId = lastId;
    position.current.top = node.scrollTop;
  }, [history.status, isSending, messages]);

  useEffect(() => {
    const node = messagesRef.current;
    if (!node) {
      return;
    }

    const handleScroll = () => {
      setShowScrollTop(node.scrollTop > 20);
      setCanScroll(node.scrollHeight > node.clientHeight + 1);
    };

    handleScroll();
    node.addEventListener('scroll', handleScroll);
    const observer = new ResizeObserver(() => {
      if (position.current.followLatest && !olderAnchor.current) {
        node.scrollTop = node.scrollHeight;
        position.current.top = node.scrollTop;
      }
      handleScroll();
    });
    observer.observe(node);
    for (const item of node.children) observer.observe(item);

    return () => {
      observer.disconnect();
      node.removeEventListener('scroll', handleScroll);
    };
  }, [messages.length]);

  const loadOlder = () => {
    const node = messagesRef.current;
    if (!node || !history.hasOlder || history.status === 'loading-older') return;
    olderAnchor.current = getVisibleMessage(node);
    void history.loadOlder();
  };

  const trackScroll = (event: UIEvent<HTMLDivElement>) => {
    const node = event.currentTarget;
    const { scrollTop, scrollHeight, clientHeight } = node;
    const movedUp = scrollTop < position.current.top;
    position.current.top = scrollTop;
    position.current.followLatest = scrollHeight - clientHeight - scrollTop <= 64;
    if (history.status === 'loading-older') {
      olderAnchor.current = getVisibleMessage(node);
    } else if (movedUp && scrollTop <= 80 && history.status === 'ready') {
      loadOlder();
    }
  };

  const scrollToTop = () => {
    messagesRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const scrollToBottom = () => {
    const node = messagesRef.current;
    if (!node) {
      return;
    }

    node.scrollTo({ top: node.scrollHeight, behavior: 'smooth' });
  };

  const handleCopy = (
    code: string,
    id: string | number
  ) => {
    navigator.clipboard.writeText(code).then(() => {
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    });
  };

  return (
    <>
      <div
        className={`chat__messages${active ? '' : ' chat__messages--hidden'}`}
        ref={messagesRef}
        onScroll={trackScroll}
        role="region"
        aria-label="对话消息"
        tabIndex={0}
      >
        {history.hasOlder && (
          <div className="chat__history-control">
            {history.status === 'loading-older' ? (
              <span role="status">正在加载更早的消息…</span>
            ) : (
              <button
                className="retry-button"
                type="button"
                onClick={loadOlder}
              >
                {history.status === 'older-error' ? '加载失败，重试' : '加载更早的消息'}
              </button>
            )}
          </div>
        )}
        {history.status === 'loading' ? (
          <div
            className="chat__history-control"
            role="status"
          >
            正在加载会话消息…
          </div>
        ) : history.status === 'load-error' ? (
          <div className="chat__history-control">
            <button
              className="retry-button"
              type="button"
              onClick={history.retry}
            >
              会话加载失败，重试
            </button>
          </div>
        ) : messages.length === 0 ? (
          <div className="chat__welcome">
            <h1 className="chat__welcome-title">{welcomeText}</h1>
            {welcomeDescription && <p className="chat__welcome-description">{welcomeDescription}</p>}
          </div>
        ) : (
          messages.map((message) => {
            let reply = null;
            if (message.type === 'ai' && !message.failed) {
              // 结束后再提取源码，避免生成中的预览编译阻塞后续文本更新。
              reply = message === streamingReply
                ? { code: null, markdown: message.content }
                : parseChatReply(message);
            }
            const jsx = reply?.code;
            return (
              <article
                className={`chat__message chat__message--${message.type} button-group-container`}
                key={message.id}
              >
                <div
                  className="chat__avatar"
                  aria-hidden="true"
                >
                  {message.type === 'user' ? (
                    <UserAvatar
                      avatar={user?.avatar}
                      nickname={user?.nickname}
                    />
                  ) : (
                    <span className="chat__brand-mark" />
                  )}
                </div>
                <div className="chat__bubble">
                  {message.reference ? (
                    <Link
                      className="chat__reference-chip"
                      to={`/works/${message.reference.workId}`}
                    >
                      <span aria-hidden="true">↳</span>
                      引用自《{message.reference.title || '未命名作品'}》
                    </Link>
                  ) : null}
                  {message.attachment ? (
                    <div className="chat__image-block">
                      <ChatAttachmentImage
                        attachment={message.attachment}
                        className="chat__message-image"
                      />
                      <button
                        className="chat__code-btn"
                        type="button"
                        disabled={disabled || imageUploading}
                        onClick={() => {
                          onSelectImage(message.attachment!);
                        }}
                      >{hasLastCode || referenceMode ? '用于调整' : '使用这张截图'}
                      </button>
                    </div>
                  ) : message.imageUnavailable ?
                    <p className="chat__image-unavailable">旧截图未保存原图，需要重新上传</p> : null}
                  {jsx ? (
                    <>
                      <div className="chat__preview-container">
                        <LivePreview code={jsx} />
                      </div>
                      <div className="chat__code-actions button-group">
                        <button
                          className="chat__code-btn"
                          onClick={() => setFullscreenCode(jsx)}
                          type="button"
                        >
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <polyline points="15 3 21 3 21 9" />
                            <polyline points="9 21 3 21 3 15" />
                            <line
                              x1="21"
                              y1="3"
                              x2="14"
                              y2="10"
                            />
                            <line
                              x1="3"
                              y1="21"
                              x2="10"
                              y2="14"
                            />
                          </svg>
                          <span>全屏预览</span>
                        </button>
                        <button
                          className="chat__code-btn"
                          onClick={() => setViewingCode(jsx)}
                          type="button"
                        >
                          <svg
                            width="14"
                            height="14"
                            viewBox="0 0 24 24"
                            fill="none"
                            stroke="currentColor"
                            strokeWidth="2"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          >
                            <path d="M16 18l6-6-6-6" />
                            <path d="M8 6l-6 6 6 6" />
                          </svg>
                          <span>查看源码</span>
                        </button>
                        <button
                          className="chat__code-btn"
                          onClick={() => handleCopy(jsx, message.id)}
                          type="button"
                        >
                          {copiedId === message.id ? (
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M20 6L9 17l-5-5" />
                            </svg>
                          ) : (
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <rect
                                x="9"
                                y="9"
                                width="13"
                                height="13"
                                rx="2"
                                ry="2"
                              />
                              <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
                            </svg>
                          )}
                          <span>{copiedId === message.id ? '已复制' : '复制代码'}</span>
                        </button>
                        {message.savedWork ? (
                          <button
                            className={`chat__code-btn chat__code-btn--publish${message.savedWork.isPublic ? ' is-published' : ''}`}
                            onClick={() => onPublishWork?.(message.savedWork!.id, !message.savedWork!.isPublic)}
                            type="button"
                          >
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            >
                              <path d="M12 19V5" />
                              <path d="M5 12l7-7 7 7" />
                            </svg>
                            <span>{message.savedWork.isPublic ? '已发布 · 撤回' : '发布到广场'}</span>
                          </button>
                        ) : <ChatWorkPublisher
                          code={jsx}
                          messageId={message.id}
                          disabled={isSending}
                            />}
                      </div>
                    </>
                  ) : null}
                  {reply?.markdown.trim() ? (
                    <ChatReplyMarkdown markdown={reply.markdown} />
                  ) : !reply && message.content ? (
                    <p className="chat__text">{message.content}</p>
                  ) : reply && !jsx && isSending ? (
                    <div className="chat__typing">
                      <span className="chat__typing-dot" />
                      <span className="chat__typing-dot" />
                      <span className="chat__typing-dot" />
                    </div>
                  ) : null}

                  {message.savedWork ? (
                    <div className={`chat__saved-work${message.savedWork.isPublic ? ' is-published' : ''}`}>
                      <span
                        className="chat__saved-work__mark"
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                      <span className="chat__saved-work__text">
                        {message.savedWork.isPublic
                          ? `《${message.savedWork.title}》已发布到作品广场`
                          : `《${message.savedWork.title}》已记入你的作品（仅自己可见）`}
                      </span>
                      <div className="button-group">
                        <Link
                          className="chat__saved-work__link"
                          to={`/works/${message.savedWork.id}`}
                        >
                          查看
                        </Link>
                        {!message.savedWork.isPublic ? (
                          <button
                            className="chat__saved-work__publish"
                            onClick={() => onPublishWork?.(message.savedWork!.id, true)}
                            type="button"
                          >
                            确认发布
                          </button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}

                  <time className="chat__time">{formatTime(message.time)}</time>
                </div>
              </article>
            );
          })
        )}
      </div>

      {active && canScroll && messages.length > 0 && (
        <button
          className="chat__scroll-button"
          onClick={showScrollTop ? scrollToTop : scrollToBottom}
          aria-label={showScrollTop ? '回到对话顶部' : '跳到最新消息'}
          type="button"
        >
          {showScrollTop ? '↑' : '↓'}
        </button>
      )}

      {viewingCode !== null && (
        <ChatSourceCodeModal
          code={viewingCode}
          copied={copiedId === 'modal'}
          onCopy={(code) => handleCopy(code, 'modal')}
          onClose={() => setViewingCode(null)}
        />
      )}

      {fullscreenCode !== null && (
        <ChatFullscreenPreviewModal
          code={fullscreenCode}
          copied={copiedId === 'fullscreen'}
          onCopy={(code) => handleCopy(code, 'fullscreen')}
          onClose={() => setFullscreenCode(null)}
        />
      )}
    </>
  );
}

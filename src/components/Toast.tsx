import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useUIStore } from '@/stores/ui';
import './Toast.css';

const iconPaths = {
  error: 'M7.5 2h9L22 7.5v9L16.5 22h-9L2 16.5v-9ZM12 7v6m0 3v.2',
  warning: 'M10.4 4.3a1.85 1.85 0 0 1 3.2 0l8 14a1.85 1.85 0 0 1-1.6 2.8H4a1.85 1.85 0 0 1-1.6-2.8ZM12 9v4m0 3v.2',
  success: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 1 0 0-19Zm-4.4 9.5 2.9 2.9 5.9-6',
  info: 'M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19ZM12 11v5m0-8v.2',
};

function Toast() {
  const toasts = useUIStore((state) => state.toasts);
  const hideToast = useUIStore((state) => state.hideToast);
  const [container, setContainer] = useState<Element>(document.body);

  useEffect(() => {
    // 原生模态框和全屏元素需要在各自的浏览器顶层显示消息。
    let host: Element | undefined;
    function updateContainer() {
      const dialog = Array.from(document.querySelectorAll('dialog:modal')).at(-1);
      const nextHost = dialog ?? document.fullscreenElement ?? document.body;
      if (host === nextHost) return;
      host = nextHost;
      setContainer(nextHost);
    }

    const observer = new MutationObserver((records) => {
      if (!host?.isConnected || records.some((record) => (
        record.type === 'attributes' && record.target instanceof HTMLDialogElement
      ))) updateContainer();
    });
    observer.observe(document.body, { childList: true, subtree: true, attributeFilter: ['open'] });
    document.addEventListener('fullscreenchange', updateContainer);
    updateContainer();
    return () => {
      observer.disconnect();
      document.removeEventListener('fullscreenchange', updateContainer);
    };
  }, []);

  return createPortal(
    <section
      className="toast-stack"
      aria-label="消息通知"
    >
      {toasts.map(({ id, type, message }) => (
        <div
          className={`toast toast--${type}`}
          key={id}
        >
          <svg
            className="toast__icon"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d={iconPaths[type]} />
          </svg>
          <span
            className="toast__message"
            role={type === 'error' || type === 'warning' ? 'alert' : 'status'}
            aria-atomic="true"
          >
            {message}
          </span>
          <button
            className="toast__close"
            type="button"
            aria-label="关闭消息"
            onClick={() => hideToast(id)}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <path d="m4 4 8 8m0-8-8 8" />
            </svg>
          </button>
        </div>
      ))}
    </section>,
    container,
  );
}

export default Toast;

import { create } from 'zustand';

type Theme = 'light' | 'dark';

interface Toast {
  id: number;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface UIState {
  theme: Theme;
  toasts: Toast[];

  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  showToast: (
    type: Toast['type'],
    message: string,
    duration?: number
  ) => void;
  hideToast: (id: number) => void;
}

function getInitialTheme(): Theme {
  const stored = localStorage.getItem('snapui-theme');
  if (stored === 'light' || stored === 'dark') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme: Theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('snapui-theme', theme);
}

let toastId = 0;
const maxToasts = 4;

export const useUIStore = create<UIState>((
  set,
  get
) => ({
  theme: getInitialTheme(),
  toasts: [],

  toggleTheme: () => {
    set((state) => {
      const next = state.theme === 'light' ? 'dark' : 'light';
      applyTheme(next);
      return { theme: next };
    });
  },

  setTheme: (theme) => {
    applyTheme(theme);
    set({ theme });
  },

  showToast: (
    type,
    message,
    duration
  ) => {
    const { toasts, hideToast } = get();
    if (!message.trim() || toasts.some((toast) => toast.type === type && toast.message === message)) return;
    const id = ++toastId;
    set({ toasts: [...toasts, { id, type, message }].slice(-maxToasts) });
    const timeout = duration ?? (type === 'error' || type === 'warning' ? 7000 : 4500);
    setTimeout(() => hideToast(id), timeout);
  },

  hideToast: (id) => set((state) => {
    if (!state.toasts.some((toast) => toast.id === id)) return state;
    return { toasts: state.toasts.filter((toast) => toast.id !== id) };
  }),
}));

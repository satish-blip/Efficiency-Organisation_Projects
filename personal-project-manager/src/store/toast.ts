/** Lightweight toast notifications. */
import { createStore, useStore } from './createStore';
import { uid } from '@/lib/utils';

export interface Toast {
  id: string;
  title: string;
  description?: string;
  tone: 'default' | 'success' | 'error';
  action?: { label: string; onClick: () => void };
}

const store = createStore<{ toasts: Toast[] }>({ toasts: [] });

export function toast(title: string, opts: Omit<Partial<Toast>, 'id' | 'title'> = {}): void {
  const t: Toast = { id: uid(), title, tone: 'default', ...opts };
  store.set((s) => ({ toasts: [...s.toasts.slice(-3), t] }));
  setTimeout(() => dismissToast(t.id), 4500);
}

export function dismissToast(id: string): void {
  store.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
}

export const useToasts = () => useStore(store, (s) => s.toasts);

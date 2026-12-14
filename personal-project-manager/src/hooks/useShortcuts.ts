/**
 * Global keyboard shortcuts.
 *
 *  Ctrl/⌘ K   command palette          N / Q   quick add task
 *  /          search (palette)          ?       shortcut help
 *  [          collapse sidebar          F       focus mode
 *  Shift D    toggle dark mode          G then D/P/T/C/L/O/N/R/A/S  go to a page
 */
import { useEffect } from 'react';
import { navigate, type RouteName } from './useRoute';
import { openQuickAdd, uiStore } from '@/store/ui';
import { applyTheme, getSettings, updateSettings } from '@/store/settings';

export const GOTO_KEYS: Record<string, RouteName> = {
  d: 'dashboard',
  i: 'briefing',
  y: 'day',
  p: 'projects',
  t: 'tasks',
  b: 'board',
  c: 'calendar',
  l: 'timeline',
  o: 'goals',
  n: 'notes',
  r: 'reports',
  a: 'analytics',
  f: 'focus',
  s: 'settings',
};

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

export function toggleTheme(): void {
  const dark = document.documentElement.classList.contains('dark');
  const theme = dark ? 'light' : 'dark';
  updateSettings({ theme });
  applyTheme(theme);
}

export function useGlobalShortcuts(): void {
  useEffect(() => {
    let pendingG = 0;
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        uiStore.set((s) => ({ paletteOpen: !s.paletteOpen }));
        return;
      }
      if (isTyping(e.target) || mod || e.altKey) return;
      const st = uiStore.get();
      if (st.paletteOpen || st.taskDialog || st.projectDialog || st.goalDialog || st.quickAddOpen) return;
      if (document.querySelector('[role="dialog"]')) return;
      const key = e.key.toLowerCase();
      if (Date.now() - pendingG < 1200 && GOTO_KEYS[key]) {
        e.preventDefault();
        pendingG = 0;
        navigate(GOTO_KEYS[key]);
        return;
      }
      if (key === 'g') {
        pendingG = Date.now();
        return;
      }
      if (key === 'n' || key === 'q') {
        e.preventDefault();
        openQuickAdd();
      } else if (key === '/') {
        e.preventDefault();
        uiStore.set({ paletteOpen: true });
      } else if (e.key === '?') {
        e.preventDefault();
        uiStore.set({ shortcutsOpen: true });
      } else if (key === '[') {
        updateSettings({ sidebarCollapsed: !getSettings().sidebarCollapsed });
      } else if (key === 'f') {
        navigate('focus');
      } else if (e.shiftKey && key === 'd') {
        toggleTheme();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

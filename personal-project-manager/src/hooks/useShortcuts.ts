/**
 * Global keyboard shortcuts.
 *
 *  Ctrl/⌘ K        command palette          N / Q      quick add task
 *  /               search (palette)         ?          shortcut help
 *  [               collapse sidebar         F          focus mode
 *  Shift D         toggle dark mode         Alt M      Minimalistic Mode
 *  Ctrl/⌘ Z        undo                     Ctrl/⌘ Y   redo (also ⇧⌘Z)
 *  Ctrl/⌘ C        copy task / project      Ctrl/⌘ V   paste copy
 *  Ctrl/⌘ S        snapshot now             G + key    go to a page
 *  Ctrl/⌘ alone    show every button's shortcut (components/command/KeyHints.tsx)
 */
import { useEffect } from 'react';
import { navigate, type RouteName } from './useRoute';
import { openQuickAdd, setFullscreenMode, setNoteFullscreen, toggleFullscreenMode, uiStore } from '@/store/ui';
import { applyTheme, getSettings, updateSettings } from '@/store/settings';
import { readMinimal, setMinimal } from '@/lib/minimalMode';
import { toast } from '@/store/toast';
import { redoLast, undoLast } from '@/store/history';
import { isConfirmOpen } from '@/store/confirm';
import { copyActiveItem, pasteClipboardItem } from '@/store/clipboard';
import { exportBackup, writeSnapshot } from '@/db/backup';
import { writeNativeBackup } from '@/lib/desktop';
import { writeFolderBackup } from '@/lib/folderBackup';
import { shortcutText } from '@/lib/utils';

export const GOTO_KEYS: Record<string, RouteName> = {
  d: 'dashboard',
  i: 'briefing',
  e: 'shutdown',
  y: 'today',
  u: 'routines',
  b: 'planner',
  p: 'projects',
  t: 'tasks',
  c: 'calendar',
  l: 'timeline',
  o: 'goals',
  n: 'notes',
  r: 'review',
  f: 'focus',
  s: 'settings',
  h: 'help',
  m: 'team',
  w: 'wellness',
  x: 'flowcharts',
  v: 'passwords',
};

export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el) return false;
  return el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName);
}

function hasTextSelection(): boolean {
  const sel = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
  return !!sel && sel.trim().length > 0;
}

function notifyShortcut(title: string, description?: string, tone: 'default' | 'success' | 'error' = 'default'): void {
  if (!getSettings().shortcutToasts) return;
  toast(title, { description, tone, duration: 2400 });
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
      const lower = e.key.toLowerCase();
      const typing = isTyping(e.target);

      // Ctrl/Cmd + S: snapshot current state (always prevent browser "Save page")
      if (mod && !e.altKey && lower === 's') {
        e.preventDefault();
        void (async () => {
          const backup = await exportBackup();
          const json = JSON.stringify(backup);
          await Promise.all([
            writeSnapshot(true, { backup, json }),
            writeNativeBackup(json),
            writeFolderBackup(backup),
          ]);
          notifyShortcut('Snapshot saved', `${backup.projects.length} projects · ${backup.tasks.length} tasks (${shortcutText('S')})`, 'success');
        })();
        return;
      }

      // A "Delete this?" warning is waiting: nothing behind it may change.
      if (isConfirmOpen()) return;

      if (mod && !e.altKey && lower === 'k') {
        e.preventDefault();
        const opening = !uiStore.get().paletteOpen;
        uiStore.set({ paletteOpen: opening });
        if (opening) notifyShortcut('Command palette', shortcutText('K'));
        return;
      }

      // Universal Ctrl/⌘ + Z, Y, C, V inside standard text inputs (including Ctrl+Z/Y/C/V and ⌘Y on macOS).
      if (typing && mod && !e.altKey) {
        const isMac = typeof navigator !== 'undefined' && /Mac/.test(navigator.platform);
        if (isMac && e.metaKey && !e.ctrlKey && !e.shiftKey && lower === 'y') {
          e.preventDefault();
          document.execCommand('redo');
          return;
        }
        if (isMac && e.ctrlKey && !e.metaKey) {
          if (lower === 'z') {
            e.preventDefault();
            document.execCommand(e.shiftKey ? 'redo' : 'undo');
            return;
          }
          if (lower === 'y') {
            e.preventDefault();
            document.execCommand('redo');
            return;
          }
          if (lower === 'c') {
            const el = e.target as HTMLInputElement | HTMLTextAreaElement;
            const sel = el.selectionStart != null && el.selectionEnd != null ? el.value.slice(el.selectionStart, el.selectionEnd) : '';
            if (sel) {
              e.preventDefault();
              void navigator.clipboard?.writeText(sel);
            }
            return;
          }
          if (lower === 'v') {
            e.preventDefault();
            void navigator.clipboard?.readText().then((txt) => {
              if (txt) document.execCommand('insertText', false, txt);
            });
            return;
          }
        }
      }

      // On macOS, also allow physical Ctrl+C to copy highlighted text outside inputs.
      if (!typing && e.ctrlKey && !e.metaKey && !e.altKey && lower === 'c' && hasTextSelection() && typeof navigator !== 'undefined' && /Mac/.test(navigator.platform)) {
        e.preventDefault();
        void navigator.clipboard?.writeText(window.getSelection()?.toString() ?? '');
        return;
      }

      // Undo / Redo (when not typing in a field)
      if (mod && !e.altKey && !typing && lower === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          void redoLast().then((label) => {
            if (label) notifyShortcut(`Redone: ${label}`, shortcutText('Z', true), 'success');
            else notifyShortcut('Nothing to redo', shortcutText('Z', true));
          });
        } else {
          void undoLast().then((label) => {
            if (label) notifyShortcut(`Undone: ${label}`, shortcutText('Z'), 'success');
            else notifyShortcut('Nothing to undo', shortcutText('Z'));
          });
        }
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && !typing && lower === 'y') {
        e.preventDefault();
        void redoLast().then((label) => {
          if (label) notifyShortcut(`Redone: ${label}`, shortcutText('Y'), 'success');
          else notifyShortcut('Nothing to redo', shortcutText('Y'));
        });
        return;
      }

      // Copy / Paste tasks & projects (only when not typing and no highlighted text)
      if (mod && !e.altKey && !e.shiftKey && !typing && lower === 'c' && !hasTextSelection()) {
        const res = copyActiveItem();
        if (res.ok) {
          e.preventDefault();
          notifyShortcut(res.message, `Press ${shortcutText('V')} to paste`, 'success');
        }
        return;
      }
      if (mod && !e.altKey && !e.shiftKey && !typing && lower === 'v') {
        const st = uiStore.get();
        if (st.paletteOpen || st.taskDialog || st.projectDialog || st.goalDialog || st.quickAddOpen) return;
        const hash = window.location.hash;
        const projMatch = /^#\/projects\/([^/?#]+)/.exec(hash);
        const targetProjectId = projMatch ? decodeURIComponent(projMatch[1]) : null;
        void pasteClipboardItem(targetProjectId).then((res) => {
          if (res.ok) notifyShortcut(res.message, shortcutText('V'), 'success');
        });
        return;
      }

      // Minimalistic Mode (Alt+M) and Full-Screen Immersion (Alt+F).
      if (e.altKey && !mod && e.code === 'KeyM' && !typing) {
        e.preventDefault();
        const next = !readMinimal();
        setMinimal(next);
        notifyShortcut(`Minimalistic Mode ${next ? 'on' : 'off'}`, 'Alt+M');
        return;
      }
      if (e.altKey && !mod && e.code === 'KeyF' && !typing) {
        e.preventDefault();
        // A note that fills the window hides everything else: the same keys bring the page back.
        if (uiStore.get().noteFullscreen) return setNoteFullscreen(false);
        toggleFullscreenMode();
        const on = uiStore.get().fullscreenMode;
        notifyShortcut(on ? 'Full-screen immersion on' : 'Exited full screen', 'Alt+F');
        return;
      }
      if (e.key === 'Escape' && !typing && uiStore.get().fullscreenMode && !uiStore.get().noteFullscreen && !document.querySelector('[role="dialog"]')) {
        e.preventDefault();
        setFullscreenMode(false);
        return;
      }
      if (typing || mod || e.altKey) return;
      const st = uiStore.get();
      if (st.paletteOpen || st.taskDialog || st.projectDialog || st.goalDialog || st.quickAddOpen) return;
      if (document.querySelector('[role="dialog"]')) return;
      // With the page letters on screen, G waits as long as they do.
      if ((Date.now() - pendingG < 1200 || st.keyHints === 'pages') && GOTO_KEYS[lower]) {
        e.preventDefault();
        pendingG = 0;
        const dest = GOTO_KEYS[lower];
        navigate(dest);
        notifyShortcut(`Opened ${dest[0].toUpperCase()}${dest.slice(1)}`, `G ${lower.toUpperCase()}`);
        return;
      }
      if (lower === 'g') {
        pendingG = Date.now();
        return;
      }
      if (lower === 'n' || lower === 'q') {
        e.preventDefault();
        openQuickAdd();
        notifyShortcut('Quick add task', lower.toUpperCase());
      } else if (lower === '/') {
        e.preventDefault();
        uiStore.set({ paletteOpen: true });
        notifyShortcut('Search', '/');
      } else if (e.key === '?') {
        e.preventDefault();
        uiStore.set({ shortcutsOpen: true });
      } else if (lower === '[') {
        const collapsed = !getSettings().sidebarCollapsed;
        updateSettings({ sidebarCollapsed: collapsed });
        notifyShortcut(collapsed ? 'Sidebar collapsed' : 'Sidebar expanded', '[');
      } else if (lower === 'f') {
        navigate('focus');
        notifyShortcut('Opened Focus mode', 'F');
      } else if (e.shiftKey && lower === 'd') {
        toggleTheme();
        const dark = document.documentElement.classList.contains('dark');
        notifyShortcut(dark ? 'Dark mode' : 'Light mode', 'Shift+D');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}

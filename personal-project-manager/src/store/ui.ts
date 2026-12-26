/** Transient UI state: open dialogs, command palette, focus mode. */
import type { ID, Task } from '@/types/models';
import { createStore, useStore } from './createStore';

/** Shortcuts shown on the buttons: all of them, or the page letters once G is pressed. */
export type KeyHintsMode = 'all' | 'pages' | null;

export interface UIState {
  keyHints: KeyHintsMode;
  paletteOpen: boolean;
  shortcutsOpen: boolean;
  startFreshOpen: boolean;
  quickAddOpen: boolean;
  quickAddDefaults: Partial<Task> | null;
  taskDialog: { id: ID | null; defaults?: Partial<Task> } | null;
  projectDialog: { id: ID | null; template?: string } | null;
  goalDialog: { id: ID | null } | null;
  mobileNavOpen: boolean;
  fullscreenMode: boolean;
  /** The open note fills the whole window. */
  noteFullscreen: boolean;
  welcomeQuoteOpen: boolean;
  /** A specific Daily Wisdom entry to open on (from the quiet pin); null = pick one. */
  welcomeQuoteId: string | null;
  /** Import and export calendar files (.ics). */
  calendarsOpen: boolean;
}

export const uiStore = createStore<UIState>({
  keyHints: null,
  paletteOpen: false,
  shortcutsOpen: false,
  startFreshOpen: false,
  quickAddOpen: false,
  quickAddDefaults: null,
  taskDialog: null,
  projectDialog: null,
  goalDialog: null,
  mobileNavOpen: false,
  fullscreenMode: false,
  noteFullscreen: false,
  welcomeQuoteOpen: false,
  welcomeQuoteId: null,
  calendarsOpen: false,
});

export const useUI = <S,>(selector: (s: UIState) => S): S => useStore(uiStore, selector);

export const openTask = (id: ID | null, defaults?: Partial<Task>) => uiStore.set({ taskDialog: { id, defaults } });
export const openProject = (id: ID | null, template?: string) => uiStore.set({ projectDialog: { id, template } });
export const openGoal = (id: ID | null) => uiStore.set({ goalDialog: { id } });
export const openQuickAdd = (defaults?: Partial<Task>) => uiStore.set({ quickAddOpen: true, quickAddDefaults: defaults ?? null });
export const openStartFresh = () => uiStore.set({ startFreshOpen: true });
export const toggleFullscreenMode = () => uiStore.set({ fullscreenMode: !uiStore.get().fullscreenMode });
export const setNoteFullscreen = (v: boolean) => uiStore.set({ noteFullscreen: v });
export const setFullscreenMode = (v: boolean) => uiStore.set({ fullscreenMode: v });
export const openWelcomeQuote = (id?: string) => uiStore.set({ welcomeQuoteOpen: true, welcomeQuoteId: id ?? null });
export const openCalendars = () => uiStore.set({ calendarsOpen: true });

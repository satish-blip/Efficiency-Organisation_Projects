/** User preferences, persisted in LocalStorage so they apply before the database opens. */
import { createStore, useStore } from './createStore';

export type ThemePreference = 'light' | 'dark' | 'system';

export interface Settings {
  theme: ThemePreference;
  sidebarCollapsed: boolean;
  ownerName: string;
  pomodoroWork: number;
  pomodoroBreak: number;
  pomodoroLongBreak: number;
  weeklyFocusTargetHours: number;
  autoBackup: boolean;
  notifications: boolean;
  weekStartsOn: 0 | 1;
  density: 'comfortable' | 'compact';
  seeded: boolean;
  /** True while the built-in sample workspace is loaded (cleared by Start fresh). */
  sampleData: boolean;
}

const KEY = 'orbit:settings';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  sidebarCollapsed: false,
  ownerName: 'Me',
  pomodoroWork: 25,
  pomodoroBreak: 5,
  pomodoroLongBreak: 15,
  weeklyFocusTargetHours: 15,
  autoBackup: true,
  notifications: false,
  weekStartsOn: 1,
  density: 'comfortable',
  seeded: false,
  sampleData: true,
};

function load(): Settings {
  try {
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const settingsStore = createStore<Settings>(load(), (s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* Storage full or blocked: settings stay in memory for this session. */
  }
});

export const getSettings = (): Settings => settingsStore.get();
export const updateSettings = (patch: Partial<Settings>): void => settingsStore.set(patch);
export function useSettings<S>(selector: (s: Settings) => S): S {
  return useStore(settingsStore, selector);
}

/** Apply the theme preference to <html>, following the OS when set to 'system'. */
export function applyTheme(pref: ThemePreference): void {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111113' : '#ffffff');
}

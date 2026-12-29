/** User preferences, persisted in LocalStorage so they apply before the database opens. */
import { createStore, useStore } from './createStore';
import { DESIGN_STORAGE_KEY, DESIGN_THEMES } from '@/lib/designThemes';
import { isLayout, type LayoutId } from '@/lib/layouts';
import { isDesktop } from '@/lib/desktop';
import { toggleRoutineBlock, type ActiveRoutineConfig, type CustomRoutine, type ResolvedRoutineBlock } from '@/lib/routines';
import type { WisdomFormat, WisdomPin } from '@/lib/wisdomPrefs';

declare const __STANDALONE__: boolean;

export type ThemePreference = 'light' | 'dark' | 'system';
export type OrbitDialStyle = 'thermal' | 'quadrant' | 'risograph' | 'cockpit';
export type OrbitLabelMode = 'auto' | 'full' | 'sparse';

/** What a row in the notes list shows besides the note's name. */
export type NoteListDetail = 'date' | 'preview' | 'links' | 'progress';
/** Colour behind the line being written in a note. */
export type LineHighlight = 'off' | 'grey' | 'blue' | 'green' | 'yellow' | 'pink';

export interface Settings {
  theme: ThemePreference;
  /** Design theme id ('classic' = SS's own look). Shared with the other tools via DESIGN_STORAGE_KEY. */
  design: string;
  /** Page layout ('classic' = sidebar and cards). Works with any design theme. */
  layout: LayoutId;
  /** Draw every line and box in black (white in dark mode) instead of light grey. */
  blackLines: boolean;
  /** The short explanations under headings and settings. Off gives their space to the page. */
  guidingText: boolean;
  /** Extra details in the notes list (none = names only). */
  notesList: NoteListDetail[];
  lineHighlight: LineHighlight;
  /** Design themes and layouts marked with a star: listed first in Settings. */
  favoriteDesigns: string[];
  favoriteLayouts: LayoutId[];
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
  /** When a task or project moves, move the ones that depend on it by the same number of days (Advanced planning only). */
  moveDependents: boolean;
  /**
   * Advanced planning: critical path on the Timeline, dependent work moving together, repeating
   * projects and the full set of design themes. Off by default so SS starts calm.
   */
  advanced: boolean;
  /** Confetti when a task is completed (never in Minimalistic Mode or with reduced motion). */
  celebrate: boolean;
  /** Hours of task work to plan on a normal day (the briefing fills this much). */
  dailyHours: number;
  /** Local time "HH:mm" for the morning briefing notification. */
  briefingTime: string;
  /** Send the morning briefing as a notification (needs notifications on). */
  briefingNotify: boolean;
  /** Team mode: org chart, assigning work, accountability, feedback and people reports. Personal mode is unchanged when off. */
  teamMode: boolean;
  /** Which person on the org chart is you (for "My team"). */
  meId: string | null;
  /** Wellness page: meals with approximate macros and activity. Private, never in team views. */
  wellness: boolean;
  /** The Finances page. Its records are kept, encrypted, when it is off. */
  finances: boolean;
  /** The Passwords page. Saved logins are kept, encrypted, when it is off. */
  passwords: boolean;
  /** Minutes without a key or click before an open vault locks itself. */
  vaultLockMinutes: number;
  /** Daily targets (0 = no target). */
  kcalTarget: number;
  proteinTarget: number;
  /** Active minutes a week (WHO: at least 150 minutes of moderate activity). */
  activeMinutesTarget: number;
  /** Body weight in kg, only used to estimate calories burned (0 = not set). */
  weightKg: number;
  /** Allow loading remote Google Fonts for non-Classic themes (off by default on desktop/standalone for privacy). */
  remoteFonts: boolean;
  /** Check GitHub Releases once a day for newer desktop versions. */
  autoCheckUpdates: boolean;
  /** Show a brief bottom-right toast whenever a keyboard shortcut is applied. */
  shortcutToasts: boolean;
  /** Pressing or holding ⌘ / Ctrl shows each button's shortcut. */
  shortcutHints: boolean;
  /** Minimum future horizon (in years) displayed on the Timeline Gantt view. */
  timelineHorizonYears: number;
  /** Relative weight (f1, 0–100) of estimated time on Orbit dot size. */
  orbitTimeWeight: number;
  /** Relative weight (f2, 0–100) of criticality/urgency on Orbit dot size. */
  orbitCriticalityWeight: number;
  /** Visual style for the Orbits Home dial ('thermal' = Option A default). */
  orbitDialStyle: OrbitDialStyle;
  /** Label density on the Orbits dial: auto switches to sparse when crowded. */
  orbitLabelMode: OrbitLabelMode;
  /** Show a random Daily Wisdom welcome pop-up when opening Sundial from scratch. */
  welcomeQuote: boolean;
  /** Routines page and its overlay on Today, Calendar and shutdown. Saved routines are kept when off. */
  routines: boolean;
  /** Active pre-approved daily routine overlay configuration (null = off). */
  activeRoutine: ActiveRoutineConfig | null;
  /** Calm daily routine check-ins keyed by local yyyy-MM-dd (no streak resets on missed days). */
  routineCheckins: Record<string, string[]>;
  /** Routines the person duplicated or built (kept in backups; see lib/preferences.ts). */
  customRoutines: CustomRoutine[];
  /** Ids of Daily Wisdom entries saved with the heart. */
  wisdomFavorites: string[];
  /** Which kind of Daily Wisdom to show. */
  wisdomFormat: WisdomFormat;
  /** Where a quiet one-line quote is pinned (never in Minimalistic Mode). */
  wisdomPin: WisdomPin;
  /** The pinned saved entry; null = a short quote that changes each day. */
  wisdomPinId: string | null;
}

const KEY = 'orbit:settings';

export const DEFAULT_SETTINGS: Settings = {
  theme: 'system',
  design: 'classic',
  layout: 'bento',
  blackLines: false,
  guidingText: false,
  notesList: [],
  lineHighlight: 'grey',
  favoriteDesigns: [],
  favoriteLayouts: [],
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
  moveDependents: true,
  advanced: false,
  celebrate: true,
  dailyHours: 6,
  briefingTime: '08:30',
  briefingNotify: true,
  teamMode: false,
  meId: null,
  wellness: false,
  finances: false,
  passwords: true,
  vaultLockMinutes: 5,
  kcalTarget: 0,
  proteinTarget: 0,
  activeMinutesTarget: 150,
  weightKg: 0,
  remoteFonts: !(isDesktop || (typeof __STANDALONE__ !== 'undefined' && __STANDALONE__)),
  autoCheckUpdates: true,
  shortcutToasts: true,
  shortcutHints: true,
  timelineHorizonYears: 2,
  orbitTimeWeight: 50,
  orbitCriticalityWeight: 50,
  orbitDialStyle: 'thermal',
  orbitLabelMode: 'auto',
  welcomeQuote: true,
  routines: true,
  activeRoutine: null,
  routineCheckins: {},
  customRoutines: [],
  wisdomFavorites: [],
  wisdomFormat: 'all',
  wisdomPin: 'off',
  wisdomPinId: null,
};

export function readDesign(): string {
  try {
    const v = localStorage.getItem(DESIGN_STORAGE_KEY);
    return DESIGN_THEMES.some((t) => t.id === v) ? (v as string) : 'classic';
  } catch {
    return 'classic';
  }
}

const ORBIT_STYLES = new Set<OrbitDialStyle>(['thermal', 'quadrant', 'risograph', 'cockpit']);
const LINE_HIGHLIGHTS = new Set<LineHighlight>(['off', 'grey', 'blue', 'green', 'yellow', 'pink']);
const ORBIT_LABEL_MODES = new Set<OrbitLabelMode>(['auto', 'full', 'sparse']);

function load(): Settings {
  try {
    const saved = { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>), design: readDesign() };
    return {
      ...saved,
      layout: isLayout(saved.layout) ? saved.layout : DEFAULT_SETTINGS.layout,
      orbitDialStyle: ORBIT_STYLES.has(saved.orbitDialStyle) ? saved.orbitDialStyle : DEFAULT_SETTINGS.orbitDialStyle,
      orbitLabelMode: ORBIT_LABEL_MODES.has(saved.orbitLabelMode) ? saved.orbitLabelMode : DEFAULT_SETTINGS.orbitLabelMode,
      notesList: Array.isArray(saved.notesList) ? saved.notesList : [],
      lineHighlight: LINE_HIGHLIGHTS.has(saved.lineHighlight) ? saved.lineHighlight : DEFAULT_SETTINGS.lineHighlight,
      customRoutines: Array.isArray(saved.customRoutines) ? saved.customRoutines : [],
      wisdomFavorites: Array.isArray(saved.wisdomFavorites) ? saved.wisdomFavorites : [],
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export const settingsStore = createStore<Settings>(load(), (s) => {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
    if (s.design === 'classic') localStorage.removeItem(DESIGN_STORAGE_KEY);
    else localStorage.setItem(DESIGN_STORAGE_KEY, s.design);
  } catch {
    /* Storage full or blocked: settings stay in memory for this session. */
  }
});

export const getSettings = (): Settings => settingsStore.get();
/** Dependent tasks and projects move together only when Advanced planning is on. */
export const cascadeOn = (): boolean => getSettings().advanced && getSettings().moveDependents;
export const updateSettings = (patch: Partial<Settings>): void => settingsStore.set(patch);
/** Star or unstar a design theme or layout. */
export function toggleFavorite(kind: 'favoriteDesigns' | 'favoriteLayouts', id: string): void {
  const list = getSettings()[kind] as string[];
  updateSettings({ [kind]: list.includes(id) ? list.filter((x) => x !== id) : [...list, id] } as Partial<Settings>);
}

/** The routine in use, or null while routines are switched off in Settings. */
export const activeRoutineOf = (s: Settings): ActiveRoutineConfig | null => (s.routines ? s.activeRoutine : null);

/** Tick or untick a routine block for a local day. Days older than the last 60 are dropped to keep storage small. */
export function toggleRoutineCheckin(day: string, block: Pick<ResolvedRoutineBlock, 'id' | 'legacyId'>): void {
  const { routineCheckins } = getSettings();
  const done = routineCheckins[day] ?? [];
  const next: Record<string, string[]> = { ...routineCheckins, [day]: toggleRoutineBlock(done, block) };
  for (const old of Object.keys(next).sort().slice(0, -60)) delete next[old];
  updateSettings({ routineCheckins: next });
}

export function useSettings<S>(selector: (s: Settings) => S): S {
  return useStore(settingsStore, selector);
}

/** Apply the theme preference to <html>, following the OS when set to 'system'. */
export function applyTheme(pref: ThemePreference): void {
  const dark = pref === 'dark' || (pref === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#111113' : '#ffffff');
}

/** Black lines and boxes, over whatever theme is on (see index.css). */
export function applyLines(black: boolean): void {
  document.documentElement.toggleAttribute('data-black-lines', black);
}

/** Guiding text on or off: everything marked data-guide shows or goes (see index.css). */
export function applyGuidingText(on: boolean): void {
  document.documentElement.toggleAttribute('data-no-guide', !on);
}

/** Apply a design theme: sets <html data-design> and optionally loads the theme's web fonts. */
export function applyDesign(id: string): void {
  const root = document.documentElement;
  const theme = DESIGN_THEMES.find((t) => t.id === id);
  if (!theme || theme.id === 'classic') {
    root.removeAttribute('data-design');
    return;
  }
  root.setAttribute('data-design', theme.id);
  if (!getSettings().remoteFonts) {
    document.querySelectorAll('link[id^="eo-font-"]').forEach((el) => el.remove());
    return;
  }
  if (theme.fonts && !document.getElementById(`eo-font-${theme.id}`)) {
    const link = document.createElement('link');
    link.id = `eo-font-${theme.id}`;
    link.rel = 'stylesheet';
    link.href = theme.fonts;
    document.head.appendChild(link);
  }
}

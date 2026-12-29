import {
  Calendar,
  CalendarClock,
  Crosshair,
  Newspaper,
  CheckSquare,
  FolderKanban,
  GanttChartSquare,
  Home,
  PiggyBank,
  HeartPulse,
  KeyRound,
  Network,
  LifeBuoy,
  LineChart,
  MoonStar,
  NotebookPen,
  Settings,
  Sun,
  Target,
  Waypoints,
  Workflow,
  type LucideIcon,
} from 'lucide-react';
import type { RouteName } from '@/hooks/useRoute';
import { useSettings } from '@/store/settings';

export interface NavItem {
  name: RouteName;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}

/**
 * The sidebar, one page per question:
 *  Home: where things stand · Today: what to do now (with Focus mode inside it) · Tasks: all work,
 *  as a table or a board · Projects, Goals, Flowcharts, Notes · Calendar and Timeline: work over time ·
 *  Review: looking back (period review and trends).
 * Settings and Help! sit at the foot of the sidebar.
 * The morning Briefing opens from Home and Today (G I); Focus mode from Today (F); the Evening
 * shutdown from Today and Briefing (G E).
 */
export const NAV_ITEMS: NavItem[] = [
  { name: 'dashboard', label: 'Home', icon: Home, shortcut: 'G D' },
  { name: 'today', label: 'Today', icon: Sun, shortcut: 'G Y' },
  { name: 'routines', label: 'Routines', icon: CalendarClock, shortcut: 'G U' },
  { name: 'planner', label: 'Planner', icon: Workflow, shortcut: 'G B' },
  { name: 'tasks', label: 'Tasks', icon: CheckSquare, shortcut: 'G T' },
  { name: 'projects', label: 'Projects', icon: FolderKanban, shortcut: 'G P' },
  { name: 'goals', label: 'Goals', icon: Target, shortcut: 'G O' },
  { name: 'flowcharts', label: 'Flowcharts', icon: Waypoints, shortcut: 'G X' },
  { name: 'notes', label: 'Notes', icon: NotebookPen, shortcut: 'G N' },
  { name: 'calendar', label: 'Calendar', icon: Calendar, shortcut: 'G C' },
  { name: 'timeline', label: 'Timeline', icon: GanttChartSquare, shortcut: 'G L' },
  { name: 'review', label: 'Review', icon: LineChart, shortcut: 'G R' },
  { name: 'settings', label: 'Settings', icon: Settings, shortcut: 'G S' },
  { name: 'help', label: 'Help!', icon: LifeBuoy, shortcut: 'G H' },
];

/** Reached from Home and Today (and the shortcuts and ⌘K), not the sidebar. */
export const BRIEFING_ITEM: NavItem = { name: 'briefing', label: 'Morning briefing', icon: Newspaper, shortcut: 'G I' };
export const FOCUS_ITEM: NavItem = { name: 'focus', label: 'Focus mode', icon: Crosshair, shortcut: 'F' };
export const SHUTDOWN_ITEM: NavItem = { name: 'shutdown', label: 'Evening shutdown', icon: MoonStar, shortcut: 'G E' };
/** Shown under Today in the sidebar and top bar, in the order of the day. */
export const EXTRA_ITEMS: NavItem[] = [BRIEFING_ITEM, FOCUS_ITEM, SHUTDOWN_ITEM];

/** Team mode adds Team; Wellness adds Wellness; Finances adds Finances. These, Passwords and Routines stay out of the menu when switched off. */
export const TEAM_ITEM: NavItem = { name: 'team', label: 'Team', icon: Network, shortcut: 'G M' };
export const WELLNESS_ITEM: NavItem = { name: 'wellness', label: 'Wellness', icon: HeartPulse, shortcut: 'G W' };
export const PASSWORDS_ITEM: NavItem = { name: 'passwords', label: 'Passwords', icon: KeyRound, shortcut: 'G V' };
export const FINANCE_ITEM: NavItem = { name: 'finances', label: 'Finances', icon: PiggyBank, shortcut: 'G J' };

export function withOptional(items: NavItem[], team: boolean, wellness: boolean, routines = true, finances = false, passwords = true): NavItem[] {
  const out: NavItem[] = [];
  for (const i of items) {
    if (i.name === 'routines' && !routines) continue;
    out.push(i);
    if (i.name === 'projects' && team) out.push(TEAM_ITEM);
    if (i.name === 'goals' && wellness) out.push(WELLNESS_ITEM);
    if (i.name === 'notes' && passwords) out.push(PASSWORDS_ITEM);
    if (i.name === 'notes' && finances) out.push(FINANCE_ITEM);
  }
  return out;
}

/**
 * The sidebar groups pages into sections, so the list reads as a few short groups:
 * Home on its own, then Plan (when), Work (what), Personal and Look back.
 * Team, Wellness and Finances join their sections only when switched on; empty sections are hidden.
 */
export interface NavSection {
  id: string;
  label: string;
  items: RouteName[];
}

export const NAV_SECTIONS: NavSection[] = [
  { id: 'start', label: '', items: ['dashboard'] },
  { id: 'plan', label: 'Plan', items: ['today', 'routines', 'planner', 'calendar', 'timeline'] },
  { id: 'work', label: 'Work', items: ['tasks', 'projects', 'goals', 'flowcharts', 'team'] },
  { id: 'personal', label: 'Personal', items: ['notes', 'wellness', 'passwords', 'finances'] },
  { id: 'review', label: 'Look back', items: ['review'] },
];

/** The sections with the pages that are switched on, in order. */
export function groupNav(items: NavItem[]): { section: NavSection; items: NavItem[] }[] {
  const byName = new Map(items.map((i) => [i.name, i]));
  return NAV_SECTIONS.map((section) => ({
    section,
    items: section.items.map((n) => byName.get(n)).filter((i): i is NavItem => !!i),
  })).filter((g) => g.items.length > 0);
}

/** Settings and Help! sit apart from the sections (the sidebar's foot, the top bar's icons). */
export const FOOT_ITEMS = new Set<RouteName>(['settings', 'help']);

/**
 * The Dock layout splits by section, so each group stays whole: Home, Plan and Work on the top
 * tabs, Personal and Look back (with Help! and Settings) in the dock at the bottom.
 */
export const DOCK_BAR_SECTIONS = new Set(['personal', 'review']);

/** Every page in section order, then Settings and Help!: for lists such as ⌘K and the shortcuts. */
export function orderedNav(items: NavItem[]): NavItem[] {
  const grouped = groupNav(items).flatMap((g) => g.items);
  const seen = new Set(grouped.map((i) => i.name));
  return [...grouped, ...items.filter((i) => !seen.has(i.name))];
}

export function useNavItems(): NavItem[] {
  const team = useSettings((s) => s.teamMode);
  const wellness = useSettings((s) => s.wellness);
  const routines = useSettings((s) => s.routines);
  const finances = useSettings((s) => s.finances);
  const passwords = useSettings((s) => s.passwords);
  return withOptional(NAV_ITEMS, team, wellness, routines, finances, passwords);
}

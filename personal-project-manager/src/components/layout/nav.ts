import {
  Calendar,
  Crosshair,
  Newspaper,
  CheckSquare,
  FolderKanban,
  GanttChartSquare,
  Home,
  LifeBuoy,
  LineChart,
  NotebookPen,
  Settings,
  Sun,
  Target,
  type LucideIcon,
} from 'lucide-react';
import type { RouteName } from '@/hooks/useRoute';

export interface NavItem {
  name: RouteName;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}

/**
 * The sidebar, one page per question:
 *  Home: where things stand · Today: what to do now (with Focus mode inside it) · Tasks: all work,
 *  as a table or a board · Projects, Goals, Notes · Calendar and Timeline: work over time ·
 *  Review: looking back (period review and trends).
 * Settings and Help! sit at the foot of the sidebar.
 * The morning Briefing opens from Home and Today (G I); Focus mode from Today (F).
 */
export const NAV_ITEMS: NavItem[] = [
  { name: 'dashboard', label: 'Home', icon: Home, shortcut: 'G D' },
  { name: 'today', label: 'Today', icon: Sun, shortcut: 'G Y' },
  { name: 'tasks', label: 'Tasks', icon: CheckSquare, shortcut: 'G T' },
  { name: 'projects', label: 'Projects', icon: FolderKanban, shortcut: 'G P' },
  { name: 'goals', label: 'Goals', icon: Target, shortcut: 'G O' },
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
export const EXTRA_ITEMS: NavItem[] = [BRIEFING_ITEM, FOCUS_ITEM];

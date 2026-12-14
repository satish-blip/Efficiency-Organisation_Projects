import {
  BarChart3,
  Calendar,
  CheckSquare,
  FileText,
  FolderKanban,
  GanttChartSquare,
  KanbanSquare,
  LayoutDashboard,
  NotebookPen,
  Settings,
  Sun,
  Target,
  Crosshair,
  Newspaper,
  type LucideIcon,
} from 'lucide-react';
import type { RouteName } from '@/hooks/useRoute';

export interface NavItem {
  name: RouteName;
  label: string;
  icon: LucideIcon;
  shortcut: string;
}

export const NAV_ITEMS: NavItem[] = [
  { name: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, shortcut: 'G D' },
  { name: 'briefing', label: 'Briefing', icon: Newspaper, shortcut: 'G I' },
  { name: 'day', label: 'My day', icon: Sun, shortcut: 'G Y' },
  { name: 'projects', label: 'Projects', icon: FolderKanban, shortcut: 'G P' },
  { name: 'tasks', label: 'Tasks', icon: CheckSquare, shortcut: 'G T' },
  { name: 'board', label: 'Board', icon: KanbanSquare, shortcut: 'G B' },
  { name: 'calendar', label: 'Calendar', icon: Calendar, shortcut: 'G C' },
  { name: 'timeline', label: 'Timeline', icon: GanttChartSquare, shortcut: 'G L' },
  { name: 'goals', label: 'Goals', icon: Target, shortcut: 'G O' },
  { name: 'notes', label: 'Notes', icon: NotebookPen, shortcut: 'G N' },
  { name: 'reports', label: 'Reports', icon: FileText, shortcut: 'G R' },
  { name: 'analytics', label: 'Analytics', icon: BarChart3, shortcut: 'G A' },
  { name: 'settings', label: 'Settings', icon: Settings, shortcut: 'G S' },
];

export const FOCUS_ITEM: NavItem = { name: 'focus', label: 'Focus mode', icon: Crosshair, shortcut: 'F' };

/**
 * Natural quick-add syntax:
 *   Draft abstract #research @conference !high ~3h tomorrow
 *
 *   #tag          add a tag                 @project   assign to a project (name prefix)
 *   !critical / !high / !medium / !low      manual priority
 *   ~2h / ~30m    estimate                  today, tomorrow, mon…sun, next week, 2026-03-01  due date
 *   *sprint       add to the current sprint
 */
import { addDays, addWeeks, nextDay, startOfDay, type Day } from 'date-fns';
import type { Priority, Project } from '@/types/models';
import { toISODate } from './utils';

export interface QuickParse {
  title: string;
  tags: string[];
  projectId: string | null;
  priority: Priority | null;
  estimatedHours: number | null;
  dueDate: string | null;
  inSprint: boolean;
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function parseQuickAdd(input: string, projects: Project[]): QuickParse {
  const out: QuickParse = { title: '', tags: [], projectId: null, priority: null, estimatedHours: null, dueDate: null, inSprint: false };
  const today = startOfDay(new Date());
  let text = ` ${input} `;

  text = text.replace(/\s#([\w-]+)/g, (_m, t: string) => {
    out.tags.push(t.toLowerCase());
    return ' ';
  });
  text = text.replace(/\s!(critical|high|medium|low|p1|p2|p3|p4)\b/gi, (_m, p: string) => {
    const map: Record<string, Priority> = { p1: 'critical', p2: 'high', p3: 'medium', p4: 'low' };
    out.priority = (map[p.toLowerCase()] ?? p.toLowerCase()) as Priority;
    return ' ';
  });
  text = text.replace(/\s~(\d+(?:\.\d+)?)(h|m)\b/gi, (_m, n: string, unit: string) => {
    out.estimatedHours = unit.toLowerCase() === 'h' ? Number(n) : Math.round((Number(n) / 60) * 100) / 100;
    return ' ';
  });
  text = text.replace(/\s\*sprint\b/gi, () => {
    out.inSprint = true;
    return ' ';
  });
  text = text.replace(/\s@([\w-]+)/g, (m, name: string) => {
    const q = name.toLowerCase().replace(/-/g, ' ');
    const p = projects.find((x) => x.name.toLowerCase().startsWith(q)) ?? projects.find((x) => x.name.toLowerCase().includes(q));
    if (!p) return m;
    out.projectId = p.id;
    return ' ';
  });
  text = text.replace(/\s(?:due:)?(\d{4}-\d{2}-\d{2})\b/i, (_m, d: string) => {
    out.dueDate = d;
    return ' ';
  });
  text = text.replace(/\s(today|tomorrow|next week|mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/i, (_m, w: string) => {
    const k = w.toLowerCase();
    if (k === 'today') out.dueDate = toISODate(today);
    else if (k === 'tomorrow') out.dueDate = toISODate(addDays(today, 1));
    else if (k === 'next week') out.dueDate = toISODate(addWeeks(today, 1));
    else out.dueDate = toISODate(nextDay(today, DAYS.indexOf(k.slice(0, 3)) as Day));
    return ' ';
  });
  out.title = text.replace(/\s+/g, ' ').trim();
  return out;
}

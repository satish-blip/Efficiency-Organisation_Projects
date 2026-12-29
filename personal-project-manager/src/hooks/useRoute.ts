/** Hash-based routing: works on GitHub Pages sub-paths and from file:// without server rewrites. */
import { useSyncExternalStore } from 'react';

export type RouteName =
  | 'dashboard'
  | 'today'
  | 'routines'
  | 'planner'
  | 'briefing'
  | 'shutdown'
  | 'projects'
  | 'tasks'
  | 'calendar'
  | 'timeline'
  | 'goals'
  | 'notes'
  | 'review'
  | 'focus'
  | 'settings'
  | 'help'
  | 'team'
  | 'wellness'
  | 'flowcharts'
  | 'finances'
  | 'passwords';

export interface Route {
  name: RouteName;
  param: string | null;
  query: URLSearchParams;
}

const NAMES: RouteName[] = ['dashboard', 'today', 'routines', 'planner', 'briefing', 'shutdown', 'projects', 'tasks', 'calendar', 'timeline', 'goals', 'notes', 'review', 'focus', 'settings', 'help', 'team', 'wellness', 'flowcharts', 'finances', 'passwords'];

/**
 * Pages that were merged keep working from old links and bookmarks:
 * My day → Today, Board → Tasks as a board, Reports and Analytics → the two tabs of Review.
 */
const ALIASES: Record<string, { name: RouteName; query?: Record<string, string> }> = {
  day: { name: 'today' },
  whiteboard: { name: 'planner' },
  flowchart: { name: 'flowcharts' },
  finance: { name: 'finances' },
  board: { name: 'tasks', query: { layout: 'board' } },
  reports: { name: 'review', query: { tab: 'period' } },
  analytics: { name: 'review', query: { tab: 'trends' } },
};

/** A half-copied link (a lone %) must not stop the app from opening. */
function safeDecode(s: string): string {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

export function parseHash(hash: string): Route {
  const [path, qs = ''] = hash.replace(/^#\/?/, '').split('?');
  const [rawName, param] = path.split('/');
  const query = new URLSearchParams(qs);
  const alias = ALIASES[rawName];
  if (alias) for (const [k, v] of Object.entries(alias.query ?? {})) if (!query.has(k)) query.set(k, v);
  const name = alias?.name ?? rawName;
  return {
    name: (NAMES as string[]).includes(name) ? (name as RouteName) : 'dashboard',
    param: param ? safeDecode(param) : null,
    query,
  };
}

const subscribe = (fn: () => void) => {
  window.addEventListener('hashchange', fn);
  return () => window.removeEventListener('hashchange', fn);
};

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash, () => '');
  return parseHash(hash);
}

/** Go to a page. With `replace`, the page it came from is left out of the Back button's history. */
export function navigate(name: RouteName, param?: string | null, query?: Record<string, string>, replace = false): void {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
  const hash = `/${name}${param ? `/${encodeURIComponent(param)}` : ''}${qs}`;
  if (replace) window.location.replace(`#${hash}`);
  else window.location.hash = hash;
}

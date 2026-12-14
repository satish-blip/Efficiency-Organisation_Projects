/** Hash-based routing: works on GitHub Pages sub-paths and from file:// without server rewrites. */
import { useSyncExternalStore } from 'react';

export type RouteName =
  | 'dashboard'
  | 'briefing'
  | 'day'
  | 'projects'
  | 'tasks'
  | 'board'
  | 'calendar'
  | 'timeline'
  | 'goals'
  | 'notes'
  | 'reports'
  | 'analytics'
  | 'focus'
  | 'settings';

export interface Route {
  name: RouteName;
  param: string | null;
  query: URLSearchParams;
}

const NAMES: RouteName[] = ['dashboard', 'briefing', 'day', 'projects', 'tasks', 'board', 'calendar', 'timeline', 'goals', 'notes', 'reports', 'analytics', 'focus', 'settings'];

export function parseHash(hash: string): Route {
  const [path, qs = ''] = hash.replace(/^#\/?/, '').split('?');
  const [name, param] = path.split('/');
  return {
    name: (NAMES as string[]).includes(name) ? (name as RouteName) : 'dashboard',
    param: param ? decodeURIComponent(param) : null,
    query: new URLSearchParams(qs),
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

export function navigate(name: RouteName, param?: string | null, query?: Record<string, string>): void {
  const qs = query ? `?${new URLSearchParams(query).toString()}` : '';
  window.location.hash = `/${name}${param ? `/${encodeURIComponent(param)}` : ''}${qs}`;
}

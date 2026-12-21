/**
 * Page layouts. A layout changes how Orbit is arranged (where the menu sits, how Home is drawn);
 * the design theme changes colours and type. Any layout works with any design theme.
 */
export type LayoutId = 'classic' | 'bento' | 'orbits' | 'dock';

export interface LayoutOption {
  id: LayoutId;
  name: string;
  tagline: string;
  /** What changes, in a few short lines. */
  details: string[];
}

export const LAYOUTS: LayoutOption[] = [
  {
    id: 'classic',
    name: 'Classic',
    tagline: "Orbit's original layout: sidebar on the left, cards on Home.",
    details: ['Sidebar with sections and sub-pages', 'Home: Up next, Goals and Due soon'],
  },
  {
    id: 'bento',
    name: 'Bento',
    tagline: 'Tiles of different sizes, with the menu across the top.',
    details: ['Menu as pills along the top in the same sections as the sidebar, no sidebar', 'Home: your next step in a large tile, counts, goal rings and your week'],
  },
  {
    id: 'orbits',
    name: 'Orbits',
    tagline: 'Your work drawn as dots on rings around today.',
    details: ['Sidebar on the left', 'Home: the closer a dot is to the centre, the sooner it is due; ringed dots are overdue'],
  },
  {
    id: 'dock',
    name: 'Dock',
    tagline: 'No sidebar: tabs at the top and a floating dock at the bottom.',
    details: ['Home, Plan and Work as tabs at the top', 'A dock at the bottom with Personal, Look back, Help! and Settings, and a task box'],
  },
];

export const isLayout = (v: unknown): v is LayoutId => LAYOUTS.some((l) => l.id === v);

/** Bento and Dock put the menu along the top instead of in a sidebar. */
export const usesTopNav = (l: LayoutId): boolean => l === 'bento' || l === 'dock';

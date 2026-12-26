/** Names, icons and colours of everything that can sit on the canvas. */
import { AppWindow, Calculator, Database, FileOutput, GitBranch, Square, StickyNote, Workflow, type LucideIcon } from 'lucide-react';
import type { Category, GroupKind, LineStyle, Look, NodeType, PaletteKey, Radius, Status, VarType } from './types';

export const NODE_META: Record<NodeType, { label: string; hint: string; icon: LucideIcon; palette: PaletteKey }> = {
  process: { label: 'Step', hint: 'Work somebody or something does', icon: Square, palette: 'blue' },
  screen: { label: 'Screen', hint: 'A page or view people see', icon: AppWindow, palette: 'violet' },
  calculation: { label: 'Calculation', hint: 'A formula or model', icon: Calculator, palette: 'teal' },
  decision: { label: 'Decision', hint: 'A question with branches', icon: GitBranch, palette: 'amber' },
  data: { label: 'Data', hint: 'An input, table or source', icon: Database, palette: 'neutral' },
  output: { label: 'Output', hint: 'A result or deliverable', icon: FileOutput, palette: 'emerald' },
  note: { label: 'Note', hint: 'A comment on the canvas', icon: StickyNote, palette: 'amber' },
  subflow: { label: 'Subflow', hint: 'Stands for another flowchart', icon: Workflow, palette: 'maroon' },
};

export const GROUP_META: Record<GroupKind, string> = { group: 'Group', frame: 'Frame', swimlane: 'Swimlane' };

export const STATUS_META: Record<Status, { label: string; color: string }> = {
  draft: { label: 'Draft', color: '#64748b' },
  in_progress: { label: 'In progress', color: '#2563eb' },
  review: { label: 'Review', color: '#b45309' },
  approved: { label: 'Approved', color: '#047857' },
  blocked: { label: 'Blocked', color: '#dc2626' },
  deprecated: { label: 'Deprecated', color: '#78716c' },
};

export const PALETTES: Record<PaletteKey, { label: string; accent: string }> = {
  neutral: { label: 'Neutral', accent: '#64748b' },
  blue: { label: 'Blue', accent: '#2563eb' },
  teal: { label: 'Teal', accent: '#0f766e' },
  maroon: { label: 'Maroon', accent: '#9f1239' },
  emerald: { label: 'Emerald', accent: '#059669' },
  amber: { label: 'Amber', accent: '#d97706' },
  violet: { label: 'Violet', accent: '#7c3aed' },
  red: { label: 'Red', accent: '#dc2626' },
};

export const CATEGORY_META: Record<Category, { label: string; color: string; line: LineStyle }> = {
  data: { label: 'Data flow', color: '#64748b', line: 'solid' },
  calculation: { label: 'Calculation', color: '#0f766e', line: 'solid' },
  control: { label: 'Control / branch', color: '#d97706', line: 'solid' },
  navigation: { label: 'Screen navigation', color: '#7c3aed', line: 'solid' },
  api: { label: 'API / handoff', color: '#2563eb', line: 'solid' },
  reference: { label: 'Reference', color: '#94a3b8', line: 'dotted' },
};

export const VAR_TYPE_META: Record<VarType, string> = {
  number: 'Number',
  percent: '%',
  currency: 'Currency',
  table: 'Table / matrix',
  boolean: 'Yes / no',
  text: 'Text',
  formula: 'Formula',
};

export const RADIUS_PX: Record<Radius, number> = { square: 2, soft: 8, round: 18 };
export const DASH: Record<LineStyle, string | undefined> = { solid: undefined, dashed: '7 5', dotted: '1.5 5' };

export const isHex = (s: unknown): s is string => typeof s === 'string' && /^#[0-9a-f]{6}$/i.test(s);
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/**
 * The surface colours a drawing uses. On screen these are the app's CSS variables, so every design
 * theme and dark mode carry over; an exported picture uses fixed colours.
 */
export interface Surface {
  card: string;
  text: string;
  muted: string;
  border: string;
  background: string;
  font: string;
  mono: string;
}

export const LIVE: Surface = {
  card: 'var(--card)',
  text: 'var(--foreground)',
  muted: 'var(--muted-foreground)',
  border: 'var(--border)',
  background: 'var(--background)',
  font: 'inherit',
  mono: 'var(--app-font-mono, ui-monospace, Menlo, Consolas, monospace)',
};

const PRINT_FONT = "'Segoe UI', system-ui, -apple-system, Roboto, Helvetica, Arial, sans-serif";
export const PRINT: Record<'light' | 'dark', Surface> = {
  light: { card: '#ffffff', text: '#0f172a', muted: '#55617a', border: '#dbe1ea', background: '#ffffff', font: PRINT_FONT, mono: 'Menlo, Consolas, monospace' },
  dark: { card: '#141a26', text: '#eef2f7', muted: '#9aa7bb', border: '#2b3548', background: '#0b0f17', font: PRINT_FONT, mono: 'Menlo, Consolas, monospace' },
};

/** `pct`% of one colour over another. */
export function mix(color: string, pct: number, over: string): string {
  if (!isHex(color) || !isHex(over)) return `color-mix(in srgb, ${color} ${pct}%, ${over})`;
  const [a, b] = [rgb(color), rgb(over)];
  return `#${a.map((v, i) => Math.round((v * pct + b[i] * (100 - pct)) / 100).toString(16).padStart(2, '0')).join('')}`;
}

/** Black or white, whichever reads better on a hex colour. */
export function inkOn(hex: string): string {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.33 ? '#0f172a' : '#ffffff';
}

export interface Colors {
  accent: string;
  /** The accent for small words: pulled towards the text colour, so it reads on light and dark. */
  ink: string;
  fill: string;
  border: string;
  text: string;
  muted: string;
}

export function colorsOf(look: Look, fallback: PaletteKey, s: Surface, tint = 5): Colors {
  const accent = look.accent ?? PALETTES[look.palette ?? fallback].accent;
  const fill = look.fill ?? mix(accent, tint, s.card);
  const text = look.text ?? (look.fill ? inkOn(look.fill) : s.text);
  return {
    accent,
    ink: mix(accent, 62, text),
    fill,
    border: look.border ?? mix(accent, 45, s.border),
    text,
    muted: look.fill || look.text ? mix(text, 72, fill) : s.muted,
  };
}

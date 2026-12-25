import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import {
  differenceInCalendarDays,
  format,
  formatDistanceToNowStrict,
  isValid,
  parseISO,
  startOfDay,
} from 'date-fns';
import type { ISODate } from '@/types/models';
import { isDesktop, saveToDownloads } from './desktop';

/** Merge Tailwind class names, resolving conflicts (shadcn/ui convention). */
export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** Random, collision-resistant id. */
export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const nowISO = (): string => new Date().toISOString();

/** Today as yyyy-MM-dd in the user's local time zone. */
export const todayISO = (): ISODate => format(new Date(), 'yyyy-MM-dd');

export function toISODate(d: Date): ISODate {
  return format(d, 'yyyy-MM-dd');
}

/** Parse a yyyy-MM-dd (or full ISO) string to a local Date, or null. */
export function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const d = value.length === 10 ? new Date(`${value}T00:00:00`) : parseISO(value);
  return isValid(d) ? d : null;
}

export function formatDate(value: string | null | undefined, pattern = 'd MMM yyyy'): string {
  const d = parseDate(value);
  return d ? format(d, pattern) : '';
}

export function shortDate(value: string | null | undefined): string {
  const d = parseDate(value);
  if (!d) return '';
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return format(d, sameYear ? 'd MMM' : 'd MMM yy');
}

/** Calendar days from today until `value` (negative when in the past). */
export function daysUntil(value: string | null | undefined): number | null {
  const d = parseDate(value);
  return d ? differenceInCalendarDays(d, startOfDay(new Date())) : null;
}

export function relativeDue(value: string | null | undefined): string {
  const n = daysUntil(value);
  if (n === null) return '';
  if (n === 0) return 'Today';
  if (n === 1) return 'Tomorrow';
  if (n === -1) return 'Yesterday';
  if (n < 0) return `${Math.abs(n)}d overdue`;
  if (n < 7) return `In ${n}d`;
  return shortDate(value);
}

export function timeAgo(value: string): string {
  const d = parseDate(value);
  return d ? `${formatDistanceToNowStrict(d)} ago` : '';
}

/** Upper bound for one task's estimate: larger figures are typos (~99999h) that flatten every chart. */
export const MAX_ESTIMATE_HOURS = 1000;

export function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

export function round(n: number, dp = 1): number {
  const f = 10 ** dp;
  return Math.round(n * f) / f;
}

export function formatHours(h: number): string {
  if (!h) return '0h';
  if (h < 1) return `${Math.round(h * 60)}m`;
  return `${round(h, 1)}h`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (x: number) => x.toString().padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

/** A list with an item back at its old place. */
export const putBack = <T,>(list: readonly T[], item: T, at: number): T[] => [...list.slice(0, at), item, ...list.slice(at)];

export function pluralize(n: number, word: string, plural = `${word}s`): string {
  return `${n} ${n === 1 ? word : plural}`;
}

/** Split a comma-separated tag string into clean, unique tags. */
export function parseTags(input: string): string[] {
  return Array.from(
    new Set(
      input
        .split(',')
        .map((t) => t.trim().toLowerCase())
        .filter(Boolean),
    ),
  );
}

export function downloadFile(filename: string, content: string | Blob, mime = 'application/json'): void {
  if (isDesktop) {
    // The Mac app has no download bar: save to ~/Downloads and show it in Finder.
    void Promise.all([saveToDownloads(filename, content), import('@/store/toast')]).then(
      ([, { toast }]) => toast('Saved to Downloads', { description: filename, tone: 'success' }),
      () => void import('@/store/toast').then(({ toast }) => toast('Could not save the file', { description: filename, tone: 'error' })),
    );
    return;
  }
  const blob = typeof content === 'string' ? new Blob([content], { type: mime }) : content;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Copy text that is still being made. Safari and the Mac app only allow a copy that starts right in
 * the click, so the clipboard is handed the promise instead of waiting for it first.
 */
export async function copyTextLater(text: Promise<string>): Promise<void> {
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': text.then((t) => new Blob([t], { type: 'text/plain' })) })]);
      return;
    } catch {
      /* A browser that wants the text itself: below. */
    }
  }
  await navigator.clipboard.writeText(await text);
}

export function readFileAsText(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsText(file);
  });
}

export function readFileAsDataURL(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

export function groupBy<T, K extends string>(items: T[], key: (item: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const item of items) {
    const k = key(item);
    (out[k] ??= []).push(item);
  }
  return out;
}

export function sum(values: number[]): number {
  return values.reduce((a, b) => a + b, 0);
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
export const modKey = isMac ? '⌘' : 'Ctrl';

/**
 * How long a task's time slot on My day or the Calendar lasts, in minutes.
 * Uses the slot's own length when set, otherwise the estimate capped at two hours
 * (a 20-hour task is planned in blocks, not as one wall-to-wall card), and 30 minutes without one.
 */
export function slotMinutes(t: { scheduledMinutes?: number | null; estimatedHours: number }): number {
  if (t.scheduledMinutes && t.scheduledMinutes > 0) return t.scheduledMinutes;
  return Math.min(120, Math.max(30, Math.round((t.estimatedHours || 0.5) * 60)));
}

/** A shortcut as people read it on this computer: "⌘Z" on a Mac, "Ctrl+Z" elsewhere. */
export const shortcutText = (key: string, shift = false): string => (modKey === '⌘' ? `${shift ? '⇧' : ''}⌘${key}` : `Ctrl+${shift ? 'Shift+' : ''}${key}`);

/** Daily Wisdom favorites, format filter and the quiet pin. Pure functions, unit-tested directly. */
import type { WisdomEntry, WisdomType } from './dailyWisdom';

export type WisdomFormat = 'all' | WisdomType;
export type WisdomPin = 'off' | 'today' | 'focus' | 'both';

export const WISDOM_FORMATS: { value: WisdomFormat; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'quote', label: 'Quote' },
  { value: 'aphorism', label: 'Aphorism' },
  { value: 'poem', label: 'Poem' },
  { value: 'zen_story', label: 'Zen Story' },
  { value: 'cultural_story', label: 'Cultural Story' },
  { value: 'paragraph', label: 'Reflection' },
];

export const WISDOM_PINS: { value: WisdomPin; label: string }[] = [
  { value: 'off', label: 'Not pinned' },
  { value: 'today', label: 'Today header' },
  { value: 'focus', label: 'Focus mode' },
  { value: 'both', label: 'Today and Focus' },
];

/** Add or remove an entry; the newest favorite comes first. */
export const toggleId = (ids: readonly string[], id: string): string[] => (ids.includes(id) ? ids.filter((x) => x !== id) : [id, ...ids]);

export const filterByFormat = <T extends { type: WisdomType }>(entries: readonly T[], format: WisdomFormat): T[] =>
  format === 'all' ? [...entries] : entries.filter((e) => e.type === format);

/** Saved entries in the order they were saved, skipping ids that no longer exist. */
export function favoriteEntries<T extends { id: string; type: WisdomType }>(entries: readonly T[], ids: readonly string[], format: WisdomFormat = 'all'): T[] {
  const byId = new Map(entries.map((e) => [e.id, e]));
  return filterByFormat(ids.flatMap((id) => byId.get(id) ?? []), format);
}

/** Longest text that still reads as one quiet line in a page header. */
export const PIN_MAX_CHARS = 140;

/** The same short quote for everyone's whole day, a different one tomorrow. `day` is a local yyyy-MM-dd. */
export function wisdomOfTheDay<T extends Pick<WisdomEntry, 'id' | 'type' | 'text'>>(entries: readonly T[], day: string): T | null {
  const short = entries.filter((e) => (e.type === 'quote' || e.type === 'aphorism') && e.text.length <= PIN_MAX_CHARS);
  if (!short.length) return null;
  let h = 2166136261;
  for (let i = 0; i < day.length; i++) h = Math.imul(h ^ day.charCodeAt(i), 16777619);
  return short[(h >>> 0) % short.length];
}

/** What the pin shows: the chosen saved entry, or the quote of the day. */
export function pinnedEntry<T extends Pick<WisdomEntry, 'id' | 'type' | 'text'>>(entries: readonly T[], pinId: string | null, day: string): T | null {
  return (pinId ? entries.find((e) => e.id === pinId) : undefined) ?? wisdomOfTheDay(entries, day);
}

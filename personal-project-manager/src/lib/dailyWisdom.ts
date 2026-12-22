/**
 * Daily Wisdom anthology (1,500 curated personal & cultural entries).
 * Lazily loaded from `src/data/dailyWisdom.json` so the initial app shell stays fast,
 * while still inlining cleanly into the standalone & desktop builds.
 */
import { getSettings } from '@/store/settings';

export type WisdomType = 'quote' | 'aphorism' | 'paragraph' | 'poem' | 'zen_story' | 'cultural_story';

export type WisdomTuple = [
  id: string,
  type: WisdomType,
  title: string,
  text: string,
  author: string,
  source: string,
  era: string,
  tradition: string,
  readingSeconds: number,
];

export interface WisdomEntry {
  id: string;
  type: WisdomType;
  title: string;
  text: string;
  author: string;
  source: string;
  era: string;
  tradition: string;
  readingSeconds: number;
}

export const WISDOM_TYPE_META: Record<WisdomType, { label: string }> = {
  quote: { label: 'Quote' },
  aphorism: { label: 'Aphorism' },
  paragraph: { label: 'Reflection' },
  poem: { label: 'Poem' },
  zen_story: { label: 'Zen Story' },
  cultural_story: { label: 'Cultural Story' },
};

export const WELCOME_SESSION_KEY = 'orbit:welcome-quote-shown';
export const LAST_QUOTE_KEY = 'orbit:last-quote-id';

let cachedEntries: WisdomEntry[] | null = null;

export async function loadWisdomEntries(): Promise<WisdomEntry[]> {
  if (cachedEntries) return cachedEntries;
  const mod = await import('@/data/dailyWisdom.json');
  const raw = (mod.default ?? mod) as unknown as WisdomTuple[];
  cachedEntries = raw.map(([id, type, title, text, author, source, era, tradition, readingSeconds]) => ({
    id,
    type,
    title,
    text,
    author,
    source,
    era,
    tradition,
    readingSeconds,
  }));
  return cachedEntries;
}

/** Pick a uniform random entry from the anthology, avoiding immediate repeat of `excludeId`. */
export function pickRandomWisdom(entries: WisdomEntry[], excludeId?: string | null): WisdomEntry {
  if (entries.length === 0) {
    return {
      id: 'fallback',
      type: 'quote',
      title: '',
      text: 'Start where you are. Use what you have. Do what you can.',
      author: 'Arthur Ashe',
      source: 'Days of Grace',
      era: '1993',
      tradition: 'United States',
      readingSeconds: 5,
    };
  }
  if (entries.length === 1) return entries[0];
  let idx = Math.floor(Math.random() * entries.length);
  if (excludeId && entries[idx].id === excludeId) {
    idx = (idx + 1 + Math.floor(Math.random() * (entries.length - 1))) % entries.length;
  }
  return entries[idx];
}

export function lastQuoteId(): string | null {
  try {
    return localStorage.getItem(LAST_QUOTE_KEY);
  } catch {
    return null;
  }
}

export function shouldShowWelcomeQuote(): boolean {
  if (!getSettings().welcomeQuote) return false;
  try {
    return !sessionStorage.getItem(WELCOME_SESSION_KEY);
  } catch {
    return false;
  }
}

export function markWelcomeQuoteShown(id: string): void {
  try {
    sessionStorage.setItem(WELCOME_SESSION_KEY, '1');
    localStorage.setItem(LAST_QUOTE_KEY, id);
  } catch {
    /* ignore storage restrictions */
  }
}

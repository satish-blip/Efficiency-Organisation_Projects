/**
 * Activity quick log: "walk 30", "gym 45 strength", "yoga 20", "run 25 min", "8000 steps".
 * MET values are typical figures from the Compendium of Physical Activities. Calories burned are
 * estimated only when a body weight is set: MET × kg × hours.
 */
import type { Activity } from '@/types/wellness';

export interface ActivityKind {
  id: string;
  label: string;
  words: string[];
  met: number;
  strength?: boolean;
}

export const ACTIVITY_KINDS: ActivityKind[] = [
  { id: 'walk', label: 'Walk', words: ['walk', 'walking', 'stroll', 'sair'], met: 3.5 },
  { id: 'brisk-walk', label: 'Brisk walk', words: ['brisk walk', 'brisk walking', 'power walk', 'fast walk'], met: 4.8 },
  { id: 'run', label: 'Run', words: ['run', 'running', 'jog', 'jogging'], met: 8.5 },
  { id: 'cycle', label: 'Cycling', words: ['cycle', 'cycling', 'bike', 'biking', 'spin', 'spinning'], met: 7 },
  { id: 'gym', label: 'Gym / weights', words: ['gym', 'weights', 'weight training', 'lifting', 'strength', 'workout'], met: 5, strength: true },
  { id: 'yoga', label: 'Yoga', words: ['yoga', 'stretching', 'stretch', 'pranayama', 'surya namaskar'], met: 2.8 },
  { id: 'hiit', label: 'HIIT', words: ['hiit', 'circuit', 'crossfit', 'tabata'], met: 8, strength: true },
  { id: 'swim', label: 'Swimming', words: ['swim', 'swimming'], met: 7 },
  { id: 'badminton', label: 'Badminton', words: ['badminton', 'tennis', 'squash', 'table tennis'], met: 5.5 },
  { id: 'cricket', label: 'Cricket', words: ['cricket'], met: 5 },
  { id: 'football', label: 'Football', words: ['football', 'soccer', 'basketball', 'volleyball'], met: 7 },
  { id: 'dance', label: 'Dance', words: ['dance', 'dancing', 'zumba', 'aerobics'], met: 6 },
  { id: 'stairs', label: 'Stairs', words: ['stairs', 'stair climbing', 'steps climb'], met: 8 },
  { id: 'chores', label: 'Active chores', words: ['chores', 'gardening', 'cleaning', 'housework'], met: 3.3 },
  { id: 'sport', label: 'Other sport', words: ['sport', 'sports', 'hike', 'hiking', 'trek', 'trekking'], met: 6 },
];

export const intensityOf = (met: number): Activity['intensity'] => (met < 3 ? 'light' : met < 6 ? 'moderate' : 'vigorous');
export const kindById = (id: string) => ACTIVITY_KINDS.find((k) => k.id === id) ?? ACTIVITY_KINDS[0];

export interface ParsedActivity {
  kind: ActivityKind | null;
  minutes: number;
  steps: number | null;
  strength: boolean;
}

export function parseActivity(input: string): ParsedActivity {
  let text = ` ${input.toLowerCase()} `;
  let steps: number | null = null;
  text = text.replace(/\s(\d[\d,]*)\s*(?:k\s*)?steps?\b/, (m, n) => {
    steps = parseInt(n.replace(/,/g, ''), 10) * (/k\s*steps?/.test(m) ? 1000 : 1);
    return ' ';
  });
  let minutes = 0;
  text = text.replace(/\s(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)\b/, (_m, n) => {
    minutes += parseFloat(n) * 60;
    return ' ';
  });
  text = text.replace(/\s(\d+)\s*(?:m|min|mins|minute|minutes)?\b/, (_m, n) => {
    minutes += parseInt(n, 10);
    return ' ';
  });
  const words = ` ${text.replace(/\s+/g, ' ').trim()} `;
  const all = ACTIVITY_KINDS.flatMap((k) => k.words.map((w) => ({ w, k }))).sort((a, b) => b.w.length - a.w.length);
  const hit = all.find((x) => words.includes(` ${x.w} `));
  const kind = hit?.k ?? (steps ? ACTIVITY_KINDS[0] : null);
  // Steps with no time: about 100 steps a minute of walking.
  if (!minutes && steps) minutes = Math.round(steps / 100);
  return { kind, minutes: Math.round(minutes), steps, strength: !!kind?.strength || /\bstrength|weights?\b/.test(words) };
}

/** Moderate-equivalent minutes: vigorous minutes count double (WHO guidance). */
export const activeMinutes = (a: Pick<Activity, 'minutes' | 'intensity'>) => (a.intensity === 'light' ? 0 : a.intensity === 'vigorous' ? a.minutes * 2 : a.minutes);

export const caloriesBurned = (a: Pick<Activity, 'kind' | 'minutes'>, weightKg: number) =>
  weightKg > 0 ? Math.round(kindById(a.kind).met * weightKg * (a.minutes / 60)) : null;

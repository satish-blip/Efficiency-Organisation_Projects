/**
 * Pre-Approved Historical Routines (10 full 24h / 7-day / 4-week templates).
 *
 * Design & governance rules:
 * - Fixed Okabe-Ito color-blind-friendly category palette (theme colors never override blocks).
 * - Pale categories (Work, Study, Social) always render a dark outline on light backgrounds.
 * - Dark mode flips Chores from #000000 (white text) to #E0E0E0 (black text).
 * - Every block carries an honest evidence Basis: 'documented' | 'adapted' | 'reconstructed'.
 * - Sleep floor is always >= 7h (420 min).
 * - Template titles never use real person names, and Golden Era Iron never names any living athlete.
 */
import { differenceInCalendarDays, parseISO } from 'date-fns';

export type RoutineCategory = 'sleep' | 'work' | 'study' | 'move' | 'meals' | 'reflect' | 'chores' | 'social';
/** 'custom' = written or changed by the person using Sundial; it never claims a historical source. */
export type RoutineBasis = 'documented' | 'adapted' | 'reconstructed' | 'custom';
export type RoutineGroup = 'Rest' | 'Focus' | 'Body' | 'Life';
export type RoutineGenre = 'Creative' | 'Scholarly' | 'Monastic' | 'Expedition' | 'Athletic' | 'Custom';

export interface RoutineCategoryMeta {
  id: RoutineCategory;
  label: string;
  fill: string;
  darkFill?: string;
  text: string;
  darkText?: string;
  paleOnLight?: boolean;
  group: RoutineGroup;
  covers: string;
}

/** Fixed Okabe-Ito color-blind-friendly palette. Always pair color with icon + text label. */
export const ROUTINE_CATEGORIES: Record<RoutineCategory, RoutineCategoryMeta> = {
  sleep: { id: 'sleep', label: 'Sleep', fill: '#0072B2', text: '#ffffff', group: 'Rest', covers: 'Night sleep and optional rest' },
  work: { id: 'work', label: 'Work', fill: '#E69F00', text: '#000000', paleOnLight: true, group: 'Focus', covers: 'Job, writing, studio, admin' },
  study: { id: 'study', label: 'Study', fill: '#56B4E9', text: '#000000', paleOnLight: true, group: 'Focus', covers: 'Reading, lessons, classes' },
  move: { id: 'move', label: 'Move', fill: '#D55E00', text: '#000000', group: 'Body', covers: 'Walks, training, sport' },
  meals: { id: 'meals', label: 'Meals', fill: '#009E73', text: '#000000', group: 'Body', covers: 'Meals, drinks, snacks' },
  reflect: { id: 'reflect', label: 'Reflect', fill: '#CC79A7', text: '#000000', group: 'Life', covers: 'Prayer, sitting, diary, planning' },
  chores: { id: 'chores', label: 'Chores', fill: '#000000', darkFill: '#E0E0E0', text: '#ffffff', darkText: '#000000', group: 'Life', covers: 'Washing, travel, cooking, cleaning' },
  social: { id: 'social', label: 'Social', fill: '#F0E442', text: '#000000', paleOnLight: true, group: 'Life', covers: 'Friends, family, play, free time' },
};

export const BASIS_META: Record<RoutineBasis, { short: 'D' | 'A' | 'R' | 'Y'; label: string; help: string }> = {
  documented: { short: 'D', label: 'Documented', help: 'A source supports the activity at about this time.' },
  adapted: { short: 'A', label: 'Adapted', help: 'Activity is documented; time, length, or content adjusted for health or modern life.' },
  reconstructed: { short: 'R', label: 'Reconstructed', help: 'Filled in to complete the 24-hour clock. Never shown as history.' },
  custom: { short: 'Y', label: 'Yours', help: 'Written or changed by you.' },
};

export interface RoutineBlock {
  /** Minutes from midnight [0..1440). */
  startMin: number;
  /** Minutes from midnight (0..1440]. */
  endMin: number;
  activity: string;
  category: RoutineCategory;
  basis: RoutineBasis;
}

export interface RoutineDayOverride {
  /** 0 = Mon, 1 = Tue, ..., 6 = Sun */
  weekday: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  dayType: string;
  basis: RoutineBasis;
  summary: string;
  overrides: RoutineBlock[];
}

export interface RoutineMonthWeek {
  week: 1 | 2 | 3 | 4;
  focus: string;
  switchOn: string;
  change: string;
  basis: RoutineBasis;
  /** Categories enabled during new-user Anchors ramp for this week. */
  anchorCategories: RoutineCategory[];
}

export interface RoutineTemplate {
  id: string;
  name: string;
  tagline: string;
  genre: RoutineGenre;
  categoryLabel: string;
  defaultWakeMinutes: number;
  defaultLightsOutMinutes: number;
  sleepHours: number;
  evidenceSummary: string;
  darHours: { d: number; a: number; r: number };
  adaptedNote: string;
  themePalette: { bg: string; surface: string; text: string; accent: string; accent2: string };
  clinicianPrompt?: boolean;
  scaledSession?: string;
  noReflectScoring?: boolean;
  dateBasedMonth?: boolean;
  baseDay: RoutineBlock[];
  week: RoutineDayOverride[];
  month: RoutineMonthWeek[];
}

/** A routine the person duplicated or built from scratch. Same shape as the built-in ten, so every view treats them alike. */
export interface CustomRoutine extends RoutineTemplate {
  custom: true;
  /** Built-in or custom routine it was duplicated from (null when built from scratch). */
  sourceName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ActiveRoutineConfig {
  routineId: string;
  wakeMinutes: number;
  mode: 'anchors' | 'full';
  weekNumber: 1 | 2 | 3 | 4;
  startDate: string;
  disabledBlockIds: string[];
  showOnToday: boolean;
  showOnCalendar: boolean;
}

export interface ResolvedRoutineBlock extends RoutineBlock {
  /**
   * The block's place in the routine as written, before the wake time moves it. So a block stays
   * switched off (or ticked) on every weekday and whatever the wake time.
   */
  id: string;
  /** How 2.6.0 and earlier named it (time shown and position), still read from saved data. */
  legacyId: string;
  enabled: boolean;
}

export interface ResolvedRoutineDay {
  dayType: string;
  dayBasis: RoutineBasis;
  blocks: ResolvedRoutineBlock[];
  sleepMinutes: number;
  groupMinutes: Record<RoutineGroup, number>;
}

/** Parse "HH:MM" (supporting "24:00") into minutes from midnight. */
export function hm(s: string): number {
  const [h, m] = s.split(':').map(Number);
  return h * 60 + m;
}

/** Format minutes [0..1440] as "HH:MM". */
export function fmtMin(min: number): string {
  const clamped = Math.max(0, Math.min(1440, Math.round(min)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function b(start: string, end: string, activity: string, category: RoutineCategory, basis: RoutineBasis): RoutineBlock {
  return { startMin: hm(start), endMin: hm(end), activity, category, basis };
}

export const ROUTINES: RoutineTemplate[] = [
  {
    id: 'high-desert-studio',
    name: 'High Desert Studio',
    tagline: 'Rise with the light, make one thing slowly, end under a big sky.',
    genre: 'Creative',
    categoryLabel: 'Artist',
    defaultWakeMinutes: hm('05:45'),
    defaultLightsOutMinutes: hm('21:30'),
    sleepHours: 8.25,
    evidenceSummary: 'Moderate. Order of the day is sound; three clock times come from one second-hand summary.',
    darHours: { d: 2.25, a: 16.75, r: 5 },
    adaptedNote: 'Evening snack added because supper at 16:30 leaves a long gap before breakfast. Household staff handled many chores historically.',
    themePalette: { bg: '#FAF6EF', surface: '#EADBC8', text: '#2B2320', accent: '#963A24', accent2: '#D9A09A' },
    baseDay: [
      b('00:00', '05:45', 'Sleep', 'sleep', 'adapted'),
      b('05:45', '06:15', 'Wake with first light, make tea, watch the sunrise', 'reflect', 'adapted'),
      b('06:15', '06:45', 'Half-hour walk; bring back one stone or photo', 'move', 'adapted'),
      b('06:45', '07:00', 'Wash and dress', 'chores', 'reconstructed'),
      b('07:00', '07:30', 'Breakfast: eggs, bread, fruit, coffee or tea', 'meals', 'documented'),
      b('07:30', '08:30', 'Tidy up and set out materials', 'chores', 'reconstructed'),
      b('08:30', '12:00', 'Studio session 1: one subject, no messages', 'work', 'adapted'),
      b('12:00', '13:00', 'Lunch', 'meals', 'documented'),
      b('13:00', '16:30', 'Studio session 2, with a short break each hour', 'work', 'adapted'),
      b('16:30', '17:15', 'Light early supper', 'meals', 'documented'),
      b('17:15', '18:30', 'Evening stroll or open-country drive', 'move', 'adapted'),
      b('18:30', '19:15', 'Watch the sunset or the stars', 'reflect', 'adapted'),
      b('19:15', '20:00', 'Evening snack and kitchen reset', 'meals', 'reconstructed'),
      b('20:00', '21:00', 'Classical music and reading', 'social', 'adapted'),
      b('21:00', '21:30', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('21:30', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      { weekday: 0, dayType: 'Studio day', basis: 'adapted', summary: 'Base studio rhythm', overrides: [] },
      { weekday: 1, dayType: 'Studio day', basis: 'adapted', summary: 'Base studio rhythm', overrides: [] },
      {
        weekday: 2,
        dayType: 'Garden and house day',
        basis: 'adapted',
        summary: 'Morning garden/errands; afternoon letters and admin',
        overrides: [
          b('08:30', '12:00', 'Garden, repairs or errands', 'chores', 'adapted'),
          b('13:00', '16:30', 'Letters and admin', 'work', 'adapted'),
        ],
      },
      { weekday: 3, dayType: 'Studio day', basis: 'adapted', summary: 'Base studio rhythm', overrides: [] },
      { weekday: 4, dayType: 'Studio day', basis: 'adapted', summary: 'Base studio rhythm', overrides: [] },
      {
        weekday: 5,
        dayType: 'Friend and bread day',
        basis: 'adapted',
        summary: 'Morning baking; afternoon with a friend',
        overrides: [
          b('08:30', '12:00', 'Bake a bread you have not tried', 'chores', 'adapted'),
          b('13:00', '16:30', 'Time with a friend', 'social', 'adapted'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Open day',
        basis: 'reconstructed',
        summary: 'Longer easy walk, free time, and weekly review',
        overrides: [
          b('08:30', '10:00', 'Longer easy walk with rests', 'move', 'reconstructed'),
          b('10:00', '12:00', 'Free time', 'social', 'reconstructed'),
          b('13:00', '16:30', 'Rest, read, look through the week’s work', 'social', 'reconstructed'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Choose one subject', switchOn: 'Wake time, morning walk, one 60-minute studio block', change: 'Make quick studies of the same subject', basis: 'adapted', anchorCategories: ['move', 'work'] },
      { week: 2, focus: 'Simplify it', switchOn: 'Full morning studio session, meal times', change: 'Repeat the subject with fewer details each day', basis: 'adapted', anchorCategories: ['move', 'work', 'meals'] },
      { week: 3, focus: 'Change the light', switchOn: 'Evening stroll and sky watching', change: 'Move one studio session to early or late light', basis: 'reconstructed', anchorCategories: ['move', 'work', 'meals', 'reflect'] },
      { week: 4, focus: 'Go outside', switchOn: 'Full base day on 3 to 5 days', change: 'Replace Sat and Sun with a day trip or sketching outing', basis: 'adapted', anchorCategories: ['move', 'work', 'meals', 'reflect', 'social'] },
    ],
  },
  {
    id: 'hotel-room-writer',
    name: 'Hotel Room Writer',
    tagline: 'Leave home, write in a bare room, come back to cook and edit.',
    genre: 'Creative',
    categoryLabel: 'Writer',
    defaultWakeMinutes: hm('05:30'),
    defaultLightsOutMinutes: hm('21:45'),
    sleepHours: 7.75,
    evidenceSummary: 'Strong for the working day (published interviews); none for bedtime.',
    darHours: { d: 12.17, a: 5.58, r: 6.25 },
    adaptedNote: 'Tea replaces mid-morning sherry; any plain desk or library replaces a rented room. Exercise and a 21:45 bedtime are modern additions.',
    themePalette: { bg: '#FFFDF5', surface: '#FFF3B0', text: '#1F2A44', accent: '#8A5A00', accent2: '#2E6B4F' },
    baseDay: [
      b('00:00', '05:30', 'Sleep', 'sleep', 'documented'),
      b('05:30', '06:00', 'Wake, wash and dress', 'chores', 'reconstructed'),
      b('06:00', '06:30', 'Coffee and breakfast', 'meals', 'adapted'),
      b('06:30', '07:00', 'Travel to a plain workspace: library, spare room or desk', 'chores', 'documented'),
      b('07:00', '07:20', 'Warm-up: read a poem or passage aloud', 'study', 'adapted'),
      b('07:20', '11:00', 'Write by hand, first session', 'work', 'documented'),
      b('11:00', '11:15', 'Tea or juice break; stretch', 'meals', 'adapted'),
      b('11:15', '12:30', 'Write, second session; cards or crossword when stuck', 'work', 'documented'),
      b('12:30', '13:00', 'Pack up and go home', 'chores', 'documented'),
      b('13:00', '13:45', 'Lunch', 'meals', 'reconstructed'),
      b('13:45', '14:30', 'Shower and unwind', 'chores', 'adapted'),
      b('14:30', '15:15', 'Walk or gentle exercise', 'move', 'reconstructed'),
      b('15:15', '17:00', 'Shop for food and cook', 'chores', 'adapted'),
      b('17:00', '17:45', 'Look over the morning’s pages', 'work', 'documented'),
      b('17:45', '18:30', 'Set the table and finish cooking', 'chores', 'reconstructed'),
      b('18:30', '19:30', 'Quiet, unhurried dinner', 'meals', 'adapted'),
      b('19:30', '20:30', 'Reread and cut the pages', 'work', 'adapted'),
      b('20:30', '21:15', 'Music, cards or family time', 'social', 'reconstructed'),
      b('21:15', '21:45', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('21:45', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      { weekday: 0, dayType: 'Writing day', basis: 'adapted', summary: 'Base writing rhythm', overrides: [] },
      { weekday: 1, dayType: 'Writing day', basis: 'adapted', summary: 'Base writing rhythm', overrides: [] },
      {
        weekday: 2,
        dayType: 'Writing and teaching day',
        basis: 'adapted',
        summary: 'Afternoon memorization or teaching session',
        overrides: [b('15:15', '17:00', 'Learn a poem by heart, or teach something', 'study', 'adapted')],
      },
      { weekday: 3, dayType: 'Writing day', basis: 'adapted', summary: 'Base writing rhythm', overrides: [] },
      {
        weekday: 4,
        dayType: 'Writing day with guests',
        basis: 'adapted',
        summary: 'Host dinner for friends in the evening',
        overrides: [b('18:30', '21:15', 'Dinner for friends, candles and music', 'social', 'adapted')],
      },
      {
        weekday: 5,
        dayType: 'Market and rest day',
        basis: 'reconstructed',
        summary: 'Food market, pleasure reading, and friends',
        overrides: [
          b('06:30', '11:00', 'Slow breakfast, food market, home jobs', 'chores', 'reconstructed'),
          b('11:15', '13:00', 'Read for pleasure', 'study', 'reconstructed'),
          b('17:00', '17:45', 'Free time', 'social', 'reconstructed'),
          b('19:30', '20:30', 'Friends or family', 'social', 'reconstructed'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Community day',
        basis: 'adapted',
        summary: 'Walk, community gathering, and weekly page plan',
        overrides: [
          b('06:30', '09:30', 'Slow morning and a walk', 'move', 'adapted'),
          b('09:30', '13:00', 'Worship, choir, volunteering or community group', 'reflect', 'adapted'),
          b('17:00', '17:45', 'Plan next week’s pages', 'work', 'adapted'),
          b('19:30', '20:30', 'Call someone you miss', 'social', 'adapted'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Find your room', switchOn: 'Wake time, plain workspace, one 45-minute writing block', change: 'Try two places and keep the plainer one', basis: 'reconstructed', anchorCategories: ['work'] },
      { week: 2, focus: 'Draft freely', switchOn: 'Full first writing session, meal times', change: 'Draft more than you need; do not edit before 17:00', basis: 'adapted', anchorCategories: ['work', 'meals'] },
      { week: 3, focus: 'Cut hard', switchOn: 'Evening edit and daily walk', change: 'Aim to keep about a third of what you drafted', basis: 'adapted', anchorCategories: ['work', 'meals', 'move'] },
      { week: 4, focus: 'Feed people', switchOn: 'Full base day on 3 to 5 days', change: 'Host one meal and read something aloud', basis: 'adapted', anchorCategories: ['work', 'meals', 'move', 'social'] },
    ],
  },
  {
    id: 'dawn-poet',
    name: 'Dawn Poet',
    tagline: 'Silence at sunrise, work outdoors, songs at dusk.',
    genre: 'Creative',
    categoryLabel: 'Poet & Educator',
    defaultWakeMinutes: hm('04:30'),
    defaultLightsOutMinutes: hm('21:00'),
    sleepHours: 7.5,
    evidenceSummary: 'Strong for the open-air school timetable; moderate for personal order of the day.',
    darHours: { d: 12.25, a: 11.25, r: 0.5 },
    adaptedNote: 'Merges personal dawn habits with the open-air school timetable and protects 7.5 hours of sleep with lights-out at 21:00.',
    themePalette: { bg: '#FFF9EC', surface: '#F8E3A1', text: '#3A1F14', accent: '#A23C16', accent2: '#4F7A3A' },
    baseDay: [
      b('00:00', '04:30', 'Sleep', 'sleep', 'documented'),
      b('04:30', '05:00', 'Make the bed, sweep the room', 'chores', 'adapted'),
      b('05:00', '05:30', 'Light exercise outdoors', 'move', 'adapted'),
      b('05:30', '06:00', 'Bathe and dress', 'chores', 'adapted'),
      b('06:00', '06:15', 'Sit silently, facing east if you can', 'reflect', 'documented'),
      b('06:15', '07:00', 'Breakfast around sunrise', 'meals', 'adapted'),
      b('07:00', '10:30', 'Write or make, outdoors or by a window', 'work', 'adapted'),
      b('10:30', '11:30', 'Language lesson, given or taken', 'study', 'adapted'),
      b('11:30', '12:30', 'Main meal: rice, lentils, vegetables', 'meals', 'documented'),
      b('12:30', '14:00', 'Quiet indoor study in the heat of the day; rest if needed', 'study', 'documented'),
      b('14:00', '16:00', 'Painting, letters or a second work session', 'work', 'adapted'),
      b('16:00', '16:30', 'Tea and a snack', 'meals', 'adapted'),
      b('16:30', '17:45', 'Games, gardening or a walk', 'move', 'documented'),
      b('17:45', '18:00', 'Silence at sunset', 'reflect', 'adapted'),
      b('18:00', '19:00', 'Songs, stories or a play reading', 'social', 'adapted'),
      b('19:00', '19:45', 'Dinner', 'meals', 'documented'),
      b('19:45', '20:30', 'Read aloud or look at the stars', 'social', 'adapted'),
      b('20:30', '21:00', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('21:00', '24:00', 'Sleep', 'sleep', 'documented'),
    ],
    week: [
      { weekday: 0, dayType: 'Work day', basis: 'adapted', summary: 'Base open-air rhythm', overrides: [] },
      { weekday: 1, dayType: 'Work day', basis: 'adapted', summary: 'Base open-air rhythm', overrides: [] },
      {
        weekday: 2,
        dayType: 'Rest and gathering day',
        basis: 'documented',
        summary: 'Morning reflection, music, afternoon rest, tea with friends',
        overrides: [
          b('07:00', '08:30', 'Reflection with song or reading (prayer optional)', 'reflect', 'documented'),
          b('08:30', '11:30', 'Singing or music lesson', 'social', 'documented'),
          b('14:00', '16:00', 'Free time or a nap', 'social', 'documented'),
          b('16:00', '18:00', 'Tea with friends, music and talk', 'social', 'documented'),
        ],
      },
      { weekday: 3, dayType: 'Work day', basis: 'adapted', summary: 'Base open-air rhythm', overrides: [] },
      { weekday: 4, dayType: 'Work day', basis: 'adapted', summary: 'Base open-air rhythm', overrides: [] },
      {
        weekday: 5,
        dayType: 'Work day with performance',
        basis: 'adapted',
        summary: 'Evening sharing of something you made',
        overrides: [b('18:00', '19:00', 'Perform or share something you made', 'social', 'adapted')],
      },
      {
        weekday: 6,
        dayType: 'Lighter work day',
        basis: 'reconstructed',
        summary: 'Afternoon gardening or planting',
        overrides: [b('14:00', '16:00', 'Gardening or planting', 'move', 'reconstructed')],
      },
    ],
    month: [
      { week: 1, focus: 'Greet the sun', switchOn: 'Wake time, 5 to 15 minutes of silence', change: 'Sit in the same place each morning', basis: 'adapted', anchorCategories: ['reflect'] },
      { week: 2, focus: 'Work outdoors', switchOn: 'Main writing block, meal times', change: 'Take one work session outside on three days', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals'] },
      { week: 3, focus: 'Sing and walk', switchOn: 'Evening songs or stories', change: 'Add a moonlit walk near the full moon', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'move', 'social'] },
      { week: 4, focus: 'Mark the season', switchOn: 'Full base day on 3 to 5 days', change: 'Hold a small seasonal celebration or plant something', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'move', 'social', 'study'] },
    ],
  },
  {
    id: 'fixed-hour-scholar',
    name: 'Fixed-Hour Scholar',
    tagline: 'Same start, one long shared table, one walk alone.',
    genre: 'Scholarly',
    categoryLabel: 'Philosopher',
    defaultWakeMinutes: hm('04:55'),
    defaultLightsOutMinutes: hm('21:30'),
    sleepHours: 7.42,
    evidenceSummary: 'Strong, almost hour by hour (composite of late-life memoir and university records).',
    darHours: { d: 14.17, a: 7.33, r: 2.5 },
    adaptedNote: 'Bedtime moved 30 min earlier to ensure >7h sleep; breakfast and light supper added; lunch capped at 2.5h with no alcohol or tobacco.',
    themePalette: { bg: '#F7F3EA', surface: '#E4D6BC', text: '#1E1B18', accent: '#6B4423', accent2: '#C99A1E' },
    baseDay: [
      b('00:00', '04:55', 'Sleep', 'sleep', 'documented'),
      b('04:55', '05:15', 'Get up at the first call; tea and a five-minute plan', 'reflect', 'adapted'),
      b('05:15', '06:30', 'Prepare the day’s teaching or hardest reading', 'study', 'documented'),
      b('06:30', '07:00', 'Breakfast, wash and dress', 'meals', 'reconstructed'),
      b('07:00', '08:00', 'Teach, present or lead a meeting', 'work', 'documented'),
      b('08:00', '10:15', 'Deep writing, session 1', 'work', 'documented'),
      b('10:15', '10:30', 'Stretch break', 'move', 'reconstructed'),
      b('10:30', '12:45', 'Deep writing, session 2', 'work', 'documented'),
      b('12:45', '13:00', 'Stop work, dress, lay the table', 'chores', 'documented'),
      b('13:00', '15:30', 'Long shared lunch, good conversation, no shop talk', 'meals', 'adapted'),
      b('15:30', '16:45', 'Walk alone at an easy pace', 'move', 'adapted'),
      b('16:45', '18:00', 'Errands and housework', 'chores', 'reconstructed'),
      b('18:00', '19:00', 'Read', 'study', 'documented'),
      b('19:00', '19:30', 'Light supper', 'meals', 'reconstructed'),
      b('19:30', '20:00', 'Sit at the window at dusk and think', 'reflect', 'adapted'),
      b('20:00', '21:15', 'Evening study and notes for tomorrow', 'study', 'documented'),
      b('21:15', '21:30', 'Stop all demanding thought', 'reflect', 'adapted'),
      b('21:30', '24:00', 'Sleep', 'sleep', 'adapted'),
    ],
    week: [
      { weekday: 0, dayType: 'Lecture day', basis: 'documented', summary: 'Base scholar schedule', overrides: [] },
      { weekday: 1, dayType: 'Lecture day', basis: 'documented', summary: 'Base scholar schedule', overrides: [] },
      {
        weekday: 2,
        dayType: 'Long-class day',
        basis: 'documented',
        summary: 'Early writing then broad-subject study',
        overrides: [
          b('07:00', '08:00', 'Writing', 'work', 'documented'),
          b('08:00', '10:15', 'Teach or study a broad subject such as geography', 'study', 'documented'),
        ],
      },
      { weekday: 3, dayType: 'Lecture day', basis: 'documented', summary: 'Base scholar schedule', overrides: [] },
      { weekday: 4, dayType: 'Lecture day', basis: 'documented', summary: 'Base scholar schedule', overrides: [] },
      {
        weekday: 5,
        dayType: 'Review day',
        basis: 'documented',
        summary: 'Weekly review with questions + broad study',
        overrides: [
          b('07:00', '08:00', 'Review the week with questions', 'study', 'documented'),
          b('08:00', '10:15', 'Teach or study a broad subject', 'study', 'documented'),
        ],
      },
      {
        weekday: 6,
        dayType: 'No-lecture day',
        basis: 'reconstructed',
        summary: 'Slow start, personal project, cooking for guests, light week plan',
        overrides: [
          b('05:15', '06:30', 'Slow start, free reading', 'study', 'reconstructed'),
          b('07:00', '10:15', 'Personal project or rest', 'social', 'reconstructed'),
          b('10:30', '12:45', 'Cook for guests', 'chores', 'reconstructed'),
          b('20:00', '21:15', 'Plan the week lightly', 'reflect', 'reconstructed'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Fix the start', switchOn: 'Wake time, tea and plan, bedtime', change: 'Hold the same start all seven days', basis: 'adapted', anchorCategories: ['reflect'] },
      { week: 2, focus: 'Protect the morning', switchOn: 'Deep writing sessions, meal times', change: 'Ordinary term week', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals'] },
      { week: 3, focus: 'Fill the table', switchOn: 'Long lunch once or twice, solo walk', change: 'Invite two or more guests to one lunch', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'move'] },
      { week: 4, focus: 'Vacation week', switchOn: 'Full base day on 3 to 5 days', change: 'Drop the 07:00 teaching block for writing + one country outing', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'move', 'study'] },
    ],
  },
  {
    id: 'lamplight-stoic',
    name: 'Lamplight Stoic',
    tagline: 'Prepare your mind, do your duty, answer for the day.',
    genre: 'Scholarly',
    categoryLabel: 'Philosopher',
    defaultWakeMinutes: hm('05:00'),
    defaultLightsOutMinutes: hm('21:30'),
    sleepHours: 7.5,
    evidenceSummary: 'Weak as a full day. Two letters from youth plus scattered facts; the 24h clock is reconstructed.',
    darHours: { d: 0, a: 15, r: 9 },
    adaptedNote: 'Study shortened to protect 7.5h sleep; regular meals replace austere fasting; youthful exercise becomes ordinary strength/walking.',
    themePalette: { bg: '#F4EFE6', surface: '#DDD6CB', text: '#2A2230', accent: '#6A2C5B', accent2: '#8C6A2F' },
    baseDay: [
      b('00:00', '05:00', 'Sleep', 'sleep', 'reconstructed'),
      b('05:00', '05:15', 'Morning preparation: expect difficult people, recall your purpose', 'reflect', 'adapted'),
      b('05:15', '07:00', 'Read and take notes by lamplight', 'study', 'adapted'),
      b('07:00', '07:30', 'Breakfast', 'meals', 'reconstructed'),
      b('07:30', '08:00', 'Wash and dress', 'chores', 'reconstructed'),
      b('08:00', '08:30', 'Slow walk', 'move', 'adapted'),
      b('08:30', '09:00', 'Greet your household, answer urgent messages', 'social', 'adapted'),
      b('09:00', '12:00', 'Main duty: hear every side, then decide', 'work', 'adapted'),
      b('12:00', '12:45', 'Proper midday meal', 'meals', 'adapted'),
      b('12:45', '13:30', 'Short rest (optional)', 'sleep', 'adapted'),
      b('13:30', '15:00', 'Letters and paperwork', 'work', 'adapted'),
      b('15:00', '16:15', 'Strength, running or a ball game', 'move', 'adapted'),
      b('16:15', '17:00', 'Bath or shower', 'chores', 'adapted'),
      b('17:00', '18:00', 'Unhurried talk with family', 'social', 'adapted'),
      b('18:00', '19:00', 'Evening meal', 'meals', 'adapted'),
      b('19:00', '20:30', 'Read, or finish light work', 'study', 'adapted'),
      b('20:30', '21:00', 'Write a short account of the day to a friend', 'reflect', 'adapted'),
      b('21:00', '21:30', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('21:30', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      { weekday: 0, dayType: 'Court day', basis: 'adapted', summary: 'Base duty rhythm', overrides: [] },
      { weekday: 1, dayType: 'Court day', basis: 'adapted', summary: 'Base duty rhythm', overrides: [] },
      { weekday: 2, dayType: 'Court day', basis: 'adapted', summary: 'Base duty rhythm', overrides: [] },
      { weekday: 3, dayType: 'Court day', basis: 'adapted', summary: 'Base duty rhythm', overrides: [] },
      {
        weekday: 4,
        dayType: 'Council day',
        basis: 'adapted',
        summary: 'Shared decisions and clear all correspondence',
        overrides: [
          b('09:00', '12:00', 'Group meeting or shared decisions', 'work', 'adapted'),
          b('13:30', '15:00', 'Clear all outstanding letters', 'work', 'adapted'),
        ],
      },
      {
        weekday: 5,
        dayType: 'Festival day',
        basis: 'adapted',
        summary: 'Market, public event, and free time',
        overrides: [
          b('09:00', '12:00', 'Market, show or public event', 'social', 'adapted'),
          b('13:30', '15:00', 'Free time', 'social', 'adapted'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Villa day',
        basis: 'adapted',
        summary: 'Outdoor hike/work, couch reading, gentle stretch',
        overrides: [
          b('09:00', '12:00', 'Hike, ride or harvest work', 'move', 'adapted'),
          b('13:30', '15:00', 'Read on the couch', 'study', 'adapted'),
          b('15:00', '16:15', 'Gentle stretch or rest', 'move', 'adapted'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Plan', switchOn: 'Wake time, morning preparation', change: 'Day 1: set the month’s aims. Day 5: check in', basis: 'adapted', anchorCategories: ['reflect'] },
      { week: 2, focus: 'Work', switchOn: 'Main duty block, meal times', change: 'Day 13: review the first half', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals'] },
      { week: 3, focus: 'Endure', switchOn: 'Evening account, exercise', change: 'Take on the task you have been avoiding', basis: 'reconstructed', anchorCategories: ['reflect', 'work', 'meals', 'move'] },
      { week: 4, focus: 'Withdraw', switchOn: 'Full base day on 3 to 5 days', change: 'Work half days and add a second villa day', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'move', 'study'] },
    ],
  },
  {
    id: 'hours-of-the-abbey',
    name: 'Hours of the Abbey',
    tagline: 'Pray, read and work in turn, and let the bell end each task.',
    genre: 'Monastic',
    categoryLabel: 'Monastic (Christian)',
    defaultWakeMinutes: hm('04:50'),
    defaultLightsOutMinutes: hm('21:15'),
    sleepHours: 7.58,
    evidenceSummary: 'Strong for the order (the Rule); clock times come from one living abbey.',
    darHours: { d: 18.25, a: 2.58, r: 3.17 },
    adaptedNote: 'Secular wording sits beside each reflection block; fast days become simple normal-portion meals. Prayer/reflection blocks are never scored or streaked.',
    themePalette: { bg: '#F5F0E3', surface: '#D9D6CE', text: '#1A1A1A', accent: '#7A1F2B', accent2: '#B8892B' },
    noReflectScoring: true,
    baseDay: [
      b('00:00', '04:50', 'Sleep', 'sleep', 'documented'),
      b('04:50', '05:15', 'Rise, wash and dress in quiet', 'chores', 'reconstructed'),
      b('05:15', '06:15', 'Early psalms, or silent reading', 'reflect', 'documented'),
      b('06:15', '06:50', 'Morning prayer, or reflection at daybreak', 'reflect', 'documented'),
      b('06:50', '08:00', 'Service, or a quiet walk', 'reflect', 'adapted'),
      b('08:00', '09:00', 'Short prayer and breakfast', 'meals', 'documented'),
      b('09:00', '10:00', 'Slow reading of one short text', 'study', 'documented'),
      b('10:00', '10:15', 'Mid-morning pause', 'reflect', 'documented'),
      b('10:15', '11:15', 'Focused work', 'work', 'adapted'),
      b('11:15', '12:50', 'Study or work', 'work', 'documented'),
      b('12:50', '14:00', 'Midday pause and lunch', 'meals', 'documented'),
      b('14:00', '14:35', 'Recreation and conversation', 'social', 'documented'),
      b('14:35', '15:00', 'Afternoon pause', 'reflect', 'documented'),
      b('15:00', '18:00', 'Manual work: garden, repairs, cleaning', 'chores', 'documented'),
      b('18:00', '18:30', 'Evening prayer or gratitude', 'reflect', 'documented'),
      b('18:30', '19:00', 'Silence', 'reflect', 'documented'),
      b('19:00', '19:30', 'Reading or a talk', 'study', 'documented'),
      b('19:30', '20:25', 'Dinner and washing up', 'meals', 'documented'),
      b('20:25', '20:50', 'Night prayer, or a closing reflection', 'reflect', 'documented'),
      b('20:50', '21:15', 'Silence; get ready for bed', 'chores', 'adapted'),
      b('21:15', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      {
        weekday: 0,
        dayType: 'Start of the cycle',
        basis: 'adapted',
        summary: 'Begin the week’s reading at page one',
        overrides: [b('09:00', '10:00', 'Begin the week’s reading at the first page', 'study', 'adapted')],
      },
      { weekday: 1, dayType: 'Ordinary day', basis: 'documented', summary: 'Base monastic rhythm', overrides: [] },
      {
        weekday: 2,
        dayType: 'Simple-meal day',
        basis: 'adapted',
        summary: 'Simple meatless lunch, normal portion',
        overrides: [b('12:50', '14:00', 'Simple meatless lunch, normal portion', 'meals', 'adapted')],
      },
      { weekday: 3, dayType: 'Ordinary day', basis: 'documented', summary: 'Base monastic rhythm', overrides: [] },
      {
        weekday: 4,
        dayType: 'Simple-meal day',
        basis: 'adapted',
        summary: 'Simple meatless lunch, normal portion',
        overrides: [b('12:50', '14:00', 'Simple meatless lunch, normal portion', 'meals', 'adapted')],
      },
      {
        weekday: 5,
        dayType: 'Handover day',
        basis: 'adapted',
        summary: 'Deep-clean kitchen and hand over next week’s chores',
        overrides: [b('15:00', '18:00', 'Deep-clean kitchen, wash towels, hand over next week’s chores', 'chores', 'adapted')],
      },
      {
        weekday: 6,
        dayType: 'Rest and reading day',
        basis: 'documented',
        summary: 'Longer reading, free time, and early evening reflection',
        overrides: [
          b('10:15', '12:50', 'Longer reading, worship or rest', 'study', 'documented'),
          b('15:00', '17:00', 'Free time, family, a walk', 'social', 'documented'),
          b('17:00', '18:30', 'Early evening prayer or reflection', 'reflect', 'documented'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Kitchen week', switchOn: 'Wake time, one 10-minute pause', change: 'You cook and clean for the household', basis: 'adapted', anchorCategories: ['reflect'] },
      { week: 2, focus: 'Reader week', switchOn: 'Work block with a fixed stop, meal times', change: 'Read aloud at one meal a day', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals'] },
      { week: 3, focus: 'Guest week', switchOn: 'Daily slow reading', change: 'Host someone or check in on a neighbour', basis: 'reconstructed', anchorCategories: ['reflect', 'work', 'meals', 'study'] },
      { week: 4, focus: 'Rest from duty', switchOn: 'Full base day on 3 to 5 days', change: 'No extra role; finish the month’s one book', basis: 'adapted', anchorCategories: ['reflect', 'work', 'meals', 'study', 'chores'] },
    ],
  },
  {
    id: 'zen-temple-day',
    name: 'Zen Temple Day',
    tagline: 'Sit, sweep, cook and rest, each with full attention.',
    genre: 'Monastic',
    categoryLabel: 'Monastic (Buddhist)',
    defaultWakeMinutes: hm('04:30'),
    defaultLightsOutMinutes: hm('21:00'),
    sleepHours: 7.5,
    evidenceSummary: 'Strong for wake, lights-out, and the documented monthly date cycle; moderate for afternoon.',
    darHours: { d: 9.08, a: 12.67, r: 2.25 },
    adaptedNote: 'Uses the 04:30 winter wake time year-round (7.5h sleep) and caps evening sitting at 40 min. Follows calendar dates (4/9 care days, 3/8/13/18/23/28 cleaning days). Sitting is never scored or streaked.',
    themePalette: { bg: '#F8F6F0', surface: '#DDE3D3', text: '#1C1C1A', accent: '#2F4F3A', accent2: '#B5792A' },
    noReflectScoring: true,
    dateBasedMonth: true,
    baseDay: [
      b('00:00', '04:30', 'Sleep', 'sleep', 'adapted'),
      b('04:30', '04:45', 'Rise, wash your face quietly', 'chores', 'adapted'),
      b('04:45', '05:30', 'Quiet sitting, up to 40 minutes', 'reflect', 'adapted'),
      b('05:30', '06:15', 'Morning service, or a short reading aloud', 'reflect', 'documented'),
      b('06:15', '07:00', 'Gentle stretching', 'move', 'reconstructed'),
      b('07:00', '07:45', 'Breakfast of rice porridge, eaten in silence', 'meals', 'documented'),
      b('07:45', '08:30', 'Clean one room by hand', 'chores', 'documented'),
      b('08:30', '11:00', 'Work period: one task at a time', 'work', 'documented'),
      b('11:00', '11:20', 'Midday pause', 'reflect', 'documented'),
      b('11:20', '12:00', 'Reading or a talk', 'study', 'adapted'),
      b('12:00', '12:45', 'Lunch: rice, soup, vegetables', 'meals', 'adapted'),
      b('12:45', '13:30', 'Break and a walk outdoors', 'move', 'adapted'),
      b('13:30', '15:30', 'Afternoon work period', 'work', 'adapted'),
      b('15:30', '16:00', 'Tea', 'social', 'adapted'),
      b('16:00', '16:30', 'Late-afternoon pause, or five quiet minutes and tidy desk', 'reflect', 'adapted'),
      b('16:30', '17:30', 'Personal tasks', 'chores', 'reconstructed'),
      b('17:30', '18:00', 'Supper', 'meals', 'adapted'),
      b('18:00', '19:00', 'Free hour', 'social', 'documented'),
      b('19:00', '19:40', 'Evening sitting, up to 40 minutes', 'reflect', 'adapted'),
      b('19:40', '20:30', 'Reading or a recorded talk', 'study', 'adapted'),
      b('20:30', '21:00', 'Bath, dim lights, screens off', 'chores', 'reconstructed'),
      b('21:00', '24:00', 'Sleep', 'sleep', 'documented'),
    ],
    week: [
      {
        weekday: 0,
        dayType: 'Date 1: Opening day',
        basis: 'adapted',
        summary: 'Set one intention for the month',
        overrides: [b('05:30', '06:15', 'Opening ceremony: set one intention for the month', 'reflect', 'adapted')],
      },
      { weekday: 1, dayType: 'Date 2: Ordinary day', basis: 'documented', summary: 'Base temple rhythm', overrides: [] },
      {
        weekday: 2,
        dayType: 'Date 3: Cleaning day',
        basis: 'adapted',
        summary: 'Thorough afternoon cleaning',
        overrides: [b('13:30', '15:30', 'Thorough cleaning', 'chores', 'adapted')],
      },
      {
        weekday: 3,
        dayType: 'Date 4: Care day (no sitting or work period)',
        basis: 'documented',
        summary: 'Slow start, laundry/mending, long bath, free time',
        overrides: [
          b('04:45', '05:30', 'Slow start', 'social', 'documented'),
          b('08:30', '11:00', 'Laundry, mending, haircut, nails', 'chores', 'documented'),
          b('13:30', '15:30', 'Long bath and personal errands', 'chores', 'documented'),
          b('19:00', '19:40', 'Free time', 'social', 'documented'),
        ],
      },
      {
        weekday: 4,
        dayType: 'Date 5: Kitchen thanks day',
        basis: 'adapted',
        summary: 'Cook supper with care and express gratitude',
        overrides: [b('16:30', '17:30', 'Cook supper with care and thank whoever cooks for you', 'chores', 'adapted')],
      },
      { weekday: 5, dayType: 'Date 6: Ordinary day', basis: 'documented', summary: 'Base temple rhythm', overrides: [] },
      { weekday: 6, dayType: 'Date 7: Ordinary day', basis: 'documented', summary: 'Base temple rhythm', overrides: [] },
    ],
    month: [
      { week: 1, focus: 'Begin (days 1–7)', switchOn: 'Wake time, 5 to 10 minutes of sitting', change: 'Opening day 1; cleaning day 3; care day 4', basis: 'documented', anchorCategories: ['reflect'] },
      { week: 2, focus: 'Settle (days 8–14)', switchOn: 'One undistracted work period, meal times', change: 'Cleaning days 8 & 13; care days 9 & 14; house rules day 11', basis: 'documented', anchorCategories: ['reflect', 'work', 'meals'] },
      { week: 3, focus: 'Renew (days 15–21)', switchOn: 'Morning cleaning, evening sitting', change: 'Mid-month renewal day 15; cleaning day 18; care day 19; house rules day 21', basis: 'documented', anchorCategories: ['reflect', 'work', 'meals', 'chores'] },
      { week: 4, focus: 'Complete (days 22–28+)', switchOn: 'Full base day on 3 to 5 days', change: 'Cleaning days 23 & 28; care days 24 & 29', basis: 'documented', anchorCategories: ['reflect', 'work', 'meals', 'chores', 'study'] },
    ],
  },
  {
    id: 'polar-winter-camp',
    name: 'Polar Winter Camp',
    tagline: 'Fixed meals, shared jobs and good company through the dark.',
    genre: 'Expedition',
    categoryLabel: 'Expedition',
    defaultWakeMinutes: hm('08:30'),
    defaultLightsOutMinutes: hm('23:30'),
    sleepHours: 9,
    evidenceSummary: 'Strong for the four fixed meal times and crew life; none for bedtime.',
    darHours: { d: 11.5, a: 11, r: 1.5 },
    adaptedNote: 'Suits holidays, recovery weeks, or dark winters. Full-time workers can replace 09:45–18:00 with their job and keep the fixed meals and evenings. Cocoa replaces grog.',
    themePalette: { bg: '#0E1B2C', surface: '#1B2E45', text: '#EEF4F8', accent: '#F2B45A', accent2: '#E8A6A1' },
    baseDay: [
      b('00:00', '08:30', 'Sleep', 'sleep', 'documented'),
      b('08:30', '09:00', 'Get up, wash and dress', 'chores', 'reconstructed'),
      b('09:00', '09:45', 'Breakfast, on time and together', 'meals', 'documented'),
      b('09:45', '11:30', 'Dog walk or other outdoor exercise', 'move', 'adapted'),
      b('11:30', '13:00', 'Main job of the day', 'work', 'adapted'),
      b('13:00', '13:45', 'Lunch', 'meals', 'documented'),
      b('13:45', '16:00', 'Reading or a hobby project', 'study', 'adapted'),
      b('16:00', '16:30', 'Tea', 'meals', 'documented'),
      b('16:30', '18:00', 'Log the weather, check supplies, fix one thing', 'chores', 'adapted'),
      b('18:00', '19:00', 'Dinner', 'meals', 'documented'),
      b('19:00', '21:00', 'Chess, cards, songs or a film', 'social', 'adapted'),
      b('21:00', '22:00', 'Diary', 'reflect', 'adapted'),
      b('22:00', '22:15', 'Ten-minute home check: heating, doors, tomorrow’s kit', 'chores', 'adapted'),
      b('22:15', '23:00', 'Cocoa and quiet talk', 'social', 'adapted'),
      b('23:00', '23:30', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('23:30', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      { weekday: 0, dayType: 'Ordinary day', basis: 'adapted', summary: 'Base camp rhythm', overrides: [] },
      {
        weekday: 1,
        dayType: 'Team-game day',
        basis: 'adapted',
        summary: 'Daylight outdoor team game',
        overrides: [b('13:45', '15:00', 'Football or another outdoor game in daylight', 'move', 'adapted')],
      },
      {
        weekday: 2,
        dayType: 'Scrub day',
        basis: 'adapted',
        summary: 'Clean shared rooms together',
        overrides: [b('11:30', '13:00', 'Clean the shared rooms together', 'chores', 'adapted')],
      },
      { weekday: 3, dayType: 'Ordinary day', basis: 'adapted', summary: 'Base camp rhythm', overrides: [] },
      {
        weekday: 4,
        dayType: 'Team-game day',
        basis: 'adapted',
        summary: 'Daylight outdoor team game',
        overrides: [b('13:45', '15:00', 'Football or another outdoor game in daylight', 'move', 'adapted')],
      },
      {
        weekday: 5,
        dayType: 'Toast night',
        basis: 'adapted',
        summary: 'Lighter clean and evening cocoa toast',
        overrides: [
          b('11:30', '13:00', 'Second, lighter clean', 'chores', 'adapted'),
          b('22:15', '23:00', 'Cocoa toast to people far away', 'social', 'adapted'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Music night',
        basis: 'adapted',
        summary: 'Call home and evening music with diaries',
        overrides: [
          b('11:30', '13:00', 'Rest or call home', 'social', 'adapted'),
          b('19:00', '21:00', 'Listen to records together, diaries out', 'social', 'adapted'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Set the watch', switchOn: 'Wake time, four fixed meals', change: 'Share out jobs for the month', basis: 'reconstructed', anchorCategories: ['meals'] },
      { week: 2, focus: 'Build the team', switchOn: 'Daily outdoor exercise', change: 'Everyone teaches one skill or book', basis: 'adapted', anchorCategories: ['meals', 'move'] },
      { week: 3, focus: 'Lantern talk', switchOn: 'Evening games, diary', change: 'One slide or photo talk about a place you know', basis: 'adapted', anchorCategories: ['meals', 'move', 'social', 'reflect'] },
      { week: 4, focus: 'Midwinter party', switchOn: 'Full base day on 3 to 5 days', change: 'A holiday with your best dinner, songs and a silly race', basis: 'adapted', anchorCategories: ['meals', 'move', 'social', 'reflect', 'work'] },
    ],
  },
  {
    id: 'after-work-intervals',
    name: 'After-Work Intervals',
    tagline: 'Do your job, then run short, brisk and often.',
    genre: 'Athletic',
    categoryLabel: 'Running',
    defaultWakeMinutes: hm('06:00'),
    defaultLightsOutMinutes: hm('22:00'),
    sleepHours: 8,
    evidenceSummary: 'Strong for the interval training concept; no documented clock times.',
    darHours: { d: 0, a: 3.25, r: 20.75 },
    adaptedNote: 'At most two interval days per week, two rest days, and no twice-daily training. All clock times are reconstructed for a modern workday.',
    clinicianPrompt: true,
    scaledSession: 'New runners: 4–6 × (1 min brisk, 2 min walk). Regular runners: 6–10 × 400m with 200m easy jog. Always include 10 min easy warm-up & cool-down.',
    themePalette: { bg: '#FAFAF7', surface: '#E8DCC6', text: '#2A211B', accent: '#B3202A', accent2: '#2F5D46' },
    baseDay: [
      b('00:00', '06:00', 'Sleep', 'sleep', 'reconstructed'),
      b('06:00', '06:30', 'Wake, wash and dress', 'chores', 'reconstructed'),
      b('06:30', '07:00', 'Breakfast', 'meals', 'reconstructed'),
      b('07:00', '07:30', 'Commute', 'chores', 'reconstructed'),
      b('07:30', '12:00', 'Job, morning', 'work', 'reconstructed'),
      b('12:00', '12:45', 'Lunch', 'meals', 'reconstructed'),
      b('12:45', '16:30', 'Job, afternoon', 'work', 'reconstructed'),
      b('16:30', '17:00', 'Snack and change', 'meals', 'reconstructed'),
      b('17:00', '17:30', 'Walk to the track or park', 'move', 'adapted'),
      b('17:30', '18:30', 'Interval session (scaled)', 'move', 'adapted'),
      b('18:30', '19:00', 'Shower and stretch', 'chores', 'reconstructed'),
      b('19:00', '19:45', 'Dinner', 'meals', 'reconstructed'),
      b('19:45', '21:00', 'Friends, stories, family', 'social', 'adapted'),
      b('21:00', '21:30', 'One line on how your body feels', 'reflect', 'adapted'),
      b('21:30', '22:00', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('22:00', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      {
        weekday: 0,
        dayType: 'Rest day',
        basis: 'reconstructed',
        summary: 'Rest or gentle evening walk',
        overrides: [b('17:00', '18:30', 'Rest or a gentle walk', 'social', 'reconstructed')],
      },
      { weekday: 1, dayType: 'Interval day', basis: 'adapted', summary: 'Scaled interval session after work', overrides: [] },
      {
        weekday: 2,
        dayType: 'Easy and strength day',
        basis: 'reconstructed',
        summary: '20–30 min easy movement + basic strength',
        overrides: [b('17:30', '18:30', '20 to 30 minutes easy, then basic strength', 'move', 'reconstructed')],
      },
      { weekday: 3, dayType: 'Interval day (new runners: easy walk/jog)', basis: 'adapted', summary: 'Second scaled interval day', overrides: [] },
      {
        weekday: 4,
        dayType: 'Rest day',
        basis: 'reconstructed',
        summary: 'Rest or see friends',
        overrides: [b('17:00', '18:30', 'Rest or see friends', 'social', 'reconstructed')],
      },
      {
        weekday: 5,
        dayType: 'Strength and home day',
        basis: 'reconstructed',
        summary: 'Home jobs, free time, and full-body basic strength',
        overrides: [
          b('07:00', '12:00', 'Home jobs and errands', 'chores', 'reconstructed'),
          b('12:45', '16:30', 'Free time', 'social', 'reconstructed'),
          b('17:30', '18:30', 'Basic strength, all major muscle groups', 'move', 'reconstructed'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Easy long day',
        basis: 'adapted',
        summary: 'Slow start, 45–60 min easy jog/walk, family time',
        overrides: [
          b('07:00', '08:30', 'Slow start', 'social', 'adapted'),
          b('08:30', '09:30', '45 to 60 minutes easy jogging or walking, plus exercises', 'move', 'adapted'),
          b('09:30', '12:00', 'Family or free time', 'social', 'adapted'),
          b('12:45', '16:30', 'Free time', 'social', 'adapted'),
          b('17:00', '18:30', 'Rest', 'social', 'adapted'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Learn the rhythm', switchOn: 'Wake time, two evening walks or easy runs', change: 'Intervals on Tuesday only', basis: 'reconstructed', anchorCategories: ['move'] },
      { week: 2, focus: 'Add repeats', switchOn: 'Tuesday intervals, meal times', change: 'Add one or two repeats if last week felt easy', basis: 'reconstructed', anchorCategories: ['move', 'meals'] },
      { week: 3, focus: 'Hold steady', switchOn: 'Thursday intervals, strength day', change: 'Same repeats, smoother effort', basis: 'reconstructed', anchorCategories: ['move', 'meals', 'reflect'] },
      { week: 4, focus: 'Ease and test', switchOn: 'Full base day on 3 to 5 days', change: 'Halve repeats; finish with a relaxed 5 km or timed mile', basis: 'reconstructed', anchorCategories: ['move', 'meals', 'reflect', 'work'] },
    ],
  },
  {
    id: 'golden-era-iron',
    name: 'Golden Era Iron',
    tagline: 'Lift with purpose, work a real job, study at night.',
    genre: 'Athletic',
    categoryLabel: 'Strength',
    defaultWakeMinutes: hm('06:00'),
    defaultLightsOutMinutes: hm('22:00'),
    sleepHours: 8,
    evidenceSummary: 'Moderate for the 1970s strength-and-study commitments; clock times and split are reconstructed.',
    darHours: { d: 0, a: 4.33, r: 19.67 },
    adaptedNote: 'Inspired by the 1970s golden-era strength lifter tradition, scaled down to healthy natural training (~45–60 min, 2–4×/week) and 8h sleep. Competitive lifters of that era commonly used performance-enhancing drugs, so historical volume is not a safe guide.',
    clinicianPrompt: true,
    scaledSession: '2–4 sessions/week, 45–60 min, building toward ~10 hard sets per muscle group/week, stopping short of failure. Beginners: 2 sessions, 1–2 sets per exercise.',
    themePalette: { bg: '#FBF3E4', surface: '#F2DDB0', text: '#26282B', accent: '#9C3D25', accent2: '#1F6F94' },
    baseDay: [
      b('00:00', '06:00', 'Sleep', 'sleep', 'reconstructed'),
      b('06:00', '06:15', 'Wake and wash', 'chores', 'reconstructed'),
      b('06:15', '06:35', '20 minutes of quiet sitting', 'reflect', 'adapted'),
      b('06:35', '07:00', 'Breakfast with protein', 'meals', 'reconstructed'),
      b('07:00', '08:00', 'Strength session, 45 to 60 minutes (scaled)', 'move', 'adapted'),
      b('08:00', '08:30', 'Shower and second breakfast', 'meals', 'reconstructed'),
      b('08:30', '09:00', 'Commute', 'chores', 'reconstructed'),
      b('09:00', '12:30', 'Job, morning', 'work', 'reconstructed'),
      b('12:30', '13:15', 'Lunch', 'meals', 'reconstructed'),
      b('13:15', '17:00', 'Job or side business, afternoon', 'work', 'reconstructed'),
      b('17:00', '17:30', 'Daylight walk, with sun protection', 'move', 'adapted'),
      b('17:30', '18:00', 'Easy mobility', 'move', 'reconstructed'),
      b('18:00', '19:00', 'Cook and eat dinner', 'meals', 'reconstructed'),
      b('19:00', '19:40', 'Chess or time with friends', 'social', 'adapted'),
      b('19:40', '20:00', 'Second quiet sitting', 'reflect', 'adapted'),
      b('20:00', '21:30', 'Evening class or skill practice', 'study', 'adapted'),
      b('21:30', '22:00', 'Wash, dim lights, screens off', 'chores', 'reconstructed'),
      b('22:00', '24:00', 'Sleep', 'sleep', 'reconstructed'),
    ],
    week: [
      { weekday: 0, dayType: 'Upper body and class', basis: 'adapted', summary: 'Morning lift + evening skill class', overrides: [] },
      { weekday: 1, dayType: 'Lower body and class', basis: 'adapted', summary: 'Morning lift + evening skill class', overrides: [] },
      {
        weekday: 2,
        dayType: 'No lifting; class',
        basis: 'reconstructed',
        summary: 'Easy morning walk/ride instead of lifting',
        overrides: [b('07:00', '08:00', 'Easy walk or bike ride', 'move', 'reconstructed')],
      },
      { weekday: 3, dayType: 'Upper body and class', basis: 'adapted', summary: 'Morning lift + evening skill class', overrides: [] },
      {
        weekday: 4,
        dayType: 'Lower body; evening off',
        basis: 'adapted',
        summary: 'Morning lift; evening with friends or a film',
        overrides: [b('20:00', '21:30', 'Friends or a film', 'social', 'adapted')],
      },
      {
        weekday: 5,
        dayType: 'Outdoor day',
        basis: 'adapted',
        summary: 'Slow start, park/beach/home project, free time',
        overrides: [
          b('07:00', '08:00', 'Slow start', 'social', 'adapted'),
          b('08:30', '12:30', 'Beach, park or home project', 'social', 'adapted'),
          b('13:15', '17:00', 'Free time', 'social', 'adapted'),
          b('20:00', '21:30', 'Friends or a film', 'social', 'adapted'),
        ],
      },
      {
        weekday: 6,
        dayType: 'Rest day',
        basis: 'adapted',
        summary: 'Family, reading/study, and weekly planning',
        overrides: [
          b('07:00', '08:00', 'Slow start', 'social', 'adapted'),
          b('08:30', '12:30', 'Family, errands, rest', 'social', 'adapted'),
          b('13:15', '17:00', 'Read or study', 'study', 'adapted'),
          b('20:00', '21:30', 'Plan the week', 'reflect', 'adapted'),
        ],
      },
    ],
    month: [
      { week: 1, focus: 'Learn the lifts', switchOn: 'Wake time, two sessions, light loads', change: 'Skip Thursday and Friday lifting', basis: 'reconstructed', anchorCategories: ['move'] },
      { week: 2, focus: 'Build', switchOn: 'Third session, regular meals', change: 'Add a little weight or one rep where form is solid', basis: 'reconstructed', anchorCategories: ['move', 'meals'] },
      { week: 3, focus: 'Strongest week', switchOn: 'Evening class or skill', change: 'Fourth session if you are recovering well', basis: 'reconstructed', anchorCategories: ['move', 'meals', 'study'] },
      { week: 4, focus: 'Ease and review', switchOn: 'Full base day on 3 to 5 days', change: 'Halve the sets; note what improved', basis: 'reconstructed', anchorCategories: ['move', 'meals', 'study', 'reflect'] },
    ],
  },
];

/** Look a routine up by id: the ten built-in ones, then the person's own. */
export function getRoutineById(id: string | null | undefined, custom: readonly CustomRoutine[] = []): RoutineTemplate | undefined {
  if (!id) return undefined;
  return ROUTINES.find((r) => r.id === id) ?? custom.find((r) => r.id === id);
}

export const isCustomRoutine = (r: RoutineTemplate): r is CustomRoutine => (r as CustomRoutine).custom === true;

/** Replace time ranges in `base` with `overrides`, splitting any partially overlapping base blocks cleanly. */
export function applyOverrides(base: RoutineBlock[], overrides: RoutineBlock[]): RoutineBlock[] {
  if (!overrides.length) return base.map((x) => ({ ...x }));
  let current = base.map((x) => ({ ...x }));
  for (const ov of overrides) {
    const next: RoutineBlock[] = [];
    for (const seg of current) {
      if (seg.endMin <= ov.startMin || seg.startMin >= ov.endMin) {
        next.push(seg);
      } else {
        if (seg.startMin < ov.startMin) next.push({ ...seg, endMin: ov.startMin });
        if (seg.endMin > ov.endMin) next.push({ ...seg, startMin: ov.endMin });
      }
    }
    next.push({ ...ov });
    current = next;
  }
  return current.sort((a, c) => a.startMin - c.startMin);
}

/** Shift all blocks by `deltaMinutes` modulo 1440, splitting midnight-wrapping blocks cleanly. */
export function shiftBlocks(blocks: RoutineBlock[], deltaMinutes: number): RoutineBlock[] {
  const delta = ((deltaMinutes % 1440) + 1440) % 1440;
  if (delta === 0) return blocks.map((x) => ({ ...x }));
  const out: RoutineBlock[] = [];
  for (const seg of blocks) {
    const dur = seg.endMin - seg.startMin;
    const s = (seg.startMin + delta) % 1440;
    const e = s + dur;
    if (e <= 1440) {
      out.push({ ...seg, startMin: s, endMin: e });
    } else {
      out.push({ ...seg, startMin: s, endMin: 1440 });
      out.push({ ...seg, startMin: 0, endMin: e - 1440 });
    }
  }
  return out.sort((a, c) => a.startMin - c.startMin);
}

/** Zen Temple Day follows calendar dates (4/9 care days, 3/8/13/18/23/28 cleaning, 1 opening, 15 renewal). */
function resolveZenDateOverride(dayOfMonth: number): { dayType: string; basis: RoutineBasis; overrides: RoutineBlock[] } {
  const mod10 = dayOfMonth % 10;
  if (mod10 === 4 || mod10 === 9) {
    return {
      dayType: `Day ${dayOfMonth}: Care day (no sitting or work period)`,
      basis: 'documented',
      overrides: [
        b('04:45', '05:30', 'Slow start', 'social', 'documented'),
        b('08:30', '11:00', 'Laundry, mending, haircut, nails', 'chores', 'documented'),
        b('13:30', '15:30', 'Long bath and personal errands', 'chores', 'documented'),
        b('19:00', '19:40', 'Free time', 'social', 'documented'),
      ],
    };
  }
  if (mod10 === 3 || mod10 === 8) {
    return {
      dayType: `Day ${dayOfMonth}: Cleaning day`,
      basis: 'documented',
      overrides: [b('13:30', '15:30', 'Thorough cleaning', 'chores', 'documented')],
    };
  }
  if (dayOfMonth === 1) {
    return {
      dayType: 'Day 1: Opening day',
      basis: 'documented',
      overrides: [b('05:30', '06:15', 'Opening ceremony: set one intention for the month', 'reflect', 'adapted')],
    };
  }
  if (dayOfMonth === 15) {
    return {
      dayType: 'Day 15: Mid-month renewal',
      basis: 'documented',
      overrides: [b('05:30', '06:15', 'Mid-month renewal: review your intention', 'reflect', 'adapted')],
    };
  }
  return { dayType: `Day ${dayOfMonth}: Ordinary day`, basis: 'documented', overrides: [] };
}

export function summarizeRoutineGroups(blocks: RoutineBlock[]): Record<RoutineGroup, number> {
  const totals: Record<RoutineGroup, number> = { Rest: 0, Focus: 0, Body: 0, Life: 0 };
  for (const seg of blocks) {
    const g = ROUTINE_CATEGORIES[seg.category].group;
    totals[g] += seg.endMin - seg.startMin;
  }
  return totals;
}

export function routineWeekInfo(startDate: string, today = new Date()): { weekNumber: 1 | 2 | 3 | 4; daysElapsed: number; pastWeek4: boolean } {
  const start = parseISO(startDate);
  const daysElapsed = Math.max(0, differenceInCalendarDays(today, start));
  const rawWeek = Math.floor(daysElapsed / 7) + 1;
  const weekNumber = (Math.min(4, Math.max(1, rawWeek)) as 1 | 2 | 3 | 4);
  return { weekNumber, daysElapsed, pastWeek4: daysElapsed >= 28 };
}

/** Whether a saved list (ticked or switched-off blocks) names this block, under its current or its old id. */
export const hasRoutineBlock = (saved: ReadonlySet<string>, b: Pick<ResolvedRoutineBlock, 'id' | 'legacyId'>): boolean => saved.has(b.id) || saved.has(b.legacyId);

/** Add this block to a saved list, or take it out. */
export function toggleRoutineBlock(saved: readonly string[], b: Pick<ResolvedRoutineBlock, 'id' | 'legacyId'>): string[] {
  return hasRoutineBlock(new Set(saved), b) ? saved.filter((x) => x !== b.id && x !== b.legacyId) : [...saved, b.id];
}

/** Resolve a routine for a specific local `date` (applying weekday/date rules, wake shift, and anchor/disabled filtering). */
export function resolveRoutineDay(
  routine: RoutineTemplate,
  date: Date,
  config?: Partial<ActiveRoutineConfig> | null,
): ResolvedRoutineDay {
  let dayType: string;
  let dayBasis: RoutineBasis;
  let overrides: RoutineBlock[];

  if (routine.dateBasedMonth) {
    const z = resolveZenDateOverride(date.getDate());
    dayType = z.dayType;
    dayBasis = z.basis;
    overrides = z.overrides;
  } else {
    // JS getDay(): 0=Sun..6=Sat -> map to 0=Mon..6=Sun
    const monIdx = ((date.getDay() + 6) % 7) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
    const wd = routine.week[monIdx] ?? routine.week[0];
    dayType = wd.dayType;
    dayBasis = wd.basis;
    overrides = wd.overrides;
  }

  const named = (list: RoutineBlock[]) => list.map((x) => ({ ...x, key: `${x.category}@${x.startMin}` }));
  // The spread in applyOverrides and shiftBlocks carries `key` along to every piece of a split block.
  const combined = applyOverrides(named(routine.baseDay), named(overrides));
  const wakeMin = config?.wakeMinutes ?? routine.defaultWakeMinutes;
  const shifted = shiftBlocks(combined, wakeMin - routine.defaultWakeMinutes);
  const mode = config?.mode ?? 'full';
  const weekNum = config?.weekNumber ?? 1;
  const weekPlan = routine.month.find((m) => m.week === weekNum) ?? routine.month[0];
  const disabled = new Set(config?.disabledBlockIds ?? []);

  const pieces = new Map<string, number>();
  const blocks: ResolvedRoutineBlock[] = (shifted as (RoutineBlock & { key: string })[]).map(({ key, ...seg }, i) => {
    const n = (pieces.get(key) ?? 0) + 1;
    pieces.set(key, n);
    const id = n === 1 ? key : `${key}+${n}`;
    const legacyId = `${seg.category}:${seg.startMin}:${i}`;
    const inMode = mode === 'full' || seg.category === 'sleep' || weekPlan.anchorCategories.includes(seg.category);
    return {
      ...seg,
      id,
      legacyId,
      enabled: inMode && !hasRoutineBlock(disabled, { id, legacyId }),
    };
  });

  const sleepMinutes = blocks.filter((x) => x.category === 'sleep').reduce((s, x) => s + (x.endMin - x.startMin), 0);
  const groupMinutes = summarizeRoutineGroups(blocks);

  return { dayType, dayBasis, blocks, sleepMinutes, groupMinutes };
}

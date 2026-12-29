import type { Fmt } from './data.ts';

/** Every judgement in the model, in one place. The defaults are the panel's decisions. */
export interface Config {
  fmt: Fmt;
  /** the year both records are brought to */
  level: number;
  /** strongest N teams of each year, or every team */
  pool: 8 | 10 | 'all';
  /** whose scores set the batting par */
  peers: 'top7' | 'all';
  smooth: 'raw' | 'near' | 'wide';
  /** remove a player's own record from the par of the years he played; the par of the level year is the same for everyone */
  own: 'out' | 'in';
  /** scale each innings by the strength of the side faced */
  opposition: boolean;
  /** use only innings against teams in the pool */
  onlyPool: boolean;
  strikeRate: 'ratio' | 'points';
  economy: 'ratio' | 'compressed';
  /** compare a bowler with his own kind, pace or spin */
  byType: boolean;
  /** bring a bowler's overs per match to the level year */
  workload: boolean;
  /** level the rate of taking wickets, or leave it as bowled */
  wickets: 'level' | 'asBowled';
  /** compare the first N innings of each career, N being the shorter one */
  sameLength: boolean;
  /** the par that as-played figures are read against: the years these players played, or every year */
  parYears: 'theirs' | 'all';
}
export const LAST_FULL_YEAR = 2026;
export const DEFAULTS: Config = {
  fmt: 1, level: LAST_FULL_YEAR, pool: 8, peers: 'top7', smooth: 'wide', own: 'out', opposition: false, onlyPool: false,
  strikeRate: 'ratio', economy: 'ratio', byType: false, workload: true, wickets: 'level', sameLength: false, parYears: 'theirs',
};
/** Weight on a neighbouring year k years away. */
export const WEIGHTS: Record<Config['smooth'], number[]> = { raw: [1], near: [2, 1], wide: [4, 3, 2, 1] };
export const FIRST_YEAR = [1877, 1971, 2006] as const;

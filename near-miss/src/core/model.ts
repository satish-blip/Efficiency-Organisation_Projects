import type { Lead } from './lead.ts';
/** Values in $m. `ded` is a wind deductible as a share of value. */
export interface Loc { name: string; lat: number; lon: number; tiv: number; ded: number }
export interface Note { at: string; what: string; from: string; to: string; why: string }
export interface Case {
  v: 1; id: string; name: string; about: string; example: boolean;
  /** 'coast' uses the built-in property index in place of a schedule. */
  kind: 'book' | 'coast';
  locs: Loc[]; attach: number; limit: number;
  from: number; lead: Lead;
  /** Multiplies every damage ratio. 1 is the published curve. */
  damage: number;
  log: Note[];
}
export const PERIODS = [1900, 1950, 1980] as const;
export const uid = (): string => Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
export const CURVES = [170, 145, 120] as const; // half-damage winds in kt: mild, published, harsh
export const MID = 1;
export const layerLoss = (gross: number, attach: number, limit: number): number => Math.max(0, Math.min(limit, gross - attach));

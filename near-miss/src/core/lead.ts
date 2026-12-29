/** National Hurricane Center mean official errors, Atlantic, 2019-23 (Verification Report 2024, tables 2 and 4). */
export const LEADS = [24, 48, 72, 120] as const;
export type Lead = (typeof LEADS)[number];
export const NHC: Record<Lead, { track: number; wind: number; cases: number }> = {
  24: { track: 36.5, wind: 7.3, cases: 1588 }, 48: { track: 63.4, wind: 9.7, cases: 1243 },
  72: { track: 93.4, wind: 10.9, cases: 948 }, 120: { track: 190.4, wind: 15.5, cases: 530 },
};
/** The mean of a two-dimensional normal error is sigma x sqrt(pi/2); the mean absolute one-dimensional error is sigma x sqrt(2/pi). */
export const C = Math.sqrt(Math.PI / 2);
export const sigmaTrack = (l: Lead) => NHC[l].track / C;
export const sigmaWind = (l: Lead) => NHC[l].wind * C;
/** Spread of the change in log storm size over the lead time, from recorded wind radii 2004-2025 (976, 653, 422 and 179 pairs). */
export const SIZE: Record<Lead, number> = { 24: 0.41, 48: 0.49, 72: 0.52, 120: 0.56 };
/** Before 2004 no size was recorded, so siblings carry the whole spread between storms of like strength. */
export const SIZE_UNKNOWN = 0.55;
export const sigmaSize = (l: Lead, year: number) => (year >= 2004 ? SIZE[l] : SIZE_UNKNOWN);

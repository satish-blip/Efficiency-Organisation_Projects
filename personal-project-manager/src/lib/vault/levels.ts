/** What a guess count means, in words. Kept apart from strength.ts so it needs no word lists. */
export type Level = 0 | 1 | 2 | 3 | 4;

export const LEVEL_LABEL: Record<Level, string> = { 0: 'Very weak', 1: 'Weak', 2: 'Fair', 3: 'Good', 4: 'Strong' };
/** Powers of ten needed for each level. */
export const levelOf = (power: number): Level => (power < 6 ? 0 : power < 8 ? 1 : power < 10 ? 2 : power < 13 ? 3 : 4);

/**
 * A master password must hold out against someone who copied the file and guesses offline, so it has
 * to be far better than one for a website: 10^14 guesses, each slowed down by Argon2id.
 */
export const MASTER_POWER = 14;
export const MASTER_LENGTH = 12;

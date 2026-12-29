/**
 * How hard a password is to guess, by the way attackers guess: common passwords, words, names of
 * keys next to each other, dates and repeats (zxcvbn). Loaded only when needed, for its word lists.
 */
import { ZxcvbnFactory } from '@zxcvbn-ts/core';
import { adjacencyGraphs, dictionary } from '@zxcvbn-ts/language-common';

/** Words left out: sites refuse a password with "password" in it, and the others are a slur and a brand. */
const LEFT_OUT = ['password', 'eskimo', 'nintendo'];
/** Easy English words made for passphrases by the Electronic Frontier Foundation (CC BY), less three. */
export const WORDS: readonly string[] = (dictionary['diceware-common'] as string[]).filter((w) => !LEFT_OUT.includes(w));

const checker = new ZxcvbnFactory({ graphs: adjacencyGraphs, dictionary });

/** Powers of ten: how many guesses the password would take. `known` holds words an attacker would try first. */
export function guessPower(password: string, known: string[] = []): number {
  if (!password) return 0;
  const parts = known.flatMap((k) => [k, ...k.split(/[^\p{L}\p{N}]+/u)]).filter((k) => k.length > 2);
  return checker.check(password.slice(0, 128), parts).guessesLog10;
}

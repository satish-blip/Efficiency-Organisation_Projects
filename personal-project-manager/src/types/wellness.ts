/** Wellness page data. Private: never part of team views, reports or the Team OS export. */
import type { ID, ISODate, ISODateTime } from './models';

export interface Macros {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fibre: number;
}

export const MEAL_SLOTS = ['breakfast', 'lunch', 'snack', 'dinner'] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];

export interface MealItem extends Macros {
  /** What was typed for this item, e.g. "2 rotis". */
  text: string;
  /** Matched food id (built-in or one of My foods); null when nothing matched. */
  foodId: string | null;
  foodName: string;
  qty: number;
  unit: string;
  grams: number;
  /** high: clear food and amount; medium: food matched, amount guessed; low: no match. */
  confidence: 'high' | 'medium' | 'low';
}

export interface Meal {
  id: ID;
  date: ISODate;
  slot: MealSlot;
  text: string;
  items: MealItem[];
  createdAt: ISODateTime;
}

export interface Activity {
  id: ID;
  date: ISODate;
  kind: string;
  minutes: number;
  intensity: 'light' | 'moderate' | 'vigorous';
  strength: boolean;
  steps: number | null;
  note: string;
  createdAt: ISODateTime;
}

/** A food the user saved (or a remembered match for a word Orbit did not know). */
export interface MyFood {
  id: ID;
  name: string;
  /** Other words that mean this food. */
  aliases: string[];
  /** Per serving. */
  serving: { unit: string; grams: number };
  per100g: Macros;
  /** A saved meal ("usual breakfast"): the text to log in one tap. */
  mealText?: string;
}

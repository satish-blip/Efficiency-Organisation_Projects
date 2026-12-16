/**
 * Turns a meal typed in plain words into items with approximate macros, offline.
 *
 *   "2 rotis, dal, 1 cup rice and curd"  →  roti ×2 (80 g), dal (150 g), rice (160 g), curd (150 g)
 *
 * Items split on commas, "and", "with", "+" and new lines. Each item may start with an amount
 * (2, 1.5, 1/2, half, two, a) and a unit (cup, bowl, katori, plate, glass, tbsp, tsp, slice, piece,
 * handful, scoop, g, ml), and may say small / medium / large. With no unit, one serving of that food
 * is used. Your own foods and remembered matches come first.
 */
import { FOODS, UNIT_GRAMS, type Food } from './foods';
import type { Macros, MealItem, MyFood } from '@/types/wellness';

const NUM_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
  half: 0.5, quarter: 0.25, couple: 2, few: 3, ek: 1, do: 2, teen: 3, char: 4, aadha: 0.5, adha: 0.5, dozen: 12,
};
const UNIT_WORDS: Record<string, string> = {
  cup: 'cup', cups: 'cup', bowl: 'bowl', bowls: 'bowl', katori: 'bowl', katoris: 'bowl', plate: 'plate', plates: 'plate',
  glass: 'glass', glasses: 'glass', tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp', spoon: 'tbsp', spoons: 'tbsp', chammach: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp', slice: 'slice', slices: 'slice', piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece',
  handful: 'handful', handfuls: 'handful', mutthi: 'handful', scoop: 'scoop', scoops: 'scoop', can: 'can', cans: 'can', packet: 'packet',
  packets: 'packet', pack: 'packet', serving: 'serving', servings: 'serving', portion: 'serving', portions: 'serving',
};
const SIZE: Record<string, number> = { small: 0.7, chhota: 0.7, medium: 1, regular: 1, large: 1.4, big: 1.4, bada: 1.4, huge: 1.8 };
const FILLER = new Set(['of', 'some', 'little', 'bit', 'the', 'my', 'fresh', 'homemade', 'home', 'made', 'plain', 'had', 'ate', 'x']);

export const ZERO: Macros = { kcal: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 };

const singular = (w: string) => (w.length > 4 && w.endsWith('es') && !w.endsWith('ses') ? w.slice(0, -2) : w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);
const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singular)
    .join(' ');

/** One searchable entry per name and alias, longest first, so "sweet potato" beats "sweet". */
interface Entry {
  key: string;
  food: Food;
}
function buildIndex(mine: MyFood[]): Entry[] {
  const own: Food[] = mine
    .filter((m) => !m.mealText)
    .map((m) => ({ id: `my:${m.id}`, name: m.name, aliases: m.aliases, unit: m.serving.unit, grams: m.serving.grams, per100g: m.per100g, group: 'My foods' }));
  const out: Entry[] = [];
  for (const f of [...own, ...FOODS]) for (const k of [f.name, ...f.aliases]) out.push({ key: norm(k), food: f });
  return out.sort((a, b) => b.key.length - a.key.length);
}

let cache: { mine: MyFood[]; index: Entry[] } | null = null;
const indexFor = (mine: MyFood[]) => {
  if (!cache || cache.mine !== mine) cache = { mine, index: buildIndex(mine) };
  return cache.index;
};

export function findFood(phrase: string, mine: MyFood[] = []): Food | null {
  const p = ` ${norm(phrase)} `;
  if (!p.trim()) return null;
  for (const e of indexFor(mine)) if (e.key && p.includes(` ${e.key} `)) return e.food;
  return null;
}

/** Similarity of two phrases by shared letter pairs (0 to 1). */
function similarity(a: string, b: string): number {
  const pairs = (s: string) => {
    const out = new Map<string, number>();
    const t = s.replace(/\s+/g, ' ');
    for (let i = 0; i < t.length - 1; i++) out.set(t.slice(i, i + 2), (out.get(t.slice(i, i + 2)) ?? 0) + 1);
    return out;
  };
  const pa = pairs(a), pb = pairs(b);
  let hit = 0, total = 0;
  for (const [k, n] of pa) {
    hit += Math.min(n, pb.get(k) ?? 0);
    total += n;
  }
  for (const n of pb.values()) total += n;
  return total ? (2 * hit) / total : 0;
}

/** The closest foods to a phrase Orbit did not recognise. */
export function suggestFoods(phrase: string, mine: MyFood[] = [], n = 3): Food[] {
  const p = norm(phrase);
  const best = new Map<string, { food: Food; score: number }>();
  for (const e of indexFor(mine)) {
    const s = similarity(p, e.key);
    const cur = best.get(e.food.id);
    if (!cur || s > cur.score) best.set(e.food.id, { food: e.food, score: s });
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, n).filter((x) => x.score > 0.2).map((x) => x.food);
}

export function splitMeal(text: string): string[] {
  return text
    .split(/\n|,|;|\+|&|\band\b|\bwith\b|\baur\b|\bplus\b/i)
    .map((s) => s.trim())
    .filter(Boolean);
}

const scale = (m: Macros, f: number): Macros => ({ kcal: m.kcal * f, protein: m.protein * f, carbs: m.carbs * f, fat: m.fat * f, fibre: m.fibre * f });
export const addMacros = (a: Macros, b: Macros): Macros => ({ kcal: a.kcal + b.kcal, protein: a.protein + b.protein, carbs: a.carbs + b.carbs, fat: a.fat + b.fat, fibre: a.fibre + b.fibre });
export const sumMacros = (list: Macros[]) => list.reduce(addMacros, { ...ZERO });

/** Read one item: amount, unit, size and food. */
export function parseItem(raw: string, mine: MyFood[] = [], forced?: Food): MealItem {
  let text = ` ${raw.toLowerCase()} `;
  let qty: number | null = null;
  let unit: string | null = null;
  let grams: number | null = null;
  let size = 1;

  // Weight or volume: "100 g", "250ml", "0.5 kg"
  text = text.replace(/\s(\d+(?:\.\d+)?)\s*(g|gm|gms|gram|grams|ml|kg|l|litre|liter)\b/, (_m, n, u) => {
    const v = parseFloat(n);
    grams = /^k|^l/.test(u) ? v * 1000 : v;
    return ' ';
  });
  // Amount: "2", "1.5", "1/2", "2-3", "x2", "half"
  text = text.replace(/\s(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?)\s/, (_m, a, b) => {
    qty = (parseFloat(a) + parseFloat(b)) / 2;
    return ' ';
  });
  if (qty === null)
    text = text.replace(/\s(\d+)\/(\d+)\s/, (_m, a, b) => {
      qty = parseInt(a, 10) / Math.max(1, parseInt(b, 10));
      return ' ';
    });
  if (qty === null)
    text = text.replace(/\s(?:x\s?)?(\d+(?:\.\d+)?)(?:\s?x)?\s/, (_m, n) => {
      qty = parseFloat(n);
      return ' ';
    });
  const words = text.split(/\s+/).filter(Boolean);
  const rest: string[] = [];
  for (const w of words) {
    if (qty === null && w in NUM_WORDS && rest.length === 0) qty = NUM_WORDS[w];
    else if (w === 'half' && qty !== null) qty += 0.5;
    else if (!unit && UNIT_WORDS[w]) unit = UNIT_WORDS[w];
    else if (w in SIZE) size = SIZE[w];
    else if (!FILLER.has(w)) rest.push(w);
  }
  const phrase = rest.join(' ');
  const food = forced ?? findFood(phrase, mine);
  if (!food) {
    return { text: raw.trim(), foodId: null, foodName: phrase || raw.trim(), qty: qty ?? 1, unit: unit ?? 'serving', grams: 0, confidence: 'low', ...ZERO };
  }
  const q = qty ?? 1;
  let g: number;
  let u: string;
  if (grams !== null) {
    g = grams;
    u = 'g';
  } else if (unit && unit !== food.unit && unit !== 'piece') {
    g = q * (food.units?.[unit] ?? UNIT_GRAMS[unit] ?? food.grams) * size;
    u = unit;
  } else {
    g = q * (unit === 'piece' && food.units?.piece ? food.units.piece : food.grams) * size;
    u = unit === 'piece' && food.units?.piece ? 'piece' : food.unit;
  }
  const explicit = grams !== null || qty !== null || unit !== null;
  return {
    text: raw.trim(),
    foodId: food.id,
    foodName: food.name,
    qty: grams !== null ? g : q,
    unit: u,
    grams: Math.round(g),
    confidence: explicit ? 'high' : 'medium',
    ...scale(food.per100g, g / 100),
  };
}

/**
 * "3 idli sambar" names two foods with no comma: split it after each food, so the amount stays with
 * the food it comes before ("3 idli" + "sambar").
 */
export function splitFoods(part: string, mine: MyFood[] = []): string[] {
  const raw = part.split(/\s+/).filter(Boolean);
  const toks = raw.map((w) => norm(w));
  const keys = indexFor(mine);
  const taken = new Array(toks.length).fill(false);
  const ends: number[] = [];
  for (const e of keys) {
    const k = e.key.split(' ');
    for (let i = 0; i + k.length <= toks.length; i++) {
      if (taken.slice(i, i + k.length).some(Boolean)) continue;
      if (k.every((w, j) => toks[i + j] === w)) {
        for (let j = 0; j < k.length; j++) taken[i + j] = true;
        ends.push(i + k.length);
      }
    }
  }
  if (ends.length < 2) return [part];
  ends.sort((a, b) => a - b);
  const out: string[] = [];
  let start = 0;
  ends.forEach((end, n) => {
    const stop = n === ends.length - 1 ? raw.length : end;
    out.push(raw.slice(start, stop).join(' '));
    start = stop;
  });
  // A unit word after a food ("2 brown bread slices") stays with it.
  for (let i = 1; i < out.length; i++) {
    const m = /^(slices?|pieces?|pcs?|bowls?|cups?|katoris?|glass(?:es)?|plates?)\b\s*/i.exec(out[i]);
    if (m) {
      out[i - 1] += ` ${m[1]}`;
      out[i] = out[i].slice(m[0].length);
    }
  }
  return out.filter((x) => x.trim());
}

export function parseMeal(text: string, mine: MyFood[] = []): MealItem[] {
  // A saved meal's name expands to its text ("usual breakfast").
  const saved = mine.filter((m) => m.mealText);
  const expanded = splitMeal(text).flatMap((part) => {
    const s = saved.find((m) => norm(m.name) === norm(part));
    return s ? splitMeal(s.mealText!) : [part];
  });
  return expanded.flatMap((p) => splitFoods(p, mine)).map((p) => parseItem(p, mine));
}

/** A ± range for a total: tighter when every item matched with an amount. */
export function range(kcal: number, items: MealItem[]): [number, number] {
  const unsure = items.some((i) => i.confidence !== 'high');
  const spread = unsure ? 0.25 : 0.15;
  const r = (x: number) => Math.round(x / 10) * 10;
  return [r(kcal * (1 - spread)), r(kcal * (1 + spread))];
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

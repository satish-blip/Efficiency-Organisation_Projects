/**
 * Formulas over variables: `= ultimate_loss / onlevel_prem`, `if(age > 65, 1.2, 1)`.
 * A small parser of our own; nothing typed here ever runs as code.
 */
export type Expr =
  | { t: 'num'; v: number }
  | { t: 'var'; name: string }
  | { t: 'un'; op: string; a: Expr }
  | { t: 'bin'; op: string; a: Expr; b: Expr }
  | { t: 'call'; fn: string; args: Expr[] };

const FUNCS: Record<string, { min: number; max: number; run: (...a: number[]) => number }> = {
  min: { min: 1, max: 99, run: Math.min },
  max: { min: 1, max: 99, run: Math.max },
  sum: { min: 1, max: 99, run: (...a) => a.reduce((s, v) => s + v, 0) },
  avg: { min: 1, max: 99, run: (...a) => a.reduce((s, v) => s + v, 0) / a.length },
  round: { min: 1, max: 2, run: (v, d = 0) => Math.round((v + Number.EPSILON) * 10 ** d) / 10 ** d },
  abs: { min: 1, max: 1, run: Math.abs },
  sqrt: { min: 1, max: 1, run: Math.sqrt },
  exp: { min: 1, max: 1, run: Math.exp },
  ln: { min: 1, max: 1, run: Math.log },
  log: { min: 1, max: 1, run: Math.log10 },
  pow: { min: 2, max: 2, run: Math.pow },
  and: { min: 1, max: 99, run: (...a) => (a.every(Boolean) ? 1 : 0) },
  or: { min: 1, max: 99, run: (...a) => (a.some(Boolean) ? 1 : 0) },
  not: { min: 1, max: 1, run: (a) => (a ? 0 : 1) },
};
/** `if` is apart: only the branch it takes is worked out. */
export const FUNCTION_NAMES = [...Object.keys(FUNCS), 'if'].sort();
export const isFunction = (name: string): boolean => name.toLowerCase() === 'if' || Object.hasOwn(FUNCS, name.toLowerCase());

const TOKEN = /\s*(?:(\d+(?:\.\d+)?(?:e[+-]?\d+)?|\.\d+)|([A-Za-z_][A-Za-z0-9_.]*)|(<=|>=|<>|!=|==|[-+*/^%(),<>=×÷−]))/iy;
const KEY = /^[A-Za-z_][A-Za-z0-9_.]*$/;
export const isKey = (s: string): boolean => KEY.test(s) && s.length <= 80 && !isFunction(s) && !['__proto__', 'constructor', 'prototype'].includes(s);

type Tok = { k: 'num' | 'id' | 'op'; v: string };

function tokens(src: string): Tok[] {
  const out: Tok[] = [];
  const text = src.trimEnd();
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < text.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(text);
    if (!m) throw new Error(`Can't read “${text.slice(at).trim().slice(0, 12)}”`);
    if (m[1]) out.push({ k: 'num', v: m[1] });
    else if (m[2]) out.push({ k: 'id', v: m[2] });
    else out.push({ k: 'op', v: { '×': '*', '÷': '/', '−': '-', '!=': '<>', '==': '=' }[m[3]] ?? m[3] });
  }
  return out;
}

export function parse(src: string): Expr {
  const toks = tokens(src.replace(/^\s*=/, ''));
  let i = 0;
  let deep = 0;
  const peek = () => toks[i];
  const eat = (v: string) => (toks[i]?.k === 'op' && toks[i].v === v ? (i++, true) : false);
  const need = (v: string) => {
    if (!eat(v)) throw new Error(`Missing “${v}”`);
  };
  const level = (ops: string[], next: () => Expr) => (): Expr => {
    let a = next();
    while (peek()?.k === 'op' && ops.includes(peek().v)) a = { t: 'bin', op: toks[i++].v, a, b: next() };
    return a;
  };
  const primary = (): Expr => {
    const t = toks[i++];
    if (!t) throw new Error('The formula stops too early');
    if (t.k === 'num') return { t: 'num', v: Number(t.v) };
    if (t.k === 'id') {
      if (!eat('(')) return { t: 'var', name: t.v };
      const fn = t.v.toLowerCase();
      if (!isFunction(fn)) throw new Error(`There is no function called ${t.v}`);
      const args: Expr[] = [];
      if (!eat(')')) {
        do args.push(expr());
        while (eat(','));
        need(')');
      }
      const [lo, hi] = fn === 'if' ? [3, 3] : [FUNCS[fn].min, FUNCS[fn].max];
      if (args.length < lo || args.length > hi) throw new Error(`${fn}() takes ${lo === hi ? lo : `${lo} or more`} value${lo === 1 && hi === 1 ? '' : 's'}`);
      return { t: 'call', fn, args };
    }
    if (t.v === '(') {
      const e = expr();
      need(')');
      return e;
    }
    throw new Error(`Unexpected “${t.v}”`);
  };
  const postfix = (): Expr => {
    let a = primary();
    while (eat('%')) a = { t: 'un', op: '%', a };
    return a;
  };
  const power = (): Expr => {
    const a = postfix();
    return eat('^') ? { t: 'bin', op: '^', a, b: unary() } : a;
  };
  const unary = (): Expr => {
    if (++deep > 200) throw new Error('The formula is nested too deeply');
    try {
      if (eat('-')) return { t: 'un', op: '-', a: unary() };
      if (eat('+')) return unary();
      return power();
    } finally {
      deep--;
    }
  };
  const term = level(['*', '/'], unary);
  const add = level(['+', '-'], term);
  const expr = level(['<', '>', '<=', '>=', '=', '<>'], add);
  const e = expr();
  if (i < toks.length) throw new Error(`Unexpected “${toks[i].v}”`);
  return e;
}

export function variablesIn(e: Expr, out = new Set<string>()): Set<string> {
  if (e.t === 'var') out.add(e.name);
  else if (e.t === 'un') variablesIn(e.a, out);
  else if (e.t === 'bin') {
    variablesIn(e.a, out);
    variablesIn(e.b, out);
  } else if (e.t === 'call') for (const a of e.args) variablesIn(a, out);
  return out;
}

export function evaluate(e: Expr, get: (name: string) => number): number {
  switch (e.t) {
    case 'num':
      return e.v;
    case 'var':
      return get(e.name);
    case 'un': {
      const a = evaluate(e.a, get);
      return e.op === '%' ? a / 100 : -a;
    }
    case 'call':
      if (e.fn === 'if') return evaluate(evaluate(e.args[0], get) ? e.args[1] : e.args[2], get);
      return FUNCS[e.fn].run(...e.args.map((a) => evaluate(a, get)));
    case 'bin': {
      const a = evaluate(e.a, get);
      const b = evaluate(e.b, get);
      switch (e.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/':
          if (b === 0) throw new Error('Divides by zero');
          return a / b;
        case '^': return a ** b;
        case '<': return a < b ? 1 : 0;
        case '>': return a > b ? 1 : 0;
        case '<=': return a <= b ? 1 : 0;
        case '>=': return a >= b ? 1 : 0;
        case '=': return a === b ? 1 : 0;
        default: return a !== b ? 1 : 0;
      }
    }
  }
}

/**
 * Identifiers in free-form formula text, which need not parse ("ultimate = incurred × LDF, by AY").
 * The name before a single `=` is what the formula makes, not something it reads.
 */
export function namesInText(text: string): { reads: Set<string>; makes: string | null } {
  const m = /^\s*([A-Za-z_][A-Za-z0-9_.]*)\s*=(?!=)/.exec(text);
  const body = m ? text.slice(m[0].length) : text;
  const reads = new Set<string>();
  for (const w of body.replace(/"[^"]*"|'[^']*'/g, ' ').matchAll(/(?<![\w.])[A-Za-z_][A-Za-z0-9_.]*/g)) {
    const name = w[0].replace(/\.+$/, '');
    if (!isFunction(name)) reads.add(name);
  }
  return { reads, makes: m ? m[1] : null };
}

/**
 * Quick entry: turns a line typed in plain words into task fields. Same rules as the single-file version
 * (team-management-system/web/index.html, parseQuick), so both versions read a line the same way.
 *
 *   "Draft committee paper @Aisha #IFRS !high fri"
 *
 * @name or @me = assignee, #project = project, !high / !1-4 / ! = priority, ~blocked = status,
 * a date at the end or after "due", "by" or "^" = due date. Anything not recognised stays in the name.
 */
import type { Priority, TaskStatus } from "./types";

export interface Named { id: number; name: string; status?: string }
export interface QuickTask {
  name: string; assignee_id?: number | null; project_id?: number | null; priority?: Priority; status?: TaskStatus; due_date?: string | null;
  missPerson?: string; missProject?: string;
}

const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
const plus = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const friday = () => { const t = today(); return iso(plus(t, (5 - t.getDay() + 7) % 7)); };
export const nextMonday = () => { const t = today(); return iso(plus(t, (8 - t.getDay()) % 7 || 7)); };
export const inDays = (n: number) => iso(plus(today(), n));

const WD = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/** Reads dates the way people type them: today, tomorrow, fri, next tue, next week, eom, in 3 days, 2w, 20 dec, dec 20, 20/12, 2026-12-20. */
export function quickDate(raw: string): string | null {
  const s = String(raw || "").trim().toLowerCase().replace(/[.,]$/, "").replace(/\s+/g, " ");
  if (!s) return null;
  const t = today(); let m: RegExpMatchArray | null;
  if (/^(today|tod|tdy|now|asap)$/.test(s)) return iso(t);
  if (/^(tomorrow|tmr|tmrw|tom|tomo)$/.test(s)) return iso(plus(t, 1));
  if (s === "yesterday") return iso(plus(t, -1));
  if (/^(next week|nw|next wk)$/.test(s)) return nextMonday();
  if (/^(eow|end of (the )?week|this week)$/.test(s)) return friday();
  if (/^(eom|end of (the )?month|this month)$/.test(s)) return iso(new Date(t.getFullYear(), t.getMonth() + 1, 0));
  if (s === "next month") return iso(new Date(t.getFullYear(), t.getMonth() + 1, 1));
  if ((m = s.match(/^(this |next )?(sun|mon|tue|wed|thu|fri|sat)[a-z]*$/)) && /^(sun|mon|tues?|wed(nes)?|thu(rs?)?|fri|sat(ur)?)(day)?$/.test(s.replace(/^(this|next) /, ""))) {
    const w = WD.indexOf(m[2]);
    if (m[1] === "next ") { const nm = new Date(nextMonday() + "T00:00:00"); return iso(plus(nm, (w + 6) % 7)); }
    return iso(plus(t, (w - t.getDay() + 7) % 7 || 7));
  }
  if ((m = s.match(/^(?:in )?\+?(\d{1,3}) ?(d|day|days|w|wk|wks|week|weeks|m|mo|month|months)$/))) {
    const n = +m[1], u = m[2][0];
    if (u === "d") return iso(plus(t, n));
    if (u === "w") return iso(plus(t, 7 * n));
    return iso(new Date(t.getFullYear(), t.getMonth() + n, t.getDate()));
  }
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/))) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  const mk = (y: number | null, mo: number, d: number) => {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    let yy = y ?? t.getFullYear(); if (yy < 100) yy += 2000;
    let out = `${yy}-${pad(mo)}-${pad(d)}`;
    if (y == null && out < iso(plus(t, -30))) out = `${yy + 1}${out.slice(4)}`;
    return out;
  };
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?$/))) return mk(m[3] ? +m[3] : null, +m[2], +m[1]); // day first, as in the UK
  if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)? ([a-z]{3})[a-z]*\.?(?: (\d{4}))?$/)) && MON.includes(m[2])) return mk(m[3] ? +m[3] : null, MON.indexOf(m[2]) + 1, +m[1]);
  if ((m = s.match(/^([a-z]{3})[a-z]*\.? (\d{1,2})(?:st|nd|rd|th)?(?:,? (\d{4}))?$/)) && MON.includes(m[1])) return mk(m[3] ? +m[3] : null, MON.indexOf(m[1]) + 1, +m[2]);
  return null;
}

export function findPerson<T extends Named>(people: T[], q: string, meId?: number | null): T | null {
  q = String(q || "").trim().toLowerCase().replace(/^@/, "");
  if (!q) return null;
  if (q === "me") return people.find((p) => p.id === meId) ?? null;
  const ppl = [...people].sort((a, b) => a.name.localeCompare(b.name)), nm = (p: T) => p.name.toLowerCase();
  return ppl.find((p) => nm(p) === q) ?? ppl.find((p) => nm(p).split(/\s+/).includes(q)) ?? ppl.find((p) => nm(p).startsWith(q))
    ?? ppl.find((p) => nm(p).split(/\s+/).some((w) => w.startsWith(q))) ?? null;
}

export function findProject<T extends Named>(projects: T[], q: string): T | null {
  q = String(q || "").trim().toLowerCase().replace(/^#/, "");
  if (!q) return null;
  const ps = [...projects].sort((a, b) => Number(a.status === "completed") - Number(b.status === "completed")), nm = (p: T) => p.name.toLowerCase();
  return ps.find((p) => nm(p) === q) ?? ps.find((p) => nm(p).startsWith(q)) ?? ps.find((p) => nm(p).split(/[\s\-–:]+/).some((w) => w.startsWith(q)))
    ?? ps.find((p) => nm(p).includes(q)) ?? null;
}

const PRIO: Record<string, Priority> = { "": "high", "!": "critical", "!!": "critical", l: "low", low: "low", 1: "low", m: "medium", med: "medium", medium: "medium", 2: "medium", h: "high", hi: "high", high: "high", 3: "high", c: "critical", crit: "critical", critical: "critical", u: "critical", urgent: "critical", 4: "critical" };
const STAT: Record<string, TaskStatus> = { todo: "not_started", new: "not_started", doing: "in_progress", wip: "in_progress", started: "in_progress", progress: "in_progress", blocked: "blocked", stuck: "blocked", waiting: "waiting", wait: "waiting", done: "completed", completed: "completed" };

export function parseQuick(line: string, ctx: { people: Named[]; projects: Named[]; meId?: number | null }, preset: Partial<QuickTask> = {}): QuickTask {
  const out: QuickTask = { name: "", ...preset };
  let s = " " + String(line || "").replace(/^\s*(?:[-*•▪]|\d+[.)]|\[[ xX]?\])\s+/, "").trim() + " ";
  const W = "[^\\s@#!~^]+";
  s = s.replace(/\s!(!{0,2}|[a-z]+|[1-4])(?=\s)/gi, (all, v: string) => { const p = PRIO[v.toLowerCase()]; if (!p) return all; out.priority = p; return " "; });
  s = s.replace(/\s~([a-z]+)(?=\s)/gi, (all, v: string) => { const st = STAT[v.toLowerCase()]; if (!st) return all; out.status = st; return " "; });
  const grab = (sigil: string, find: (q: string) => Named | null, set: (n: Named) => void, miss: (w: string) => void) => {
    s = s.replace(new RegExp(`\\s\\${sigil}(${W}(?:\\s+${W}){0,4})`, "g"), (all, words: string) => {
      const w = words.split(/\s+/);
      for (let k = w.length; k >= 1; k--) {
        const q = w.slice(0, k).join(" "), hit = find(q);
        if (hit && (k === 1 || hit.name.toLowerCase().includes(q.toLowerCase()))) { set(hit); return " " + w.slice(k).join(" ") + " "; }
      }
      miss(w[0]); return all;
    });
  };
  grab("@", (q) => findPerson(ctx.people, q, ctx.meId), (p) => { out.assignee_id = p.id; }, (w) => { out.missPerson = w; });
  grab("#", (q) => findProject(ctx.projects, q), (p) => { out.project_id = p.id; }, (w) => { out.missProject = w; });
  s = s.replace(/\s(?:due|by|\^)\s*((?:\S+)(?:\s+\S+){0,2})/gi, (all, words: string) => {
    const w = words.split(/\s+/);
    for (let k = w.length; k >= 1; k--) { const d = quickDate(w.slice(0, k).join(" ")); if (d) { out.due_date = d; return " " + w.slice(k).join(" ") + " "; } }
    return all;
  });
  if (!out.due_date || out.due_date === preset.due_date) {
    const w = s.trim().split(/\s+/);
    for (let k = Math.min(3, w.length - 1); k >= 1; k--) {
      const d = quickDate(w.slice(-k).join(" "));
      if (d) { out.due_date = d; s = " " + w.slice(0, -k).join(" ") + " "; s = s.replace(/\s(?:on|for|before|until|due|by)\s*$/i, " "); break; }
    }
  }
  out.name = s.replace(/\s+/g, " ").trim();
  return out;
}

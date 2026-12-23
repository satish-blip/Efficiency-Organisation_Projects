/**
 * iCalendar (RFC 5545) reader and writer. Pure TypeScript: nothing is fetched and nothing leaves
 * the device. A calendar file comes from other people, so it is treated as untrusted text: only
 * titles, places and times are read (never descriptions, guests or links), sizes are capped, and
 * recurrences are expanded only for the days on screen.
 *
 * Times keep their wall clock and zone ("09:00 in Europe/London"), and are turned into moments
 * only when expanded, so a weekly meeting stays at 09:00 across a clock change.
 */

export const MAX_ICS_BYTES = 10 * 1024 * 1024;
export const MAX_ICS_EVENTS = 20_000;
const MAX_EXDATES = 2_000;
const MAX_TITLE = 300;
const MAX_STEPS = 50_000;
const DAY_MS = 86_400_000;

/** A wall-clock time in a zone. `wall` is "yyyy-MM-dd" (all day) or "yyyy-MM-ddTHH:mm:ss". */
export interface IcsTime {
  wall: string;
  /** 'floating' (whatever clock the reader has), 'UTC', an IANA name, or a fixed offset like "+05:30". */
  zone: string;
}

export interface IcsEvent {
  title: string;
  location: string;
  allDay: boolean;
  start: IcsTime;
  /** Length in minutes (all-day events: whole days times 1440). */
  minutes: number;
  /** RRULE value, or null for a single event. */
  rrule: string | null;
  exdates: IcsTime[];
  rdates: IcsTime[];
  /** False when the event is marked as free time, so planning may overlap it. */
  busy: boolean;
}

export interface IcsParseResult {
  name: string;
  events: IcsEvent[];
  /** Plain-language notes on anything that could not be read exactly. */
  warnings: string[];
}

export interface IcsOccurrence<T extends IcsEvent = IcsEvent> {
  event: T;
  start: Date;
  /** Exclusive. */
  end: Date;
}

/* ------------------------------------------------------------------------- Lines and values */

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

/** Join folded lines (a line break followed by one space or tab). */
export const unfold = (text: string): string[] =>
  text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\n[ \t]/g, '')
    .split('\n');

export function parseLine(line: string): Prop | null {
  let quoted = false;
  let colon = -1;
  const cuts: number[] = [];
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') quoted = !quoted;
    else if (quoted) continue;
    else if (c === ';') cuts.push(i);
    else if (c === ':') {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;
  const parts: string[] = [];
  let from = 0;
  for (const cut of [...cuts, colon]) {
    parts.push(line.slice(from, cut));
    from = cut + 1;
  }
  const params: Record<string, string> = {};
  for (const p of parts.slice(1)) {
    const eq = p.indexOf('=');
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, '');
  }
  return { name: parts[0].trim().toUpperCase(), params, value: line.slice(colon + 1) };
}

/** TEXT values: \n, \, \; and \\ are escapes. */
export const unescapeText = (v: string): string => v.replace(/\\([\\;,nN])/g, (_, c: string) => (c === 'n' || c === 'N' ? '\n' : c));

const oneLine = (v: string): string => unescapeText(v).replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);

export function parseDurationMinutes(v: string): number | null {
  const m = /^([+-]?)P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m || !v.trim().match(/\d/)) return null;
  const n = (i: number) => Number(m[i] ?? 0);
  return (m[1] === '-' ? -1 : 1) * (n(2) * 10_080 + n(3) * 1440 + n(4) * 60 + n(5) + n(6) / 60);
}

/* ------------------------------------------------------------------------------- Time zones */

/** Outlook writes Windows zone names; these are the ones in common use (Unicode CLDR windowsZones). */
const WINDOWS_ZONES: Record<string, string> = {
  'Dateline Standard Time': 'Etc/GMT+12', 'Hawaiian Standard Time': 'Pacific/Honolulu', 'Alaskan Standard Time': 'America/Anchorage',
  'Pacific Standard Time': 'America/Los_Angeles', 'Pacific Standard Time (Mexico)': 'America/Tijuana', 'US Mountain Standard Time': 'America/Phoenix',
  'Mountain Standard Time': 'America/Denver', 'Central America Standard Time': 'America/Guatemala', 'Central Standard Time': 'America/Chicago',
  'Central Standard Time (Mexico)': 'America/Mexico_City', 'Canada Central Standard Time': 'America/Regina', 'SA Pacific Standard Time': 'America/Bogota',
  'Eastern Standard Time': 'America/New_York', 'US Eastern Standard Time': 'America/Indiana/Indianapolis', 'Atlantic Standard Time': 'America/Halifax',
  'Venezuela Standard Time': 'America/Caracas', 'SA Western Standard Time': 'America/La_Paz', 'Pacific SA Standard Time': 'America/Santiago',
  'Newfoundland Standard Time': 'America/St_Johns', 'E. South America Standard Time': 'America/Sao_Paulo', 'Argentina Standard Time': 'America/Argentina/Buenos_Aires',
  'SA Eastern Standard Time': 'America/Cayenne', 'Azores Standard Time': 'Atlantic/Azores', 'GMT Standard Time': 'Europe/London',
  'Greenwich Standard Time': 'Atlantic/Reykjavik', 'Morocco Standard Time': 'Africa/Casablanca', 'W. Europe Standard Time': 'Europe/Berlin',
  'Central Europe Standard Time': 'Europe/Budapest', 'Romance Standard Time': 'Europe/Paris', 'Central European Standard Time': 'Europe/Warsaw',
  'W. Central Africa Standard Time': 'Africa/Lagos', 'GTB Standard Time': 'Europe/Bucharest', 'E. Europe Standard Time': 'Europe/Chisinau',
  'FLE Standard Time': 'Europe/Kyiv', 'Egypt Standard Time': 'Africa/Cairo', 'South Africa Standard Time': 'Africa/Johannesburg',
  'Israel Standard Time': 'Asia/Jerusalem', 'Jordan Standard Time': 'Asia/Amman', 'Turkey Standard Time': 'Europe/Istanbul',
  'Arab Standard Time': 'Asia/Riyadh', 'Arabic Standard Time': 'Asia/Baghdad', 'E. Africa Standard Time': 'Africa/Nairobi',
  'Russian Standard Time': 'Europe/Moscow', 'Iran Standard Time': 'Asia/Tehran', 'Arabian Standard Time': 'Asia/Dubai',
  'Mauritius Standard Time': 'Indian/Mauritius', 'Afghanistan Standard Time': 'Asia/Kabul', 'Pakistan Standard Time': 'Asia/Karachi',
  'West Asia Standard Time': 'Asia/Tashkent', 'India Standard Time': 'Asia/Kolkata', 'Sri Lanka Standard Time': 'Asia/Colombo',
  'Nepal Standard Time': 'Asia/Kathmandu', 'Bangladesh Standard Time': 'Asia/Dhaka', 'Central Asia Standard Time': 'Asia/Bishkek',
  'Myanmar Standard Time': 'Asia/Yangon', 'SE Asia Standard Time': 'Asia/Bangkok', 'China Standard Time': 'Asia/Shanghai',
  'Singapore Standard Time': 'Asia/Singapore', 'Taipei Standard Time': 'Asia/Taipei', 'W. Australia Standard Time': 'Australia/Perth',
  'Tokyo Standard Time': 'Asia/Tokyo', 'Korea Standard Time': 'Asia/Seoul', 'Cen. Australia Standard Time': 'Australia/Adelaide',
  'AUS Central Standard Time': 'Australia/Darwin', 'E. Australia Standard Time': 'Australia/Brisbane', 'AUS Eastern Standard Time': 'Australia/Sydney',
  'Tasmania Standard Time': 'Australia/Hobart', 'West Pacific Standard Time': 'Pacific/Port_Moresby', 'New Zealand Standard Time': 'Pacific/Auckland',
  'Fiji Standard Time': 'Pacific/Fiji', 'Samoa Standard Time': 'Pacific/Apia', 'Tonga Standard Time': 'Pacific/Tongatapu',
  UTC: 'UTC', 'Coordinated Universal Time': 'UTC',
};

const formatters = new Map<string, Intl.DateTimeFormat | null>();
function formatterFor(zone: string): Intl.DateTimeFormat | null {
  let f = formatters.get(zone);
  if (f === undefined) {
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' });
    } catch {
      f = null;
    }
    formatters.set(zone, f);
  }
  return f;
}

/** Turn a TZID into a zone this app understands, or null. */
export function resolveZone(tzid: string): string | null {
  const id = tzid.trim();
  if (Object.hasOwn(WINDOWS_ZONES, id)) return WINDOWS_ZONES[id];
  if (/^(utc|gmt|z|etc\/utc)$/i.test(id)) return 'UTC';
  if (/^[+-]\d\d:\d\d$/.test(id)) return id;
  if (id.includes('/') && formatterFor(id)) return id;
  // "/mozilla.org/20070129_1/Europe/Berlin" and similar prefixed names.
  const tail = /([A-Z][A-Za-z_]+\/[A-Za-z_+\-0-9]+(?:\/[A-Za-z_]+)?)$/.exec(id)?.[1];
  if (tail && formatterFor(tail)) return tail;
  // "(UTC+05:30) Chennai, Kolkata, Mumbai, New Delhi"
  const offset = /^\((?:UTC|GMT)([+-]\d\d:\d\d)\)/.exec(id)?.[1];
  return offset ?? null;
}

const wallToUtcMs = (wall: string): number => Date.parse(wall.length === 10 ? `${wall}T00:00:00Z` : `${wall}Z`);

function zoneOffsetMs(zone: string, at: number): number {
  const f = formatterFor(zone);
  if (!f) return 0;
  const p: Record<string, number> = {};
  for (const { type, value } of f.formatToParts(at)) if (type !== 'literal') p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000;
}

/** The moment a wall-clock time stands for. */
export function toInstant({ wall, zone }: IcsTime): number {
  if (zone === 'floating' || wall.length === 10) {
    const [d, t = '00:00:00'] = wall.split('T');
    const [y, mo, day] = d.split('-').map(Number);
    const [h, mi, s = 0] = t.split(':').map(Number);
    return new Date(y, mo - 1, day, h, mi, s).getTime();
  }
  const utc = wallToUtcMs(wall);
  if (zone === 'UTC') return utc;
  const fixed = /^([+-])(\d\d):(\d\d)$/.exec(zone);
  if (fixed) return utc - (fixed[1] === '-' ? -1 : 1) * (Number(fixed[2]) * 60 + Number(fixed[3])) * 60_000;
  // Two passes settle the offset on both sides of a clock change. In the skipped hour of spring the
  // passes disagree, and the first offset gives the time the clocks jump to.
  const first = zoneOffsetMs(zone, utc);
  const second = zoneOffsetMs(zone, utc - first);
  if (first === second) return utc - first;
  const third = zoneOffsetMs(zone, utc - second);
  return third === second ? utc - second : utc - Math.min(first, second);
}

function parseTime(value: string, params: Record<string, string>, zones: ZoneBook): IcsTime | null {
  const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)?(Z)?)?$/.exec(value.trim());
  if (!m) return null;
  const day = `${m[1]}-${m[2]}-${m[3]}`;
  const probe = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(probe.getTime()) || probe.toISOString().slice(0, 10) !== day) return null;
  if (!m[4] || params.VALUE === 'DATE') return { wall: day, zone: 'floating' };
  if (Number(m[4]) > 23 || Number(m[5]) > 59) return null;
  const wall = `${day}T${m[4]}:${m[5]}:${m[6] && Number(m[6]) < 60 ? m[6] : '00'}`;
  if (m[7]) return { wall, zone: 'UTC' };
  return { wall, zone: params.TZID ? zones.get(params.TZID) : 'floating' };
}

/** Zones named in the file, with VTIMEZONE offsets as the fallback for names nobody else knows. */
class ZoneBook {
  offsets = new Map<string, { standard?: string; daylight?: boolean; location?: string }>();
  unknown = new Set<string>();
  private cache = new Map<string, string>();
  get(tzid: string): string {
    let z = this.cache.get(tzid);
    if (z) return z;
    const def = this.offsets.get(tzid);
    const known = resolveZone(tzid) ?? (def?.location ? resolveZone(def.location) : null);
    if (known) z = known;
    else {
      z = def?.standard ?? 'floating';
      if (!def?.standard || def.daylight) this.unknown.add(tzid);
    }
    this.cache.set(tzid, z);
    return z;
  }
}

/* ------------------------------------------------------------------------------- Recurrence */

const WEEKDAY_CODES = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

export interface RRule {
  freq: 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';
  interval: number;
  count: number | null;
  until: { wall: string; utc: boolean } | null;
  byDay: { n: number; day: number }[];
  byMonthDay: number[];
  byMonth: number[];
  bySetPos: number[];
  /** 0 = Monday. */
  wkst: number;
}

/** Read an RRULE, or null when it uses something this reader does not support. */
export function parseRRule(value: string): RRule | null {
  const parts = new Map<string, string>();
  for (const kv of value.toUpperCase().split(';')) {
    const [k, v] = kv.split('=');
    if (k && v) parts.set(k.trim(), v.trim());
  }
  const freq = parts.get('FREQ');
  if (freq !== 'DAILY' && freq !== 'WEEKLY' && freq !== 'MONTHLY' && freq !== 'YEARLY') return null;
  for (const k of parts.keys()) if (['BYHOUR', 'BYMINUTE', 'BYSECOND', 'BYWEEKNO', 'BYYEARDAY'].includes(k)) return null;
  const ints = (k: string, lo: number, hi: number): number[] | null => {
    const raw = parts.get(k);
    if (!raw) return [];
    const list = raw.split(',').map(Number);
    return list.every((n) => Number.isInteger(n) && n !== 0 && n >= lo && n <= hi) ? list : null;
  };
  const byMonthDay = ints('BYMONTHDAY', -31, 31);
  const byMonth = ints('BYMONTH', 1, 12);
  const bySetPos = ints('BYSETPOS', -366, 366);
  if (!byMonthDay || !byMonth || !bySetPos) return null;
  const byDay: RRule['byDay'] = [];
  for (const d of parts.get('BYDAY')?.split(',') ?? []) {
    const m = /^([+-]?\d{1,2})?(MO|TU|WE|TH|FR|SA|SU)$/.exec(d);
    if (!m) return null;
    byDay.push({ n: Number(m[1] ?? 0), day: WEEKDAY_CODES.indexOf(m[2]) });
  }
  const interval = Number(parts.get('INTERVAL') ?? 1);
  const count = parts.has('COUNT') ? Number(parts.get('COUNT')) : null;
  if (!Number.isInteger(interval) || interval < 1 || (count !== null && (!Number.isInteger(count) || count < 1))) return null;
  let until: RRule['until'] = null;
  if (parts.has('UNTIL')) {
    const m = /^(\d{4})(\d\d)(\d\d)(?:T(\d\d)(\d\d)(\d\d)(Z)?)?$/.exec(parts.get('UNTIL')!);
    if (!m) return null;
    // A date-only end includes that whole day.
    until = { wall: `${m[1]}-${m[2]}-${m[3]}T${m[4] ? `${m[4]}:${m[5]}:${m[6]}` : '23:59:59'}`, utc: Boolean(m[7]) };
  }
  return { freq, interval, count, until, byDay, byMonthDay, byMonth, bySetPos, wkst: Math.max(0, WEEKDAY_CODES.indexOf(parts.get('WKST') ?? 'MO')) };
}

/* Calendar days are counted from 1970-01-01, so date maths never meets a clock change. */
const dayNumber = (y: number, m: number, d: number): number => Date.UTC(y, m, d) / DAY_MS;
const dayOfWall = (wall: string): number => wallToUtcMs(wall.slice(0, 10)) / DAY_MS;
const isoDay = (n: number): string => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** 0 = Monday. 1970-01-01 was a Thursday. */
const weekdayOf = (n: number): number => (((n + 3) % 7) + 7) % 7;

/** Days in [first, last] matching BYDAY, where "2MO" counts within that range. */
function byDayIn(first: number, last: number, byDay: RRule['byDay']): number[] {
  const out: number[] = [];
  for (const { n, day } of byDay) {
    const lead = (day - weekdayOf(first) + 7) % 7;
    const back = (weekdayOf(last) - day + 7) % 7;
    if (n > 0) out.push(first + lead + (n - 1) * 7);
    else if (n < 0) out.push(last - back + (n + 1) * 7);
    else for (let d = first + lead; d <= last; d += 7) out.push(d);
  }
  return out.filter((d) => d >= first && d <= last);
}

function monthDays(r: RRule, y: number, m: number, anchorDay: number): number[] {
  const first = dayNumber(y, m, 1);
  const last = dayNumber(y, m + 1, 1) - 1;
  const len = last - first + 1;
  const fromDates = r.byMonthDay.map((d) => (d > 0 ? d : len + d + 1)).filter((d) => d >= 1 && d <= len).map((d) => first + d - 1);
  if (r.byDay.length) {
    const days = byDayIn(first, last, r.byDay);
    if (!r.byMonthDay.length) return days;
    const ok = new Set(fromDates);
    return days.filter((d) => ok.has(d));
  }
  if (r.byMonthDay.length) return fromDates;
  return anchorDay <= len ? [first + anchorDay - 1] : [];
}

/** Every day a rule lands on from its start until `lastDay`, in order. `fromDay` lets long-running rules skip ahead. */
function* ruleDays(r: RRule, startDay: number, fromDay: number, lastDay: number): Generator<number> {
  const start = new Date(startDay * DAY_MS);
  const [y0, m0, d0] = [start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate()];
  const weekStart = startDay - ((weekdayOf(startDay) - r.wkst + 7) % 7);
  const target = new Date(Math.max(fromDay, startDay) * DAY_MS);
  // COUNT has to be counted from the first occurrence; anything else can start near the window.
  const skip = r.count !== null ? 0 : {
    DAILY: Math.floor((fromDay - startDay) / r.interval),
    WEEKLY: Math.floor((fromDay - weekStart) / 7 / r.interval),
    MONTHLY: Math.floor(((target.getUTCFullYear() - y0) * 12 + target.getUTCMonth() - m0) / r.interval),
    YEARLY: Math.floor((target.getUTCFullYear() - y0) / r.interval),
  }[r.freq] - 1;
  for (let i = Math.max(0, skip), steps = 0; steps < MAX_STEPS; i++, steps++) {
    let periodStart: number;
    let days: number[];
    if (r.freq === 'DAILY') {
      periodStart = startDay + i * r.interval;
      const dt = new Date(periodStart * DAY_MS);
      const len = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)).getUTCDate();
      const ok =
        (!r.byDay.length || r.byDay.some((x) => x.day === weekdayOf(periodStart))) &&
        (!r.byMonthDay.length || r.byMonthDay.some((d) => (d > 0 ? d : len + d + 1) === dt.getUTCDate()));
      days = ok ? [periodStart] : [];
    } else if (r.freq === 'WEEKLY') {
      periodStart = weekStart + i * r.interval * 7;
      days = r.byDay.length ? byDayIn(periodStart, periodStart + 6, r.byDay.map((x) => ({ ...x, n: 0 }))) : [periodStart + ((weekdayOf(startDay) - r.wkst + 7) % 7)];
    } else if (r.freq === 'MONTHLY') {
      const m = m0 + i * r.interval;
      periodStart = dayNumber(y0, m, 1);
      days = monthDays(r, y0 + Math.floor(m / 12), m % 12, d0);
    } else {
      const y = y0 + i * r.interval;
      periodStart = dayNumber(y, 0, 1);
      if (r.byDay.length && !r.byMonth.length && !r.byMonthDay.length) days = byDayIn(periodStart, dayNumber(y, 11, 31), r.byDay);
      else {
        const months = r.byMonth.length ? r.byMonth.map((x) => x - 1) : r.byMonthDay.length ? Array.from({ length: 12 }, (_, k) => k) : [m0];
        days = months.flatMap((m) => monthDays(r, y, m, d0));
      }
    }
    if (periodStart > lastDay) return;
    if (r.byMonth.length) days = days.filter((d) => r.byMonth.includes(new Date(d * DAY_MS).getUTCMonth() + 1));
    days = [...new Set(days)].sort((a, b) => a - b);
    if (r.bySetPos.length) {
      const all = days;
      days = [...new Set(r.bySetPos.map((p) => all[p > 0 ? p - 1 : all.length + p]).filter((d) => d !== undefined))].sort((a, b) => a - b);
    }
    for (const d of days) if (d >= startDay && d <= lastDay) yield d;
  }
}

const rules = new Map<string, RRule | null>();
function ruleOf(value: string): RRule | null {
  let r = rules.get(value);
  if (r === undefined) {
    if (rules.size > 5000) rules.clear();
    r = parseRRule(value);
    rules.set(value, r);
  }
  return r;
}

/** Every occurrence that touches [from, to), sorted by start. */
export function expandIcsEvents<T extends IcsEvent>(events: readonly T[], from: Date, to: Date): IcsOccurrence<T>[] {
  const lo = from.getTime();
  const hi = to.getTime();
  const out: IcsOccurrence<T>[] = [];
  // Zones differ by up to 14 hours, so wall-clock days are compared with a day to spare.
  const loDay = Math.floor((lo - from.getTimezoneOffset() * 60_000) / DAY_MS) - 1;
  const hiDay = Math.floor((hi - to.getTimezoneOffset() * 60_000) / DAY_MS) + 1;
  for (const ev of events) {
    const startDay = dayOfWall(ev.start.wall);
    const spanDays = Math.ceil(ev.minutes / 1440);
    if (startDay > hiDay && !ev.rdates.length) continue;
    const rule = ev.rrule ? ruleOf(ev.rrule) : null;
    if (!rule && !ev.rdates.length && startDay + spanDays < loDay) continue;
    const time = ev.start.wall.slice(10);
    const seen = new Set<number>();
    const skipAt = new Set<number>();
    const skipDay = new Set<string>();
    for (const x of ev.exdates) (x.wall.length === 10 && !ev.allDay ? skipDay.add(x.wall) : skipAt.add(toInstant(x)));

    const push = (t: IcsTime) => {
      const start = toInstant(t);
      if (seen.has(start) || skipAt.has(start) || skipDay.has(t.wall.slice(0, 10))) return;
      seen.add(start);
      const end = ev.allDay ? toInstant({ wall: isoDay(dayOfWall(t.wall) + Math.max(1, Math.round(ev.minutes / 1440))), zone: 'floating' }) : start + ev.minutes * 60_000;
      if (start < hi && (end > lo || (end === start && start >= lo))) out.push({ event: ev, start: new Date(start), end: new Date(end) });
    };

    push(ev.start);
    if (rule) {
      const until = rule.until;
      const untilMs = until?.utc && !ev.allDay ? Date.parse(`${until.wall}Z`) : null;
      let n = 0;
      let first = true;
      for (const d of ruleDays(rule, startDay, loDay - spanDays, hiDay)) {
        // The event's own start is always its first occurrence, also when the rule would not produce it.
        if (first && rule.count !== null && d !== startDay) n++;
        first = false;
        if (rule.count !== null && ++n > rule.count) break;
        const t = { wall: isoDay(d) + time, zone: ev.start.zone };
        if (untilMs !== null) {
          if (toInstant(t) > untilMs) break;
        } else if (until && (ev.allDay ? t.wall > until.wall.slice(0, 10) : t.wall > until.wall)) break;
        push(t);
      }
    }
    for (const t of ev.rdates) push(t);
  }
  return out.sort((a, b) => a.start.getTime() - b.start.getTime() || b.end.getTime() - a.end.getTime());
}

/* ---------------------------------------------------------------------------------- Reading */

/** Read a calendar file. Throws with a plain message when it is not one. */
export function parseIcs(text: string): IcsParseResult {
  if (text.length > MAX_ICS_BYTES) throw new Error('This calendar file is larger than 10 MB. Export a shorter period and try again.');
  const lines = unfold(text);
  if (!lines.some((l) => /^BEGIN:VCALENDAR\s*$/i.test(l))) throw new Error('This is not a calendar file (.ics).');

  const zones = new ZoneBook();
  const raw: { props: Prop[] }[] = [];
  let name = '';
  const stack: string[] = [];
  let current: Prop[] | null = null;
  let tz: { id: string; standard?: string; daylight?: boolean; location?: string } | null = null;
  let truncated = false;
  for (const line of lines) {
    if (!line) continue;
    const p = parseLine(line);
    if (!p) continue;
    if (p.name === 'BEGIN') {
      const c = p.value.trim().toUpperCase();
      stack.push(c);
      if (c === 'VEVENT') current = [];
      if (c === 'VTIMEZONE') tz = { id: '' };
      continue;
    }
    if (p.name === 'END') {
      const c = stack.pop();
      if (c === 'VEVENT' && current) {
        if (raw.length < MAX_ICS_EVENTS) raw.push({ props: current });
        else truncated = true;
        current = null;
      }
      if (c === 'VTIMEZONE' && tz) {
        if (tz.id) zones.offsets.set(tz.id, tz);
        tz = null;
      }
      continue;
    }
    const where = stack[stack.length - 1];
    // Alarms and other parts nested in an event have their own times and titles: only the event's count.
    if (where === 'VEVENT' && current) current.push(p);
    else if (tz) {
      if (p.name === 'TZID') tz.id = p.value.trim();
      else if (p.name === 'X-LIC-LOCATION') tz.location = p.value.trim();
      else if (p.name === 'TZOFFSETTO') {
        const m = /^([+-]\d\d)(\d\d)/.exec(p.value.trim());
        if (where === 'DAYLIGHT') tz.daylight = true;
        else if (m) tz.standard = `${m[1]}:${m[2]}`;
      }
    } else if (where === 'VCALENDAR' && p.name === 'X-WR-CALNAME') name = oneLine(p.value);
  }

  interface Read {
    uid: string;
    sequence: number;
    recurrenceId: IcsTime | null;
    cancelled: boolean;
    event: IcsEvent;
  }
  const byKey = new Map<string, Read>();
  let unreadable = 0;
  let badRules = 0;
  let futureEdits = 0;
  raw.forEach(({ props }, i) => {
    const one = (n: string) => props.find((p) => p.name === n);
    const startProp = one('DTSTART');
    const start = startProp && parseTime(startProp.value, startProp.params, zones);
    if (!start) {
      unreadable++;
      return;
    }
    const allDay = start.wall.length === 10;
    const endProp = one('DTEND');
    const end = endProp && parseTime(endProp.value, endProp.params, zones);
    const duration = one('DURATION');
    let minutes: number | null = null;
    if (end) minutes = allDay ? (dayOfWall(end.wall) - dayOfWall(start.wall)) * 1440 : (toInstant(end) - toInstant(start)) / 60_000;
    else if (duration) minutes = parseDurationMinutes(duration.value);
    if (minutes === null || minutes <= 0) minutes = allDay ? 1440 : 30;
    if (allDay) minutes = Math.max(1440, Math.round(minutes / 1440) * 1440);

    const times = (n: string) =>
      props
        .filter((p) => p.name === n && p.params.VALUE !== 'PERIOD')
        .flatMap((p) => p.value.split(',').map((v) => parseTime(v, p.params, zones)))
        .filter((t): t is IcsTime => t !== null)
        .slice(0, MAX_EXDATES);
    let rrule = one('RRULE')?.value.trim().slice(0, 500) ?? null;
    if (rrule && !parseRRule(rrule)) {
      rrule = null;
      badRules++;
    }
    const recur = one('RECURRENCE-ID');
    if (recur?.params.RANGE === 'THISANDFUTURE') futureEdits++;
    const status = one('STATUS')?.value.trim().toUpperCase();
    const read: Read = {
      uid: one('UID')?.value.trim() || `no-uid-${i}`,
      sequence: Number(one('SEQUENCE')?.value) || 0,
      recurrenceId: recur ? parseTime(recur.value, recur.params, zones) : null,
      cancelled: status === 'CANCELLED',
      event: {
        title: oneLine(one('SUMMARY')?.value ?? '') || 'Busy',
        location: oneLine(one('LOCATION')?.value ?? ''),
        allDay,
        start,
        minutes,
        rrule: recur ? null : rrule,
        exdates: times('EXDATE'),
        rdates: recur ? [] : times('RDATE'),
        busy: one('TRANSP')?.value.trim().toUpperCase() !== 'TRANSPARENT' && one('X-MICROSOFT-CDO-BUSYSTATUS')?.value.trim().toUpperCase() !== 'FREE',
      },
    };
    const key = `${read.uid}\n${read.recurrenceId ? toInstant(read.recurrenceId) : ''}`;
    const before = byKey.get(key);
    if (!before || read.sequence >= before.sequence) byKey.set(key, read);
  });

  // A changed or cancelled occurrence replaces the one its series would have produced.
  const masters = new Map<string, Read>();
  for (const r of byKey.values()) if (!r.recurrenceId) masters.set(r.uid, r);
  for (const r of byKey.values()) {
    const master = r.recurrenceId && masters.get(r.uid);
    if (master && r.recurrenceId) master.event.exdates.push(r.recurrenceId);
  }
  const events = [...byKey.values()].filter((r) => !r.cancelled && !(r.recurrenceId && masters.get(r.uid)?.cancelled)).map((r) => r.event);

  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const warnings: string[] = [];
  if (truncated) warnings.push(`Only the first ${MAX_ICS_EVENTS.toLocaleString('en-US')} events were read.`);
  if (unreadable) warnings.push(`${plural(unreadable, 'event has', 'events have')} no readable start time and ${unreadable === 1 ? 'was' : 'were'} skipped.`);
  if (badRules) warnings.push(`${plural(badRules, 'event repeats', 'events repeat')} in a way Sundial cannot read, so only the first date is shown.`);
  if (futureEdits) warnings.push(`${plural(futureEdits, 'series was', 'series were')} changed partway through; later dates may show the original time.`);
  if (zones.unknown.size) warnings.push(`Unknown time zone ${[...zones.unknown].slice(0, 3).join(', ')}: check those event times.`);
  return { name, events, warnings };
}

/* ---------------------------------------------------------------------------------- Writing */

export interface IcsOutEvent {
  /** Stable, so importing the file again updates events instead of doubling them. */
  uid: string;
  title: string;
  /** A Date for a timed event, or a local "yyyy-MM-dd" for an all-day one. */
  start: Date | string;
  /** Exclusive end; all-day events default to one day. */
  end?: Date;
  category?: string;
  /** Free time: does not block the calendar it is imported into. */
  free?: boolean;
}

export const escapeText = (v: string): string => v.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r\n?|\n/g, '\\n');

const encoder = new TextEncoder();
/** Fold a line at 75 octets without cutting a character in half. */
export function foldLine(line: string): string {
  let out = '';
  let size = 0;
  for (const ch of line) {
    const n = encoder.encode(ch).length;
    if (size + n > 75) {
      out += '\r\n ';
      size = 1;
    }
    out += ch;
    size += n;
  }
  return out;
}

const utcStamp = (d: Date): string => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/** Write events as an .ics file that Google Calendar, Outlook and Apple Calendar can import. */
export function buildIcs(events: readonly IcsOutEvent[], opts: { name: string; now: Date }): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Sundial//Sundial//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', `X-WR-CALNAME:${escapeText(opts.name)}`];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${escapeText(e.uid)}@sundial`, `DTSTAMP:${utcStamp(opts.now)}`);
    if (typeof e.start === 'string') {
      const day = dayOfWall(e.start);
      lines.push(`DTSTART;VALUE=DATE:${e.start.replace(/-/g, '')}`, `DTEND;VALUE=DATE:${isoDay(day + 1).replace(/-/g, '')}`);
    } else {
      lines.push(`DTSTART:${utcStamp(e.start)}`, `DTEND:${utcStamp(e.end ?? new Date(e.start.getTime() + 30 * 60_000))}`);
    }
    lines.push(`SUMMARY:${escapeText(e.title)}`);
    if (e.category) lines.push(`CATEGORIES:${escapeText(e.category)}`);
    lines.push(`TRANSP:${e.free ? 'TRANSPARENT' : 'OPAQUE'}`, 'END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

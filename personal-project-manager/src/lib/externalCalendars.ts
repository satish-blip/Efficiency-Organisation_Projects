/** Imported calendars: storing them, showing them on a day, and exporting Sundial's own dates. */
import { addDays } from 'date-fns';
import { db } from '@/db/database';
import { nowISO, parseDate, uid } from '@/lib/utils';
import type { ExternalCalendar, ExternalEvent } from '@/types/external';
import { expandIcsEvents, MAX_ICS_BYTES, parseIcs, type IcsOccurrence } from './ics';

/** Muted colors that stay apart from the routine palette. */
const COLORS = ['#64748b', '#7c3aed', '#0f766e', '#be185d', '#a16207', '#4d7c0f'];

export interface ExternalDayEvent {
  key: string;
  title: string;
  location: string;
  calendar: ExternalCalendar;
  allDay: boolean;
  busy: boolean;
  start: Date;
  end: Date;
  /** Minutes from midnight, cut to this day. */
  from: number;
  to: number;
}

export interface ImportedCalendar {
  calendar: ExternalCalendar;
  replaced: boolean;
  warnings: string[];
}

export const isIcsFile = (f: File): boolean => /\.(ics|ical)$/i.test(f.name) || f.type === 'text/calendar';

/** Read a file and store it. A calendar with the same name is replaced, so importing again refreshes it. */
export async function importIcsFile(file: File): Promise<ImportedCalendar> {
  if (file.size > MAX_ICS_BYTES) throw new Error('This calendar file is larger than 10 MB. Export a shorter period and try again.');
  const parsed = parseIcs(await file.text());
  if (!parsed.events.length) throw new Error(parsed.warnings[0] ?? 'This calendar has no events in it.');
  const name = (parsed.name || file.name.replace(/\.[^.]+$/, '') || 'Calendar').slice(0, 80);
  const now = nowISO();
  return db.transaction('rw', db.externalCalendars, db.externalEvents, async () => {
    const all = await db.externalCalendars.toArray();
    const before = all.find((c) => c.name.toLowerCase() === name.toLowerCase());
    const calendar: ExternalCalendar = {
      id: before?.id ?? uid(),
      name,
      color: before?.color ?? COLORS.find((c) => !all.some((x) => x.color === c)) ?? COLORS[all.length % COLORS.length],
      visible: true,
      eventCount: parsed.events.length,
      importedAt: now,
      updatedAt: now,
    };
    if (before) await db.externalEvents.where('calendarId').equals(before.id).delete();
    await db.externalCalendars.put(calendar);
    await db.externalEvents.bulkPut(parsed.events.map((e): ExternalEvent => ({ ...e, id: uid(), calendarId: calendar.id })));
    return { calendar, replaced: Boolean(before), warnings: parsed.warnings };
  });
}

export async function setCalendarVisible(id: string, visible: boolean): Promise<void> {
  await db.externalCalendars.update(id, { visible, updatedAt: nowISO() });
}

/** Remove a calendar and its events; the returned function puts them back. */
export async function removeCalendar(id: string): Promise<() => Promise<void>> {
  const calendar = await db.externalCalendars.get(id);
  const events = await db.externalEvents.where('calendarId').equals(id).toArray();
  await db.transaction('rw', db.externalCalendars, db.externalEvents, async () => {
    await db.externalEvents.where('calendarId').equals(id).delete();
    await db.externalCalendars.delete(id);
  });
  return async () => {
    if (!calendar) return;
    await db.transaction('rw', db.externalCalendars, db.externalEvents, async () => {
      await db.externalCalendars.put({ ...calendar, updatedAt: nowISO() });
      await db.externalEvents.bulkPut(events);
    });
  };
}

export type ShownOccurrence = IcsOccurrence<ExternalEvent> & { calendar: ExternalCalendar; key: string };

/** Occurrences from visible calendars that touch [from, to). */
export function occurrencesBetween(calendars: readonly ExternalCalendar[], events: readonly ExternalEvent[], from: Date, to: Date): ShownOccurrence[] {
  const shown = new Map(calendars.filter((c) => c.visible).map((c) => [c.id, c]));
  if (!shown.size) return [];
  return expandIcsEvents(
    events.filter((e) => shown.has(e.calendarId)),
    from,
    to,
  ).map((o) => ({ ...o, calendar: shown.get(o.event.calendarId)!, key: `${o.event.id}:${o.start.getTime()}` }));
}

/** One local day's events, with times cut to that day. */
export function externalDay(calendars: readonly ExternalCalendar[], events: readonly ExternalEvent[], day: string): ExternalDayEvent[] {
  const from = parseDate(day);
  if (!from) return [];
  const to = addDays(from, 1);
  const minutes = (d: Date) => (d <= from ? 0 : d >= to ? 1440 : d.getHours() * 60 + d.getMinutes());
  return occurrencesBetween(calendars, events, from, to).map(({ event, calendar, key, start, end }) => ({
    key,
    title: event.title,
    location: event.location,
    calendar,
    allDay: event.allDay,
    busy: event.busy,
    start,
    end,
    from: minutes(start),
    to: minutes(end),
  }));
}

/** Times on a day that planning should leave alone. */
export const busyRanges = (events: readonly ExternalDayEvent[]): (readonly [number, number])[] =>
  events.filter((e) => e.busy && !e.allDay && e.to > e.from).map((e) => [e.from, e.to] as const);

export async function busyOn(day: string): Promise<(readonly [number, number])[]> {
  const calendars = await db.externalCalendars.toArray();
  if (!calendars.some((c) => c.visible)) return [];
  return busyRanges(externalDay(calendars, await db.externalEvents.toArray(), day));
}

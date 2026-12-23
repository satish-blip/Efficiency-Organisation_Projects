import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db } from '@/db/database';
import { externalDay, type ExternalDayEvent } from '@/lib/externalCalendars';
import type { ExternalCalendar, ExternalEvent } from '@/types/external';

const NO_CALENDARS: ExternalCalendar[] = [];
const NO_EVENTS: ExternalEvent[] = [];

/** Imported calendars and their events (empty until loaded). */
export function useExternalCalendars(): { calendars: ExternalCalendar[]; events: ExternalEvent[] } {
  const calendars = useLiveQuery(() => db.externalCalendars.orderBy('name').toArray(), []) ?? NO_CALENDARS;
  const events = useLiveQuery(() => db.externalEvents.toArray(), []) ?? NO_EVENTS;
  return useMemo(() => ({ calendars, events }), [calendars, events]);
}

/** Read-only events on one local day (yyyy-MM-dd). */
export function useExternalDay(day: string): ExternalDayEvent[] {
  const { calendars, events } = useExternalCalendars();
  return useMemo(() => externalDay(calendars, events, day), [calendars, events, day]);
}

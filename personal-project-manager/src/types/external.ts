import type { IcsEvent } from '@/lib/ics';
import type { ID, ISODateTime } from './models';

/** A calendar file the person imported. Read-only: its events never become tasks. */
export interface ExternalCalendar {
  id: ID;
  name: string;
  color: string;
  /** Shown on Calendar and Today. */
  visible: boolean;
  eventCount: number;
  importedAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ExternalEvent extends IcsEvent {
  id: ID;
  calendarId: ID;
}

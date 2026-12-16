/** Live Team mode data (people, teams, lines, feedback, meetings). Empty arrays until loaded. */
import { useEffect, useMemo } from 'react';
import { setQuickPeople } from '@/lib/quickParse';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '@/db/database';
import type { Feedback, Meeting, Person, ReportingLine, TeamUnit } from '@/types/team';
import { useSettings } from '@/store/settings';

export interface TeamData {
  loaded: boolean;
  people: Person[];
  units: TeamUnit[];
  lines: ReportingLine[];
  feedback: Feedback[];
  meetings: Meeting[];
  personById: Map<string, Person>;
  unitById: Map<string, TeamUnit>;
  /** "Asha Rao" for an id, or "Me" when empty. */
  nameOf: (id: string | null | undefined) => string;
  meId: string | null;
}

export function useTeam(): TeamData {
  const people = useLiveQuery(() => db.people.toArray(), []);
  const units = useLiveQuery(() => db.teamUnits.toArray(), []);
  const lines = useLiveQuery(() => db.reportingLines.toArray(), []);
  const feedback = useLiveQuery(() => db.feedback.toArray(), []);
  const meetings = useLiveQuery(() => db.meetings.toArray(), []);
  const meId = useSettings((s) => s.meId);
  return useMemo(() => {
    const p = [...(people ?? [])].sort((a, b) => a.name.localeCompare(b.name));
    const personById = new Map(p.map((x) => [x.id, x]));
    return {
      loaded: !!(people && units && lines && feedback && meetings),
      people: p,
      units: [...(units ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
      lines: lines ?? [],
      feedback: feedback ?? [],
      meetings: [...(meetings ?? [])].sort((a, b) => b.date.localeCompare(a.date)),
      personById,
      unitById: new Map((units ?? []).map((x) => [x.id, x])),
      nameOf: (id) => (id ? personById.get(id)?.name ?? 'Removed person' : 'Me'),
      meId: meId && personById.has(meId) ? meId : null,
    };
  }, [people, units, lines, feedback, meetings, meId]);
}

/** People as select options, "Me" first. */
export function personOptions(t: TeamData, meLabel = 'Me') {
  return [{ value: '', label: meLabel }, ...t.people.filter((p) => p.id !== t.meId).map((p) => ({ value: p.id, label: p.name }))];
}

/** Keeps quick add's +person list in step with the org (empty in personal mode). */
export function useQuickPeopleSync(): void {
  const on = useSettings((s) => s.teamMode);
  const people = useLiveQuery(() => (on ? db.people.toArray() : Promise.resolve([] as Person[])), [on]);
  useEffect(() => {
    setQuickPeople((people ?? []).map((p) => ({ id: p.id, name: p.name })));
  }, [people]);
}

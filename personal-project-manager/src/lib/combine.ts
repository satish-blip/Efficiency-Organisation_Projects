/**
 * Merging two goals, or two projects, into one: the rules, with no database access.
 * "Source" is the one that goes away, "target" the one that stays. The merged timeline runs from
 * the earlier start to the later end. Everything only one of them has is kept.
 */
import type { Goal, ID, ISODate, Project } from '@/types/models';
import type { ProjectTeam } from '@/types/team';
import { upstreamOf } from './dependencies';

export type MergeKind = 'goal' | 'project';

type MaybeDate = ISODate | null | undefined;
/** ISO dates sort as text. A missing date never wins over a real one. */
export const earlier = (a: MaybeDate, b: MaybeDate): ISODate | null => (a && b ? (a < b ? a : b) : a || b || null);
export const later = (a: MaybeDate, b: MaybeDate): ISODate | null => (a && b ? (a > b ? a : b) : a || b || null);

const union = <T>(a: readonly T[] = [], b: readonly T[] = []): T[] => [...new Set([...a, ...b])];

/** Keep both texts, once each. */
function joinText(a: string, b: string): string {
  const x = a.trim();
  const y = b.trim();
  if (!y || x.includes(y)) return a;
  return x ? `${x}\n\n${y}` : b;
}

/** Swap one id for another in a list, without leaving it there twice. */
export const replaceId = (ids: readonly ID[], from: ID, to: ID): ID[] => [...new Set(ids.map((x) => (x === from ? to : x)))];

/** Move `id` to the place `targetId` holds now; everything between shifts by one. */
export function moveToPlaceOf(ids: readonly ID[], id: ID, targetId: ID): ID[] {
  const from = ids.indexOf(id);
  const to = ids.indexOf(targetId);
  if (from < 0 || to < 0 || from === to) return [...ids];
  const next = [...ids];
  next.splice(from, 1);
  next.splice(to, 0, id);
  return next;
}

export function combineGoals(source: Goal, target: Goal, title = target.title): Goal {
  // No end date is later than any end date, so an ongoing goal stays ongoing.
  const ongoing = !!source.ongoing || !!target.ongoing;
  return {
    ...target,
    title: title.trim() || target.title,
    description: joinText(target.description, source.description),
    startDate: earlier(source.startDate, target.startDate),
    targetDate: ongoing ? null : later(source.targetDate, target.targetDate),
    ongoing,
    projectIds: union(target.projectIds, source.projectIds),
  };
}

function combineTeams(a: ProjectTeam | null | undefined, b: ProjectTeam | null | undefined): ProjectTeam | null | undefined {
  if (!a || !b) return a ?? b;
  const members = [...(a.members ?? []), ...(b.members ?? []).filter((m) => !a.members?.some((x) => x.employee_id === m.employee_id))];
  return {
    ...b,
    ...a,
    accountableId: a.accountableId ?? b.accountableId,
    consulted: union(a.consulted, b.consulted),
    informed: union(a.informed, b.informed),
    unitIds: union(a.unitIds, b.unitIds),
    members,
    milestones: [...(a.milestones ?? []), ...(b.milestones ?? [])],
  };
}

const CLOSED = new Set<Project['status']>(['completed', 'cancelled']);

/** `hasTasks`: whether the merged project has any tasks, so its progress can come from them. */
export function combineProjects(source: Project, target: Project, hasTasks: boolean, name = target.name): Project {
  const drop = (ids: readonly ID[] = []) => ids.filter((x) => x !== source.id && x !== target.id);
  return {
    ...target,
    name: name.trim() || target.name,
    description: joinText(target.description, source.description),
    notes: joinText(target.notes, source.notes),
    startDate: earlier(source.startDate, target.startDate),
    endDate: later(source.endDate, target.endDate),
    // Work that is still open cannot sit in a closed project.
    status: CLOSED.has(target.status) && !CLOSED.has(source.status) ? 'active' : target.status,
    // A figure set by hand for half of the work says nothing about all of it.
    progressMode: hasTasks ? 'auto' : target.progressMode,
    budget: source.budget == null && target.budget == null ? null : (source.budget ?? 0) + (target.budget ?? 0),
    tags: union(target.tags, source.tags),
    dependsOn: union(drop(target.dependsOn), drop(source.dependsOn)),
    reminderAt: target.reminderAt ?? source.reminderAt ?? null,
    team: combineTeams(target.team, source.team),
  };
}

/**
 * Every project a merge changes, except the source. Sub-projects and projects that start after the
 * source now belong to the target. Links that would make a loop are left out.
 */
export function relinkProjects(all: readonly Project[], source: Project, merged: Project): Project[] {
  const byId = new Map(all.map((p) => [p.id, p]));
  const isUnder = (id: ID, root: ID) => {
    const seen = new Set<ID>();
    for (let cur: ID | null | undefined = id; cur && !seen.has(cur); cur = byId.get(cur)?.parentProjectId) {
      if (cur === root) return true;
      seen.add(cur);
    }
    return false;
  };
  // Merging a parent into its own sub-project: the sub-project takes the parent's place.
  const target: Project = isUnder(merged.id, source.id) ? { ...merged, parentProjectId: source.parentProjectId ?? null } : merged;
  const changed: Project[] = [];
  for (const p of all) {
    if (p.id === source.id || p.id === target.id) continue;
    const child = p.parentProjectId === source.id;
    const after = !!p.dependsOn?.includes(source.id);
    if (!child && !after) continue;
    changed.push({ ...p, ...(child ? { parentProjectId: target.id } : {}), ...(after ? { dependsOn: replaceId(p.dependsOn!, source.id, target.id) } : {}) });
  }
  const deps = new Map([...all, ...changed].map((p) => [p.id, p.dependsOn ?? []]));
  deps.delete(source.id);
  deps.set(target.id, []);
  const safe = (target.dependsOn ?? []).filter((d) => !upstreamOf(d, (x) => deps.get(x)).has(target.id));
  return [{ ...target, dependsOn: safe }, ...changed];
}

/** Point `[[Goal: Old name]]` links in a note at the new name. */
export function renameWikiLinks(content: string, kind: MergeKind, from: string, to: string): string {
  const clean = (s: string) => s.replace(/[[\]\r\n]/g, '').trim();
  const old = clean(from).toLowerCase();
  if (!old || !content.includes('[[')) return content;
  return content.replace(/\[\[([^[\]\r\n]{1,140})\]\]/g, (link, inner: string) => {
    const m = /^\s*(goal|project)\s*:\s*(.+?)\s*$/i.exec(inner);
    return m && m[1].toLowerCase() === kind && m[2].toLowerCase() === old ? `[[${m[1]}: ${clean(to)}]]` : link;
  });
}

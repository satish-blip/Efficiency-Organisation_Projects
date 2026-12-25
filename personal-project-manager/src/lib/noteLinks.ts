import type { Goal, ID, Note, NoteType, Project, Task } from '@/types/models';
import type { Person, TeamUnit } from '@/types/team';
import { taskHome } from './taskHome';

export type NoteEntityKind = 'goal' | 'project' | 'task' | 'note' | 'person' | 'team';

export interface NoteEntity {
  kind: NoteEntityKind;
  id: ID;
  label: string;
  color: string;
  subtitle?: string;
}

export interface ParsedNoteLink {
  raw: string;
  lineNumber: number;
  lineText: string;
  target: NoteEntity | null;
}

export interface NoteLinks {
  projectIds: ID[];
  goalIds: ID[];
  taskIds: ID[];
  personIds: ID[];
  teamUnitIds: ID[];
}

function uniq(list: (ID | null | undefined)[]): ID[] {
  const out: ID[] = [];
  const seen = new Set<ID>();
  for (const x of list) {
    if (x && !seen.has(x)) {
      seen.add(x);
      out.push(x);
    }
  }
  return out;
}

/** Read all links from a Note, seamlessly merging legacy scalar IDs and many-to-many arrays. */
export function getNoteLinks(n: Pick<Note, 'projectId' | 'goalId' | 'taskId' | 'personId' | 'projectIds' | 'goalIds' | 'taskIds' | 'personIds' | 'teamUnitIds'>): NoteLinks {
  return {
    projectIds: uniq([n.projectId, ...(n.projectIds ?? [])]),
    goalIds: uniq([n.goalId, ...(n.goalIds ?? [])]),
    taskIds: uniq([n.taskId, ...(n.taskIds ?? [])]),
    personIds: uniq([n.personId, ...(n.personIds ?? [])]),
    teamUnitIds: uniq(n.teamUnitIds ?? []),
  };
}

/** A note belongs to a goal when it is linked to it, or mentions it as [[Goal: name]]. */
export function isGoalNote(note: Note, goal: Pick<Goal, 'id' | 'title'>): boolean {
  return getNoteLinks(note).goalIds.includes(goal.id) || note.content.toLowerCase().includes(`[[goal: ${goal.title.toLowerCase()}]]`);
}

/** Build a backwards-compatible Note patch keeping both arrays and legacy scalar IDs in sync. */
export function noteLinkPatch(links: NoteLinks): Partial<Note> {
  const projectIds = uniq(links.projectIds);
  const goalIds = uniq(links.goalIds);
  const taskIds = uniq(links.taskIds);
  const personIds = uniq(links.personIds);
  const teamUnitIds = uniq(links.teamUnitIds);
  const type: NoteType = taskIds.length
    ? 'task'
    : projectIds.length
      ? 'project'
      : goalIds.length
        ? 'goal'
        : personIds.length || teamUnitIds.length
          ? 'person'
          : 'personal';
  return {
    type,
    projectId: projectIds[0] ?? null,
    goalId: goalIds[0] ?? null,
    taskId: taskIds[0] ?? null,
    personId: personIds[0] ?? null,
    projectIds,
    goalIds,
    taskIds,
    personIds,
    teamUnitIds,
  };
}

const KIND_PREFIX: Record<NoteEntityKind, string> = {
  goal: 'Goal',
  project: 'Project',
  task: 'Task',
  note: 'Note',
  person: 'Person',
  team: 'Team',
};

const WIKI_RE = /\[\[([^\[\]\r\n]{1,140})\]\]/g;

export function buildNoteEntities(
  goals: Goal[],
  projects: Project[],
  tasks: Task[],
  notes: Note[],
  people: Person[] = [],
  teamUnits: TeamUnit[] = [],
): NoteEntity[] {
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const goalById = new Map(goals.map((g) => [g.id, g]));
  return [
    ...goals.map((g) => ({ kind: 'goal' as const, id: g.id, label: g.title, color: g.color, subtitle: g.category })),
    ...projects.map((p) => ({ kind: 'project' as const, id: p.id, label: p.name, color: p.color, subtitle: p.category })),
    ...tasks.map((t) => ({
      kind: 'task' as const,
      id: t.id,
      label: t.title,
      color: t.color || taskHome(t, projectById, goalById)?.color || '#5b5bd6',
      subtitle: taskHome(t, projectById, goalById)?.label,
    })),
    ...notes.map((n) => ({ kind: 'note' as const, id: n.id, label: n.title || 'Untitled note', color: '#d97706', subtitle: 'Note' })),
    ...people.map((p) => ({ kind: 'person' as const, id: p.id, label: p.name, color: '#0ea5e9', subtitle: p.job_title || 'Person' })),
    ...teamUnits.map((u) => ({ kind: 'team' as const, id: u.id, label: u.name, color: '#14b8a6', subtitle: 'Team' })),
  ];
}

export function formatWikiLink(entity: Pick<NoteEntity, 'kind' | 'label'>): string {
  const cleanLabel = entity.label.replace(/[\[\]\r\n]/g, '').trim();
  return `[[${KIND_PREFIX[entity.kind]}: ${cleanLabel}]]`;
}

export function resolveWikiTarget(raw: string, entities: NoteEntity[]): NoteEntity | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let kindFilter: NoteEntityKind | null = null;
  let query = trimmed;
  const m = /^(goal|project|task|note|person|team)\s*:\s*(.+)$/i.exec(trimmed);
  if (m) {
    kindFilter = m[1].toLowerCase() as NoteEntityKind;
    query = m[2].trim();
  }
  const q = query.toLowerCase();
  const pool = kindFilter ? entities.filter((e) => e.kind === kindFilter) : entities;
  return (
    pool.find((e) => e.label.toLowerCase() === q) ??
    pool.find((e) => e.label.toLowerCase().startsWith(q)) ??
    pool.find((e) => e.label.toLowerCase().includes(q)) ??
    null
  );
}

/** Extract every `[[...]]` link in a Markdown note along with its 1-based line number and line text. */
export function parseNoteLinks(content: string, entities: NoteEntity[]): ParsedNoteLink[] {
  if (!content.includes('[[')) return [];
  const lines = content.split(/\r?\n/);
  const out: ParsedNoteLink[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('[[')) continue;
    WIKI_RE.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = WIKI_RE.exec(line)) !== null) {
      const raw = m[1];
      out.push({
        raw,
        lineNumber: i + 1,
        lineText: line.trim(),
        target: resolveWikiTarget(raw, entities),
      });
    }
  }
  return out;
}

function escHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const SKIP_TAGS = new Set(['CODE', 'PRE', 'A', 'SCRIPT', 'STYLE']);

/**
 * Safely replace `[[...]]` tokens in sanitized HTML with clickable `.orbit-wikilink` pills,
 * skipping HTML attributes and `<code>`/`<pre>`/`<a>` blocks.
 */
export function renderWikiLinksInHtml(html: string, entities: NoteEntity[]): string {
  if (!html.includes('[[')) return html;
  const replaceSegment = (segment: string): string => {
    if (!segment.includes('[[')) return segment;
    return segment.replace(/\[\[([^\[\]\r\n]{1,140})\]\]/g, (_m, inner: string) => {
      const target = resolveWikiTarget(inner, entities);
      if (!target) {
        return `<span class="orbit-wikilink orbit-wikilink-missing" title="Not linked yet">${escHtml(inner.trim())}</span>`;
      }
      const href =
        target.kind === 'goal'
          ? `#/goals/${encodeURIComponent(target.id)}`
          : target.kind === 'project'
            ? `#/projects/${encodeURIComponent(target.id)}`
            : target.kind === 'note'
              ? `#/notes/${encodeURIComponent(target.id)}`
              : target.kind === 'person'
                ? `#/team/${encodeURIComponent(target.id)}`
                : target.kind === 'team'
                  ? `#/team`
                  : `#/tasks`;
      return `<a href="${href}" class="orbit-wikilink" data-orbit-kind="${target.kind}" data-orbit-id="${escHtml(target.id)}"><span class="orbit-wikilink-dot" data-kind="${target.kind}"></span>${escHtml(target.label)}</a>`;
    });
  };

  let out = '';
  let i = 0;
  let skipDepth = 0;
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out += skipDepth > 0 ? html.slice(i) : replaceSegment(html.slice(i));
      break;
    }
    if (lt > i) {
      out += skipDepth > 0 ? html.slice(i, lt) : replaceSegment(html.slice(i, lt));
    }
    let j = lt + 1;
    let quote: string | null = null;
    while (j < html.length) {
      const ch = html[j];
      if (quote) {
        if (ch === quote) quote = null;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '>') {
        j += 1;
        break;
      }
      j += 1;
    }
    const tag = html.slice(lt, j);
    const mTag = /^<\s*(\/)?\s*([a-zA-Z0-9]+)/.exec(tag);
    if (mTag) {
      const name = mTag[2].toUpperCase();
      if (SKIP_TAGS.has(name)) {
        if (mTag[1]) skipDepth = Math.max(0, skipDepth - 1);
        else if (!tag.endsWith('/>')) skipDepth += 1;
      }
    }
    out += tag;
    i = j;
  }
  return out;
}

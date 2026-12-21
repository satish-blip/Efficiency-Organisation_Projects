/**
 * Inline wiki-links for Notes (`[[Goal]]`, `[[Project: Name]]`, `[[Task]]`, `[[Note]]`).
 * Stored as plain, portable Markdown so every backup and export preserves all mind-map connections.
 */
import type { Goal, Note, Project, Task } from '@/types/models';

export type NoteEntityKind = 'goal' | 'project' | 'task' | 'note';

export interface NoteEntity {
  kind: NoteEntityKind;
  id: string;
  label: string;
  color: string;
  subtitle?: string;
}

export interface ParsedNoteLink {
  raw: string;
  query: string;
  target: NoteEntity | null;
  lineText: string;
  lineNumber: number;
}

const KIND_PREFIX: Record<NoteEntityKind, string> = {
  goal: 'Goal',
  project: 'Project',
  task: 'Task',
  note: 'Note',
};

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');

export function buildNoteEntities(goals: Goal[], projects: Project[], tasks: Task[], notes: Note[]): NoteEntity[] {
  const projColor = new Map(projects.map((p) => [p.id, p.color]));
  const goalColor = new Map(goals.map((g) => [g.id, g.color]));
  return [
    ...goals.map((g): NoteEntity => ({ kind: 'goal', id: g.id, label: g.title, color: g.color, subtitle: g.category })),
    ...projects.map((p): NoteEntity => ({ kind: 'project', id: p.id, label: p.name, color: p.color, subtitle: p.category })),
    ...tasks.map((t): NoteEntity => ({
      kind: 'task',
      id: t.id,
      label: t.title,
      color: t.color ?? (t.projectId ? projColor.get(t.projectId) : undefined) ?? (t.goalId ? goalColor.get(t.goalId) : undefined) ?? '#5b5bd6',
      subtitle: t.status === 'done' ? 'Done' : t.priority,
    })),
    ...notes.map((n): NoteEntity => ({ kind: 'note', id: n.id, label: n.title || 'Untitled', color: '#8b8d98', subtitle: 'Note' })),
  ];
}

export function formatWikiLink(entity: NoteEntity, allEntities: NoteEntity[]): string {
  const sameName = allEntities.filter((e) => norm(e.label) === norm(entity.label));
  if (sameName.length > 1) {
    return `[[${KIND_PREFIX[entity.kind]}: ${entity.label}]]`;
  }
  return `[[${entity.label}]]`;
}

export function resolveWikiTarget(rawInner: string, entities: NoteEntity[]): NoteEntity | null {
  const trimmed = rawInner.trim();
  if (!trimmed) return null;
  const prefixMatch = /^(goal|project|task|note)\s*:\s*(.+)$/i.exec(trimmed);
  const wantKind = prefixMatch ? (prefixMatch[1].toLowerCase() as NoteEntityKind) : null;
  const query = norm(prefixMatch ? prefixMatch[2] : trimmed);
  if (!query) return null;
  const pool = wantKind ? entities.filter((e) => e.kind === wantKind) : entities;
  return (
    pool.find((e) => norm(e.label) === query) ??
    pool.find((e) => norm(e.label).startsWith(query)) ??
    pool.find((e) => norm(e.label).includes(query)) ??
    null
  );
}

/** Parse all `[[...]]` links line-by-line (skipping fenced code blocks and base64 image lines). */
export function parseNoteLinks(content: string, entities: NoteEntity[]): ParsedNoteLink[] {
  if (!content.includes('[[')) return [];
  const out: ParsedNoteLink[] = [];
  const lines = content.split(/\r?\n/);
  let inFence = false;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```/.test(line)) {
      inFence = !inFence;
      continue;
    }
    if (inFence || (line.length > 2000 && line.includes('data:image/'))) continue;
    if (!line.includes('[[')) continue;
    const re = /\[\[([^\[\]\r\n]{1,140})\]\]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(line)) !== null) {
      const inner = m[1].trim();
      if (!inner) continue;
      out.push({
        raw: m[0],
        query: inner,
        target: resolveWikiTarget(inner, entities),
        lineText: line.replace(/^\s*[-*+]\s*(\[[ xX]\]\s*)?/, '').trim(),
        lineNumber: i + 1,
      });
    }
  }
  return out;
}

const escHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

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

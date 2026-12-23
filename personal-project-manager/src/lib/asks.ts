/**
 * "Needs input from" in notes. Any line of a note that names a person with @ is a question for them:
 *
 *   - [ ] @Asha Rao confirm the March claims numbers for report 1
 *
 * The line shows up on that person's page and in their person note, so the next time you talk to
 * them it is in front of you. Ticking the checklist box (here or there) marks it answered. Works in
 * every kind of note: project, task, goal, person and personal ones. Pure functions, no storage of
 * their own: the note text is the single source, so editing the note updates every place at once.
 */
import type { ID, Note } from '@/types/models';
import { plainLine } from './plainText';

export interface Ask {
  noteId: ID;
  /** Line number in the note (0-based). */
  line: number;
  personId: ID;
  /** The line without its list marker and checkbox, ready to show. */
  text: string;
  done: boolean;
}

interface Who {
  id: ID;
  name: string;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * The names a person can be @-mentioned by: their full name, and their first name when nobody else
 * shares it. Longest first, so "@Asha Rao" wins over "@Asha".
 */
export function mentionNames(people: Who[]): { name: string; id: ID }[] {
  const first = new Map<string, ID[]>();
  for (const p of people) {
    const f = p.name.trim().split(/\s+/)[0]?.toLowerCase();
    if (f) first.set(f, [...(first.get(f) ?? []), p.id]);
  }
  const out: { name: string; id: ID }[] = [];
  for (const p of people) {
    const full = p.name.trim();
    if (!full) continue;
    out.push({ name: full, id: p.id });
    const f = full.split(/\s+/)[0];
    if (f !== full && first.get(f.toLowerCase())?.length === 1) out.push({ name: f, id: p.id });
  }
  return out.sort((a, b) => b.name.length - a.name.length);
}

/** One regex that finds @mentions of known people; group 1 is the name as written. */
export function mentionRegex(people: Who[]): RegExp | null {
  const names = mentionNames(people);
  if (!names.length) return null;
  return new RegExp(`(?:^|[^\\w@])@(${names.map((n) => esc(n.name)).join('|')})(?![\\w])`, 'gi');
}

const CHECK = /^(\s*(?:[-*+]|\d+\.)\s+)\[( |x|X)\]\s*/;
const BULLET = /^\s*(?:[-*+]|\d+\.)\s+/;

/** Every @mention in the notes, one Ask per person per line. Lines inside code blocks are skipped. */
export function findAsks(notes: Note[], people: Who[]): Ask[] {
  const re = mentionRegex(people);
  if (!re) return [];
  const idByName = new Map(mentionNames(people).map((n) => [n.name.toLowerCase(), n.id]));
  const out: Ask[] = [];
  for (const n of notes) {
    if (!n.content.includes('@')) continue;
    let code = false;
    n.content.split('\n').forEach((raw, line) => {
      if (/^\s*```/.test(raw)) code = !code;
      if (code || !raw.includes('@')) return;
      const m = CHECK.exec(raw);
      const done = !!m && m[2] !== ' ';
      const text = plainLine(raw.replace(m ? CHECK : BULLET, ''));
      const seen = new Set<ID>();
      for (const hit of raw.matchAll(re)) {
        const id = idByName.get(hit[1].toLowerCase());
        if (!id || seen.has(id)) continue;
        seen.add(id);
        out.push({ noteId: n.id, line, personId: id, text, done });
      }
    });
  }
  return out;
}

/** The note text with that line ticked (or unticked). A plain line becomes a checklist item first. */
export function setAskDone(content: string, line: number, done: boolean): string {
  const lines = content.split('\n');
  const raw = lines[line];
  if (raw == null) return content;
  const mark = done ? 'x' : ' ';
  if (CHECK.test(raw)) lines[line] = raw.replace(/^(\s*(?:[-*+]|\d+\.)\s+)\[( |x|X)\]/, `$1[${mark}]`);
  else {
    const indent = /^\s*/.exec(raw)![0];
    lines[line] = `${indent}- [${mark}] ${raw.replace(BULLET, '').trim()}`;
  }
  return lines.join('\n');
}

/** The checklist line that asks someone for input: "- [ ] @Asha Rao what is…". */
export function askLine(name: string, question: string): string {
  return `- [ ] @${name} ${question.trim()}`.trimEnd();
}

/** Append a line at the end of a note, on its own line. */
export function appendLine(content: string, line: string): string {
  const body = content.replace(/\s+$/, '');
  return body ? `${body}\n${line}\n` : `${line}\n`;
}

const SKIP_MENTION_TAGS = new Set(['CODE', 'PRE', 'A', 'SCRIPT', 'STYLE']);

/**
 * Wraps @mentions in rendered note HTML so they stand out.
 * Walks DOM text nodes when available (never mutating HTML tags or attributes), with a
 * quote-aware HTML tokenizer fallback for non-DOM environments.
 */
export function highlightMentions(html: string, people: Who[]): string {
  const re = mentionRegex(people);
  if (!re || !html.includes('@')) return html;

  if (typeof document !== 'undefined') {
    const tpl = document.createElement('template');
    tpl.innerHTML = html;
    const walker = document.createTreeWalker(tpl.content, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    let cur = walker.nextNode();
    while (cur) {
      let skip = false;
      let parent = cur.parentElement;
      while (parent) {
        if (SKIP_MENTION_TAGS.has(parent.tagName)) {
          skip = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (!skip && cur.nodeValue?.includes('@')) nodes.push(cur as Text);
      cur = walker.nextNode();
    }
    for (const node of nodes) {
      const text = node.nodeValue ?? '';
      re.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let last = 0;
      let match: RegExpExecArray | null;
      while ((match = re.exec(text)) !== null) {
        const full = match[0];
        const name = match[1];
        const atOffset = full.lastIndexOf(`@${name}`);
        const mentionStart = match.index + atOffset;
        if (mentionStart > last) frag.appendChild(document.createTextNode(text.slice(last, mentionStart)));
        const span = document.createElement('span');
        span.className = 'orbit-mention';
        span.textContent = `@${name}`;
        frag.appendChild(span);
        last = mentionStart + 1 + name.length;
      }
      if (last === 0) continue;
      if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
      node.parentNode?.replaceChild(frag, node);
    }
    return tpl.innerHTML;
  }

  // Pure-JS quote-aware tokenizer fallback (for Node tests without DOM).
  let out = '';
  let i = 0;
  let skipDepth = 0;
  const replaceText = (segment: string): string => {
    if (!segment.includes('@') || skipDepth > 0) return segment;
    re.lastIndex = 0;
    return segment.replace(re, (m: string, name: string) => {
      const idx = m.lastIndexOf(`@${name}`);
      return `${m.slice(0, idx)}<span class="orbit-mention">@${name}</span>${m.slice(idx + 1 + name.length)}`;
    });
  };
  while (i < html.length) {
    const lt = html.indexOf('<', i);
    if (lt === -1) {
      out += replaceText(html.slice(i));
      break;
    }
    if (lt > i) out += replaceText(html.slice(i, lt));
    // Scan tag respecting single/double-quoted attribute values so `>` inside attributes is ignored.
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
      if (SKIP_MENTION_TAGS.has(name)) {
        if (mTag[1]) skipDepth = Math.max(0, skipDepth - 1);
        else if (!tag.endsWith('/>')) skipDepth += 1;
      }
    }
    out += tag;
    i = j;
  }
  return out;
}

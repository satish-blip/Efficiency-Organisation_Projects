/**
 * Markdown rendering for notes: GitHub-flavoured Markdown (tables, task lists, fenced code)
 * sanitised with DOMPurify. Task-list checkboxes get a `data-task-index` so the preview can
 * toggle the matching `- [ ]` line in the source.
 */
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ gfm: true, breaks: false });

/** Links may go to web pages, mail, or a place in the page; never data:, javascript: or other schemes. */
const SAFE_HREF = /^(?:https?:|mailto:|#|\/|\.{0,2}\/)/i;
/** Only pictures stored inside the note (inline data: or out-of-line orbit-blob://) load. Remote images would tell their server who read the note and when. */
const SAFE_IMG = /^(?:data:image\/(?:png|jpe?g|gif|webp|avif);base64,|orbit-blob:\/\/[a-z0-9-]+$)/i;
const SAFE_TEXT_COLOR = /^(?:red|orange|amber|green|teal|blue|violet|pink|gray)$/;
const SAFE_HIGHLIGHT = /^(?:yellow|green|blue|pink|purple|orange|red)$/;
const ALLOWED_URI = /^(?:(?:https?|mailto|orbit-blob):|data:image\/(?:png|jpe?g|gif|webp|avif);base64,|#|\/|\.{0,2}\/)/i;

DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.tagName === 'A') {
    const href = node.getAttribute('href');
    if (href !== null && !SAFE_HREF.test(href.trim())) node.removeAttribute('href');
  }
  if (node.tagName === 'IMG') {
    const src = node.getAttribute('src') ?? '';
    if (SAFE_IMG.test(src.trim())) return;
    // Replace with a plain link the reader can choose to open; nothing is fetched on render.
    const link = node.ownerDocument.createElement('a');
    const label = node.getAttribute('alt') || 'image';
    link.textContent = `🖼 ${label} (not loaded)`;
    if (/^https?:/i.test(src.trim())) link.setAttribute('href', src.trim());
    link.setAttribute('title', 'Images from other sites are not loaded automatically, for privacy');
    node.parentNode?.replaceChild(link, node);
  }
  const color = node.getAttribute?.('data-color');
  if (color !== null && !SAFE_TEXT_COLOR.test(color)) node.removeAttribute('data-color');
  const hl = node.getAttribute?.('data-hl');
  if (hl !== null && !SAFE_HIGHLIGHT.test(hl)) node.removeAttribute('data-hl');
  // srcset, background images and the like could still fetch from elsewhere.
  for (const attr of ['srcset', 'background', 'poster', 'ping']) node.removeAttribute?.(attr);
});

export function renderMarkdown(source: string): string {
  const raw = marked.parse(source, { async: false }) as string;
  let index = 0;
  const withTasks = raw.replace(/<input (checked="" )?disabled="" type="checkbox">/g, (_m, checked: string | undefined) => {
    const html = `<input type="checkbox" data-task-index="${index}"${checked ? ' checked' : ''}>`;
    index += 1;
    return html;
  });
  const clean = DOMPurify.sanitize(withTasks, {
    ALLOWED_URI_REGEXP: ALLOWED_URI,
    ADD_TAGS: ['mark'],
    ADD_ATTR: ['target', 'data-task-index', 'data-color', 'data-hl'],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['style', 'form', 'video', 'audio', 'source', 'picture', 'object', 'embed', 'link', 'meta'],
    FORBID_ATTR: ['style'],
  });
  return clean.replace(/<a href="(https?:|mailto:)/gi, '<a target="_blank" rel="noreferrer noopener" href="$1');
}

/** Toggle the n-th task-list item (`- [ ]` / `- [x]`) in a Markdown source string. */
export function toggleTaskItem(source: string, n: number): string {
  let i = -1;
  return source.replace(/^(\s*(?:[-*+]|\d+\.)\s+)\[( |x|X)\]/gm, (m, prefix: string, mark: string) => {
    i += 1;
    if (i !== n) return m;
    return `${prefix}[${mark === ' ' ? 'x' : ' '}]`;
  });
}

/** Count open and done checklist items (skips huge inline base64 lines). */
export function checklistStats(source: string): { done: number; total: number } {
  if (!source.includes('[')) return { done: 0, total: 0 };
  let total = 0;
  let done = 0;
  const lines = source.split('\n');
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.length > 2000 && line.includes('data:image/')) continue;
    const m = /^\s*(?:[-*+]|\d+\.)\s+\[( |x|X)\]/.exec(line);
    if (m) {
      total += 1;
      if (m[1] !== ' ') done += 1;
    }
  }
  return { total, done };
}

/** Plain-text excerpt for search results and cards (fast even when notes contain large inline base64 images). */
export function excerpt(source: string, length = 140): string {
  // Strip inline base64 images cheaply before regex work, and cap scanned prefix.
  const stripped = source.includes('data:image/')
    ? source.replace(/!\[[^\]]*\]\(data:image\/[^)]+\)/g, ' ')
    : source;
  return stripped
    .slice(0, Math.max(length * 6, 800))
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|-]+/g, ' ')
    .replace(/\[( |x)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, length);
}

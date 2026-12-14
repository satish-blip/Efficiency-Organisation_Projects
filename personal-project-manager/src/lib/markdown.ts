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
/** Only pictures stored inside the note load. Remote images would tell their server who read the note and when. */
const SAFE_IMG = /^data:image\/(?:png|jpe?g|gif|webp|avif);base64,/i;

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
    ADD_ATTR: ['target', 'data-task-index'],
    ALLOW_DATA_ATTR: true,
    FORBID_TAGS: ['style', 'form', 'video', 'audio', 'source', 'picture', 'object', 'embed', 'link', 'meta'],
    FORBID_ATTR: ['style'],
  });
  return clean.replace(/<a href=/g, '<a target="_blank" rel="noreferrer noopener" href=');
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

/** Count open and done checklist items. */
export function checklistStats(source: string): { done: number; total: number } {
  const all = source.match(/^\s*(?:[-*+]|\d+\.)\s+\[( |x|X)\]/gm) ?? [];
  return { total: all.length, done: all.filter((x) => /\[(x|X)\]/.test(x)).length };
}

/** Plain-text excerpt for search results and cards. */
export function excerpt(source: string, length = 140): string {
  return source
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[#>*_`|-]+/g, ' ')
    .replace(/\[( |x)\]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, length);
}

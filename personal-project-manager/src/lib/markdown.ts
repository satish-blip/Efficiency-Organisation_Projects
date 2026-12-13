/**
 * Markdown rendering for notes: GitHub-flavoured Markdown (tables, task lists, fenced code)
 * sanitised with DOMPurify. Task-list checkboxes get a `data-task-index` so the preview can
 * toggle the matching `- [ ]` line in the source.
 */
import { marked } from 'marked';
import DOMPurify from 'dompurify';

marked.setOptions({ gfm: true, breaks: false });

export function renderMarkdown(source: string): string {
  const raw = marked.parse(source, { async: false }) as string;
  let index = 0;
  const withTasks = raw.replace(/<input (checked="" )?disabled="" type="checkbox">/g, (_m, checked: string | undefined) => {
    const html = `<input type="checkbox" data-task-index="${index}"${checked ? ' checked' : ''}>`;
    index += 1;
    return html;
  });
  const clean = DOMPurify.sanitize(withTasks, { ADD_ATTR: ['target', 'data-task-index'], ALLOW_DATA_ATTR: true });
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

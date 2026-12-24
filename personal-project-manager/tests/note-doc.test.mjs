#!/usr/bin/env node
/**
 * Notes: stored text <-> the page people edit. Nothing may be lost in either direction.
 *   node --test tests/note-doc.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith('@/') ? join(ROOT, 'src', specifier.slice(2)) : /^\.\//.test(specifier) && context.parentURL?.endsWith('.ts') ? join(dirname(fileURLToPath(context.parentURL)), specifier) : null;
    if (base && existsSync(`${base}.ts`)) return { url: pathToFileURL(`${base}.ts`).href, format: 'module-typescript', shortCircuit: true };
    return next(specifier, context);
  },
});
const load = (n) => import(pathToFileURL(join(ROOT, 'src/lib', `${n}.ts`)).href);
const { parseNote, serializeNote, looksLikeMarkdown } = await load('noteDoc');
const { plainLine } = await load('plainText');
const { noteDocx, noteFileName, noteText, picturesIn } = await load('noteExport');

/** The document without what a reader cannot see: how lines were stored, spaces at line ends. */
function look(n) {
  if (Array.isArray(n)) return n.map(look);
  const { type, text, marks, content, attrs = {} } = n;
  if (type === 'text' || type === 'hardBreak') return null;
  const a = Object.fromEntries(Object.entries(attrs).filter(([k, v]) => v != null && !['loose', 'raw'].includes(k)));
  if (['paragraph', 'heading', 'codeBlock'].includes(type)) {
    const chars = [];
    for (const c of content ?? []) {
      const key = (c.marks ?? []).filter((m) => m.type !== 'link' || m.attrs.href !== c.text).map((m) => m.type + (m.attrs?.color ?? m.attrs?.hl ?? m.attrs?.href ?? '')).sort().join('+');
      if (c.type === 'hardBreak') chars.push('\n');
      else if (c.type === 'text') for (const ch of c.text) chars.push(ch === ' ' ? ' ' : ch + (key && `{${key}}`));
      else chars.push(JSON.stringify([c.type, c.attrs]));
    }
    return { type, a, t: type === 'codeBlock' ? chars.join('') : chars.join('').replace(/ *\n */g, '\n').trim() };
  }
  return { type, a, c: look(content ?? []) };
}
const rewrite = (md) => serializeNote(parseNote(md).doc);
const doc = (...content) => ({ type: 'doc', content });
const p = (...content) => ({ type: 'paragraph', ...(content.length ? { content } : {}) });
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks: marks.map((m) => (typeof m === 'string' ? { type: m } : m)) } : {}) });
const li = (...content) => ({ type: 'listItem', content });
const ul = (...content) => ({ type: 'bulletList', attrs: { loose: false }, content });
const todo = (checked, ...content) => ({ type: 'taskItem', attrs: { checked }, content });
const todos = (...content) => ({ type: 'taskList', attrs: { start: null, loose: false }, content });
const survives = (d, what) => assert.deepEqual(look(parseNote(serializeNote(d)).doc), look(d), `${what}\n---\n${serializeNote(d)}\n---`);

const EXISTING = {
  template: '## Wins & highlights\n- \n\n## Blockers & support needed\n- \n\n## Action items\n- [ ] \n',
  daily: '## Top 3 priorities\n- [ ] \n- [ ] \n- [ ] \n\n## Notes & reflections\n- \n',
  formatting: '# Plan\n\nSome **bold**, *italic*, ~~gone~~, `code`, <u>under</u> and ***both***.\nSecond line  \nthird line\\\nfourth.',
  colors: 'A <span data-color="red">red **bold** word</span> and <mark data-hl="green">green</mark>.',
  links: 'See [[Goal: Read Books]], [the site](https://example.com "Title") and https://example.com/a?b=1&c=2, mail a@b.com.',
  asks: '- [ ] @Asha Rao confirm the March claims\n- [x] @Ben done\n- plain\n  - nested\n    1. deep\n    2. deeper',
  table: '| Name | Amount |\n|:---|---:|\n| A \\| B | **12** |\n| `x` | <br>two |',
  code: 'Before\n\n```js\nconst a = 1;\n\n- [ ] not a task\n```\n\n    indented code\n\nAfter',
  images: 'Shot:\n\n![screen.png](orbit-blob://abc-123)\n\n![far](https://example.com/x.png)',
  quote: '> A quote\n> over two lines\n>\n> - with a list\n\n---\n\nEnd',
  html: '<details>\n<summary>More</summary>\nHidden\n</details>\n\nPress <kbd>Ctrl</kbd> now[^1] <!-- note -->\n\n[ref]: https://example.com "R"\n\nUse [ref] here',
  odd: 'Title\n=====\n\n* star\n+ plus\n\n\n\nFar below &amp; &lt;b&gt; &hellip; 5 < 6\r\nwindows line',
};

test('opening a note and changing nothing gives back exactly the stored text', () => {
  for (const [name, md] of Object.entries(EXISTING)) {
    if (name === 'odd') continue;
    const parsed = parseNote(md);
    const out = serializeNote(parsed.doc, (i) => parsed.sources[i]);
    assert.equal(out.trimEnd(), md.trimEnd(), name);
  }
});

test('changing one paragraph leaves every other block as it was stored', () => {
  const md = '# Plan\nIntro *with* old_style  \nlines\n\n* star\n* list\n\n\nEdit me\n\n| a | b |\n|--|--|\n| 1 | 2 |\n';
  const parsed = parseNote(md);
  const at = parsed.doc.content.findIndex((n) => n.content?.[0]?.text === 'Edit me');
  parsed.doc.content[at] = p(t('Edited'));
  assert.equal(serializeNote(parsed.doc, (i) => (i === at ? null : parsed.sources[i])), md.replace('Edit me', 'Edited').trimEnd());
});

test('a note rewritten from scratch still reads the same', () => {
  for (const [name, md] of Object.entries(EXISTING)) {
    const once = rewrite(md);
    assert.deepEqual(look(parseNote(once).doc), look(parseNote(md).doc), `${name}\n---\n${once}\n---`);
    assert.equal(rewrite(once), once, `${name}: stable`);
  }
});

test('content the editor has no button for is kept, not dropped', () => {
  const out = rewrite(EXISTING.html);
  for (const part of ['<summary>More</summary>', '<kbd>Ctrl</kbd>', '<!-- note -->', '[ref]: https://example.com "R"']) assert.ok(out.includes(part), part);
  assert.ok(rewrite(EXISTING.images).includes('https://example.com/x.png'));
});

test('checklists and asks keep the "- [ ] " lines the rest of Sundial reads', async () => {
  const d = doc(todos(todo(false, p(t('@Asha Rao confirm the figures'))), todo(true, p(t('sent'))), todo(false, p())));
  assert.equal(serializeNote(d), '- [ ] @Asha Rao confirm the figures\n- [x] sent\n- [ ] ');
  const { findAsks } = await load('asks');
  const asks = findAsks([{ id: 'n', content: serializeNote(d) }], [{ id: 'a', name: 'Asha Rao' }]);
  assert.equal(asks.length, 1);
  assert.equal(asks[0].done, false);
});

test('ordinary typing is stored without stray backslashes', () => {
  for (const s of ['Meet at 5pm - bring notes', 'cost_centre is A&B (50%)', 'R&D, 5 < 6, a * b', 'See #3 and [draft]', "It's 10:30!", 'a@b.com and https://x.com/y_z_w', '[[Goal: Read Books]]'])
    assert.equal(serializeNote(doc(p(t(s)))), s);
});

test('typed characters are never mistaken for formatting', () => {
  for (const s of ['# not a heading', '- not a list', '+ plus', '1. not numbered', '2) nor this', '> not a quote', '*not italic*', '**nor bold**', '_x_', '`tick`', '~~no~~', '<b>tag</b>', '&amp; literal', '&nbsp;', '---', '===', '***', '```', '| a | b |', '[x](y)', '![x](y)', '\\', 'a\\*b', '[ ] box', '<!-- c -->', '[a]: http://b', '\u00a0start', 'a   b'])
    for (const d of [doc(p(t(s))), doc(ul(li(p(t(s))))), doc(todos(todo(false, p(t(s))))), doc({ type: 'heading', attrs: { level: 2 }, content: [t(s)] }), doc(p(t('one'), { type: 'hardBreak' }, t(s)))]) survives(d, s);
});

test('Word habits: blank lines, spaces inside bold, bold in mid-word, back-to-back lists', () => {
  survives(doc(p(t('a')), p(), p(), p(t('b')), p()), 'blank lines');
  assert.equal(serializeNote(doc(p(t('a')), p(), p(t('b')))), 'a\n\n\nb');
  survives(doc(p(t('x '), t(' bold ', 'bold'), t(' y'))), 'spaces in bold');
  survives(doc(p(t('un'), t('believ', 'bold'), t('able'))), 'mid-word');
  survives(doc(p(t('"q"', 'bold'), t('z'), t('i', 'bold', 'italic'), t('j', 'italic'), t('k', 'strike', 'italic'))), 'mixed');
  survives(doc(ul(li(p(t('a')))), p(), ul(li(p(t('b'))))), 'two lists with a blank line between');
  survives(doc(ul(li(p(t('a')))), ul(li(p(t('b'))))), 'two lists touching');
  survives(doc(ul(li(p(t('a')))), todos(todo(false, p(t('b')))), ul(li(p(t('c'))))), 'bullets around a checklist');
  survives(doc(ul(li(p(t('a')), ul(li(p()))))), 'new empty nested bullet');
  survives(doc(todos(todo(false, p(), ul(li(p(t('x'))))))), 'nested under an empty box');
  survives(doc(p(t('a'), { type: 'hardBreak' }, { type: 'hardBreak' }, t('b'))), 'two line breaks');
});

test('random documents survive being saved and opened again', () => {
  let seed = 7;
  const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const pick = (a) => a[rnd(a.length)];
  const words = ['plan', 'a*b', '_x_', '1.', '-', '#', '[ ]', 'R&D', '<', '`', 'done.', '"q"', '\\', '|', '(x)', '~', '!', '[y]', ':', '@Asha', '5>4', '=', '+'];
  const marks = ['bold', 'italic', 'strike', 'underline', { type: 'textColor', attrs: { color: 'red' } }, { type: 'noteHighlight', attrs: { hl: 'blue' } }, { type: 'link', attrs: { href: 'https://e.com/a_(b)', title: null } }, 'code'];
  const text = () => {
    const out = [];
    for (let i = 0; i <= rnd(4); i++) {
      const r = rnd(12);
      if (r === 0 && out.length) out.push({ type: 'hardBreak' });
      else if (r === 1) out.push({ type: 'wikiLink', attrs: { target: 'Goal: Read Books' } });
      else out.push(t(Array.from({ length: 1 + rnd(3) }, () => pick(words)).join(pick([' ', ' ', ''])) + pick(['', ' ']), ...marks.filter(() => rnd(6) === 0)));
    }
    return out;
  };
  const line = () => p(...(rnd(9) ? text() : []));
  const block = (depth) => {
    const r = rnd(depth > 2 ? 3 : 11);
    if (r < 3) return line();
    if (r === 3) return { type: 'heading', attrs: { level: 1 + rnd(4) }, content: text() };
    if (r < 6) return ul(...Array.from({ length: 1 + rnd(3) }, () => li(line(), ...(rnd(3) ? [] : [block(depth + 1)]))));
    if (r === 6) return { type: 'orderedList', attrs: { start: 1 + rnd(12), loose: false }, content: Array.from({ length: 1 + rnd(3) }, () => li(line(), ...(rnd(3) ? [] : [block(depth + 1)]))) };
    if (r === 7) return todos(...Array.from({ length: 1 + rnd(3) }, () => todo(!rnd(2), line(), ...(rnd(3) ? [] : [block(depth + 1)]))));
    if (r === 8) return { type: 'blockquote', content: [p(t('q')), block(depth + 1), p(t('end'))] };
    if (r === 9) return { type: 'codeBlock', attrs: { language: null }, content: [t(`${pick(words)}\n\n  ${pick(['```', 'x'])}`)] };
    return { type: 'horizontalRule' };
  };
  // Blank lines at the start or end of a list line, and line breaks with nothing after them, do not show.
  const tidy = (n) => {
    if (!n.content) return n;
    let content = n.content.map(tidy);
    if (/Item$/.test(n.type)) while (content.length > 1 && content.at(-1).type === 'paragraph' && !look(content.at(-1)).t) content = content.slice(0, -1);
    if (n.type === 'listItem') while (content.length > 1 && content[1].type === 'paragraph' && !look(content[0]).t) content = content.slice(1);
    return { ...n, content };
  };
  let bad = 0;
  let first = '';
  let shortest = Infinity;
  for (let i = 0; i < 4000; i++) {
    const d = tidy(doc(p(t('start')), ...Array.from({ length: 1 + rnd(3) }, () => block(0)), p(t('stop'))));
    const md = serializeNote(d);
    const a = JSON.stringify(look(parseNote(md).doc));
    const b = JSON.stringify(look(d));
    if (a !== b) {
      bad++;
      if (md.length < shortest) shortest = md.length, first = `${md}\n--- wanted\n${b}\n--- got\n${a}`;
    }
  }
  assert.equal(bad, 0, `${bad} of 4000 changed, shortest:\n${first}`);
});

test('tables: merged cells pasted from Word keep every column in place', () => {
  const cell = (text, attrs = {}) => ({ type: 'tableCell', attrs, content: [p(t(text))] });
  const row = (...content) => ({ type: 'tableRow', content });
  assert.equal(
    serializeNote(doc({ type: 'table', content: [row(cell('a', { rowspan: 2 }), cell('b', { colspan: 2 })), row(cell('c'), cell('d | e'))] })),
    '| a | b |  |\n| --- | --- | --- |\n|  | c | d \\| e |',
  );
});

test('pasted Markdown is recognised, ordinary text is not', () => {
  assert.ok(looksLikeMarkdown('# Title\n\ntext'));
  assert.ok(looksLikeMarkdown('- a\n- b'));
  assert.ok(!looksLikeMarkdown('Just a sentence - with a dash.\nAnd 5 * 3.'));
});

test('quoted lines show without formatting characters', () => {
  assert.equal(plainLine('- [ ] Read **two** chapters of [[Goal: Read Books]] \\#1'), 'Read two chapters of Read Books #1');
  assert.equal(plainLine('## <span data-color="red">Red</span> cost_centre'), 'Red cost_centre');
});

test('a 2,000-line note opens and saves quickly', () => {
  const md = Array.from({ length: 2000 }, (_, i) => (i % 3 ? `- [ ] item ${i} **b** [[Task: x]]` : `Paragraph ${i} with _some_ text\n`)).join('\n');
  const start = performance.now();
  const parsed = parseNote(md);
  serializeNote(parsed.doc);
  assert.ok(performance.now() - start < 1500, `${Math.round(performance.now() - start)}ms`);
});

/* -------------------------------------------------------------------------------- Export */

const EXPORT = [
  '# Plan', 'First line', 'Second **bold** line with [a site](https://example.com/x) & <u>more</u>',
  '3. three\n4. four\n   - deep', '- [x] done\n- [ ] open', '> quoted', '| A | B |\n| --- | --- |\n| 1 | two |',
  '```\ncode  here\n  indented\n```', '---', 'See [[goal: Read more]] ![chart](orbit-blob://pic-1) ![gone](orbit-blob://pic-2)',
].join('\n\n');
const PNG = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0));

test('export as text: readable, with no formatting codes', () => {
  const out = noteText('Plan', EXPORT);
  assert.equal(out.match(/Plan/g).length, 1, 'a heading that repeats the title is written once');
  assert.match(out, /^Plan\n====\n\nFirst line\nSecond bold line with a site \(https:\/\/example\.com\/x\) & more\n/);
  for (const part of ['3. three\n4. four\n   - deep', '[x] done\n[ ] open', '  quoted', 'A\tB\n1\ttwo', 'code  here\n  indented', 'See Read more [picture: chart]']) assert.ok(out.includes(part), `${part}\n---\n${out}`);
  assert.doesNotMatch(out, /\*\*|<u>|\[\[|orbit-blob/);
  assert.equal(noteText('', ''), '\n');
});

test('export as Word: pictures inside, everything escaped', () => {
  assert.deepEqual(picturesIn(EXPORT), ['orbit-blob://pic-1', 'orbit-blob://pic-2']);
  const file = noteDocx('A <b> & "c"', EXPORT, new Map([['orbit-blob://pic-1', { bytes: PNG, ext: 'png', width: 2000, height: 1000 }]]));
  const text = new TextDecoder('latin1').decode(file);
  const doc = new TextDecoder().decode(file).match(/<w:document[\s\S]*<\/w:document>/)[0];
  assert.equal(text.slice(0, 2), 'PK');
  assert.ok(text.includes('word/media/image1.png') && text.includes(new TextDecoder('latin1').decode(PNG)), 'the picture is in the file');
  assert.ok(doc.includes('A &lt;b&gt; &amp; &quot;c&quot;'));
  assert.ok(doc.includes('[picture: gone]') && doc.includes('Read more') && !doc.includes('orbit-blob'));
  assert.ok(doc.includes(`cx="${600 * 9525}" cy="${300 * 9525}"`), 'a wide picture fits the page');
  assert.ok(text.includes('<w:startOverride w:val="3"/>'), 'numbering starts where the note does');
  assert.equal(noteFileName('Q4 / Réserving: plan?', '2026-12-24'), 'q4-reserving-plan-2026-12-24');
  assert.equal(noteFileName('計画', '2026-12-24'), 'sundial-note-2026-12-24');
});

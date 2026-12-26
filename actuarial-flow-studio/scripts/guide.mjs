/**
 * Writes the guide of the app (src/studio/guide/content.ts) as Markdown, one for each app, with its
 * pictures and films as SVG. Run `npm run docs` after a change to the guide.
 */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { load } from '../tests/load.mjs';

const [{ guide }, { PICTURES }, { MovingPicture }, { StepPicture }, { PRINT }, { NODE_META }] = await load('guide/content.ts', 'guide/Guide.tsx', 'guide/Film.tsx', 'guide/pictures.tsx', 'looks.ts', 'looks.ts');
const studio = new URL('..', import.meta.url);
const pictures = new URL('docs/images/', studio);
const ink = { ...PRINT.light, primary: '#1d4ed8' };
const files = new Map();

const svg = (name, element) => {
  const s = renderToStaticMarkup(element);
  // A background of its own, so the words can be read on a dark page too.
  const drawn = s.replace('<svg', `<svg${s.includes('xmlns=') ? '' : ' xmlns="http://www.w3.org/2000/svg"'} style="background:${ink.background}"`);
  files.set(new URL(`${name}.svg`, pictures).href, `${drawn}\n`);
};
/** Outside code, * and _ could start italics, and | ends a cell. */
const words = (t, cell) => t.split(/(`[^`]+`)/).map((x) => (x[0] === '`' ? x : x.replace(/_/g, '\\_'))).join('').replace(/\|/g, cell ? '\\|' : '|');
const row = (cells) => `| ${cells.join(' | ')} |`;
const table = (head, rows) => [row(head), row(head.map(() => '---')), ...rows.map((r) => row(r.map((c) => words(c, true))))].join('\n');
const list = (items, numbered) => items.map((t, i) => `${numbered ? `${i + 1}.` : '-'} ${words(t)}`).join('\n');
const anchor = (t) => t.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s/g, '-');

function write({ sundial, title, intro, images }) {
  const image = (name, alt) => `![${alt}](${images}${name}.svg)`;
  const film = (key, f) => {
    svg(`film-${key}`, h(MovingPicture, { film: f, s: ink, scope: `f-${key}-` }));
    return image(`film-${key}`, `Moving picture. ${f.name}: ${f.frames.map((x) => x.say).join(' ')}`.replace(/[[\]]/g, ''));
  };
  const block = (b, section) => {
    switch (b.is) {
      case 'text': return words(b.text);
      case 'title': return `### ${b.text}`;
      case 'list': return list(b.items, b.numbered);
      case 'table': return table(b.head, b.rows);
      case 'film': return film(b.key, b.film);
      case 'picture':
        svg(b.name, h(PICTURES[b.name], { s: ink }));
        return image(b.name, `Picture: ${section.title}`);
      case 'types':
        return [row(['Looks like', 'Kind', 'What it is for']), row(['---', '---', '---']), ...b.rows.map((r) => {
          svg(`step-${r.type}`, h(StepPicture, { type: r.type, s: ink }));
          return row([image(`step-${r.type}`, `A ${NODE_META[r.type].label} step`), `**${NODE_META[r.type].label}**`, `${words(r.use, true)}<br>${words(r.tip, true)}`]);
        })].join('\n');
      case 'walk':
        return b.chapters.map((c, i) => [`### ${i + 1}. ${c.title}`, film(c.id, c.film), list(c.steps, true)].join('\n\n')).join('\n\n');
    }
  };
  const sections = guide({ sundial });
  return `${[
    `<!-- Written by actuarial-flow-studio/scripts/guide.mjs. Change src/studio/guide/content.ts there, then run: npm run docs -->`,
    `# ${title}`,
    intro,
    sections.map((s) => `- [${s.title}](#${anchor(s.title)})`).join('\n'),
    ...sections.flatMap((s) => [`## ${s.title}`, words(s.intro), ...s.blocks.map((b) => block(b, s))]),
  ].join('\n\n')}\n`;
}

files.set(new URL('docs/user-guide.md', studio).href, write({
  sundial: false, title: 'How to use Flow Studio', images: 'images/',
  intro: 'The same guide is in the app: press **How to use** in the list of flowcharts, or the book in the top bar. For the Flowcharts page of Sundial, see [Flowcharts in Sundial](../../personal-project-manager/docs/flowcharts.md).',
}));
files.set(new URL('../personal-project-manager/docs/flowcharts.md', studio).href, write({
  sundial: true, title: 'How to use Flowcharts in Sundial', images: '../../actuarial-flow-studio/docs/images/',
  intro: 'The same guide is in Sundial: open **Flowcharts** and press **How to use**, or press the book in the top bar of a flowchart. For the app on its own, see [How to use Flow Studio](../../actuarial-flow-studio/docs/user-guide.md).',
}));

mkdirSync(pictures, { recursive: true });
for (const f of readdirSync(pictures)) if (!files.has(new URL(f, pictures).href)) rmSync(new URL(f, pictures));
for (const [url, text] of files) writeFileSync(new URL(url), text);
console.log(`${files.size} files, ${Math.round([...files.values()].reduce((n, t) => n + t.length, 0) / 1024)} KB`);

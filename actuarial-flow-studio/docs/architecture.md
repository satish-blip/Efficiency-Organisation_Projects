# Flow Studio: architecture

## One editor, two apps

`src/studio/` is the whole editor. It needs only `react`, `react-dom` and `lucide-react`, and its own `studio.css`, where every rule sits under `.fs` and every colour comes from the CSS variables of the app around it (`--background`, `--card`, `--border`, `--primary`…). So each design theme, dark mode and Minimalistic Mode work in both apps.

An app mounts `<FlowApp flows repo host openId onOpen extra />`:

| Prop | Standalone (`src/App.tsx`, `src/lib/library.ts`) | Sundial (`personal-project-manager/src/features/flowcharts/FlowchartsPage.tsx`) |
|---|---|---|
| `repo` saves and deletes | one `localStorage` entry per flowchart | the `flows` table in Sundial's database, part of backups and sync |
| `host.team` | nobody; type names | the people in Team, and yourself |
| `host.save` | a browser download | Sundial's `downloadFile` (the Downloads folder in the desktop apps) |

Sundial imports the source through the alias `@studio` (`vite.config.ts`, `tsconfig.json`), using its own copy of React.

## The file

```
{ app: "flow-studio", schemaVersion: 2, meta, groups, nodes, ports, edges, variables, people, snapshots }
```

Records are kept by id. Positions are absolute, also inside groups. `variable.sourceId` says which step makes a variable; what a step uses is `node.consumes` plus the names found in its formula and notes. `edge.via` holds the bends a tidy-up chose, until an end of the arrow moves.

`file.ts` checks everything it reads (`cleanFlow`): unknown values fall back, dangling references are dropped, and a group can never sit inside itself. `fromLegacy` turns an Actuarial Flow Studio diagram into this format: its 28 node kinds become the eight types here, with the details each kind had kept in the step's list, notes and formula.

## Files

| File | Holds |
|---|---|
| `types.ts`, `looks.ts` | the data, and its names, icons and colours |
| `ops.ts` | every change, as functions from flow to flow |
| `store.ts` | the open flowchart: undo, selection, view, dragging |
| `text.ts`, `measure.ts`, `scene.ts` | text widths, sizes, arrow routes, what a folded group hides |
| `layout.ts` | tidy-up: layered layout from the inside out, with a clear path for arrows that leave a group |
| `formula.ts`, `variables.ts`, `lint.ts`, `diff.ts` | the formula reader (never `eval`), who uses what, checks, versions |
| `Canvas.tsx`, `Art.tsx` | the canvas (plain SVG); `Art.tsx` also draws the exported pictures |
| `Studio.tsx`, `Inspector.tsx`, `Drawer.tsx`, `FlowApp.tsx`, `ui.tsx` | bars, details, variables/checks/versions, the list |
| `find.ts`, `FindBar.tsx` | finding words in a flowchart, with options |
| `guide/` | How to use: `content.ts` (all its text), `example.ts` (the example, built with the editor's own operations, one picture per change), `Film.tsx` (plays them), `pictures.tsx`, `Guide.tsx` (the page) |
| `export/` | Markdown, Mermaid, CSV, SVG, PNG, and Excel files written without a library |

## Rules

- The guide's text is only in `guide/content.ts`. When a feature changes, change it there and run `npm run docs`, which writes the guides of both apps and their pictures. `openId` `GUIDE` opens the page.
- Change a flow only through `studio.update` (or `hold`, `preview`, `drop` for a drag), so undo and saving work.
- Raise `FLOW_VERSION` only for a change older files cannot be read with, and keep reading every older one.
- An effect must not return what `scrollIntoView` answers: in newer browsers that is a promise, and React takes it for a clean-up function.

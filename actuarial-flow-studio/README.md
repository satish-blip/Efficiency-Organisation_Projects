# Flow Studio

A visual designer for workflows, processes and dependencies: app architecture, actuarial raters and pipelines, business processes. It runs in the browser, works offline and keeps everything on your computer.

- **Open it:** `https://satish-blip.github.io/Efficiency-Organisation_Projects/actuarial-flow-studio/app/`
- **One file for your disk:** `download/actuarial-flow-studio-standalone.html`
- **In Sundial:** the same editor is the **Flowcharts** page of [Sundial](../personal-project-manager/), where the people of your Team can be put on each step. Files open in both.

It replaces Actuarial Flow Studio at the same address. Diagrams made there are brought over the first time you open it (the originals stay in the browser), and its exported files open with Import.

## What it does

- **Canvas:** endless pan and zoom, dot or line grid, snapping, guides that line steps up, a map, box and Shift selection, align and space out.
- **Steps:** Step, Screen, Calculation, Decision, Data, Output, Note and Subflow, each with a summary, status, people, team, a list, notes and instructions for an AI agent. Eight palettes or your own colours, one at a time or many together.
- **Groups:** groups, frames and swimlanes, inside each other. Drag steps in and out, move a group with everything in it, or fold it into one card; its arrows follow.
- **Arrows:** named dots for inputs and outputs, several arrows between the same steps side by side, curved, elbow or straight, six kinds that the legend can hide.
- **Variables:** one list of the numbers and assumptions the steps share. A name in a formula counts as used. See who makes and uses each, trace it across the canvas, let Auto-wire draw the arrows, and try other values with What if.
- **Tidy up:** left to right, top to bottom, or a lane per group. **Checks** find loops, broken names and loose steps as you work.
- **Versions:** save one, compare it with now (green added, amber changed, red removed), go back to it.
- **Present:** a clean view with comments on each step.
- **Export:** flowchart file (JSON), notes for an AI coding agent (Markdown), Excel with shapes you can edit, PNG, SVG, Mermaid, and the variables as CSV.

- **Find:** `Ctrl/⌘ F` looks through every step, arrow and group, with options for names only, type, status and person. `Ctrl/⌘ K` runs any command.

**How to use it:** press **How to use** in the app, or read [the guide](docs/user-guide.md). Both show every kind of step, variables, arrows and exports, with moving pictures that build one small flowchart.

## Development

```sh
npm install
npm run dev            # local server
npm run typecheck
npm test               # the engine: files, layout, routes, formulas, exports
npm run build:all      # app/ (GitHub Pages) and download/ (one offline file); both are committed
NODE_PATH=$(npm root -g) npm run test:browser   # the built file in Chromium (needs Playwright)
```

After a change to the guide (`src/studio/guide/`), run `npm run docs`: it writes `docs/user-guide.md`, Sundial's `docs/flowcharts.md` and their pictures.

After a change in `src/studio/`, build Sundial too (`npm run build:all` in `personal-project-manager/`): it uses the same source.

See [`docs/architecture.md`](docs/architecture.md).

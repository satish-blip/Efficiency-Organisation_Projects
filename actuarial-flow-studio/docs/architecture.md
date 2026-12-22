# Actuarial Flow Studio — Architecture

## 1. Zero-Backend Client-Side Design
Actuarial rating algorithms, relativity tables, reserve assumptions, and reinsurance structures are commercially sensitive. Actuarial Flow Studio runs **100% in the browser** using React 19, TypeScript, `@xyflow/react`, `elkjs`, `zustand` + `zundo` (undo/redo), `dexie` (IndexedDB), `exceljs`, and `jszip`.

## 2. Canonical Graph & Subflow Projection (`src/lib/subflow.ts`)
The Zustand store holds the canonical full graph (`nodes`, `edges`) where child nodes reference `parentId` and `extent: 'parent'`, always topologically sorted so containers precede descendants.

`projectVisibleGraph(nodes, edges, forceExpanded)` derives the rendered view:
- Descendants of any collapsed `subflow` are omitted.
- Collapsed subflows render as compact `256×108` summary cards displaying their hidden step count and summary metric.
- Cross-boundary edges between external nodes and hidden descendants are automatically re-routed to the collapsed subflow boundary and deduplicated (merging branch labels with ` / `).
- Edges strictly internal to a collapsed subflow are hidden.

## 3. Compound Auto-Layout (`src/lib/elkLayout.ts`)
Uses `elkjs` (`elk.layered` with `elk.hierarchyHandling: INCLUDE_CHILDREN`) to lay out nested swimlanes, subflows, and leaf nodes in `RIGHT` (LR) or `DOWN` (TB) orientation while computing container dimensions and relative child positions.

## 4. Native Editable Excel (`.xlsx`) Export (`src/export/ooxmlDrawing.ts`, `src/export/excelExporter.ts`)
Exporting native Excel flowchart shapes and glued connectors uses a two-stage client-side pipeline:

1. **Stage 1 (`ExcelJS`):** Creates the workbook with Sheet 1 (`Flowchart`, uniform 24 px grid, gridlines off, Landscape Fit-to-1-Page, title banner) and optional Sheet 2 (`Logic Table`, frozen header, autofilter, banded rows, upstream/downstream traceability, and appended Factor & Relativity Tables).
2. **Stage 2 (`JSZip` + OOXML DrawingML):**
   - Generates ISO/IEC 29500 `xl/drawings/drawing1.xml` using `EMU_PER_PX = 9525` and `<xdr:twoCellAnchor editAs="oneCell">`.
   - Emits shapes in strict Z-order: Swimlanes → Subflows → Actuarial nodes (`flowChartProcess`, `flowChartDecision`, `flowChartTerminator`, `flowChartInputOutput`, `flowChartPredefinedProcess`, `flowChartDocument`, `flowChartPreparation`, `flowChartAlternateProcess`, `roundRect`). Node shapes are never flipped or rotated, avoiding Excel's `flipH`/`flipV` connection-site repair bug.
   - Emits native `<xdr:cxnSp>` connectors (`straightConnector1` / `bentConnector3`) with `<a:tailEnd type="triangle"/>` arrowheads and ECMA-376 4-site `<a:stCxn>`/`<a:endCxn>` bindings, plus midpoint pill callouts for branch labels.
   - Wires `[Content_Types].xml`, `xl/worksheets/_rels/sheet1.xml.rels`, and inserts `<drawing r:id="rIdDrawing1"/>` in `xl/worksheets/sheet1.xml` strictly after `<pageMargins>`/`<pageSetup>` and before `</worksheet>`.

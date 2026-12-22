# Actuarial Flow Studio

**Actuarial Flow Studio** is an offline-first, 100% client-side flowchart & data-process studio designed specifically for **Property & Casualty (P&C) actuaries** across **Pricing, Reserving, and Capital / Reinsurance**.

- **Live App (GitHub Pages):** `https://satish-blip.github.io/Efficiency-Organisation_Projects/actuarial-flow-studio/app/`
- **Standalone Offline HTML:** `download/actuarial-flow-studio-standalone.html`

## Capabilities

- **28 P&C Domain Node Types** across 5 palettes:
  - **Pricing & Rating:** Base Rate, Factor / Relativity Table (with inline editable lookup rows), Multiplicative/Additive Formula Step, Cap / Floor / Collar, Min / Max Premium, Decision / UW Referral, Expense & Tax Load.
  - **Reserving:** Transaction Roll-up, Loss Triangle (Paid / Incurred / Case / Count), LDF & Tail Selection, Reserving Method (CL / BF / Cape Cod), Large Loss / Cat Split, IBNR Blend, IFRS 17 Discount & Risk Adjustment.
  - **Capital & Reinsurance:** Frequency / Severity Distribution, Cat Model (ELT / YLT), Copula / Dependency Matrix, Reinsurance Treaty (Quota Share, Surplus, Per-Risk XoL, Cat XoL, Agg Stop-Loss with Attachment / Limit / Cession / Reinstatements), Risk Aggregation, Capital Metric (1-in-200 VaR / SCR).
  - **Data & ETL + Structure:** Source Dataset, Lookup / Join, Filter / Segment, GL Reconciliation Gate, Aggregation, Output Table, Swimlanes, Collapsible Subflows, Control / Sign-Off Gate, Assumption Callout.
- **Collapsible Subflows & Swimlanes:** Manage 100+ node rating engines and reinsurance towers hierarchically; collapsing a subflow automatically re-routes external edges to its boundary.
- **Compound ELK Auto-Layout:** One-click Left-to-Right (`LR`) and Top-to-Bottom (`TB`) hierarchical layout respecting swimlanes and nested subflows.
- **Native Editable Excel (`.xlsx`) Export:**
  - **Sheet 1 (`Flowchart`):** Real OOXML DrawingML shapes (`<xdr:sp>`), swimlanes, subflows, and routed arrow connectors (`<xdr:cxnSp>` with `bentConnector3` / `straightConnector1`) that colleagues can edit directly in Microsoft Excel.
  - **Sheet 2 (`Logic Table`, enabled by default):** Structured actuarial specification table with Step IDs, hierarchy breadcrumbs, formulas/treaty terms, upstream/downstream links, governance notes, and appended Factor & Relativity Tables.
- **5 Curated P&C Starter Templates:** Personal Auto Rating Algorithm, Commercial Property Peril & UW Referral, Quarterly Reserving Pipeline (IFRS 17), Reinsurance Tower Cascade, and P&C Internal Capital Model (Solvency II / ORSA).
- **Shared Repo Integrations:** 10 Design Themes (`eo-design`), Light/Dark mode, and Minimalistic Mode (`Alt+M`).

## Local Development & Build

```sh
cd actuarial-flow-studio
npm install
npm run dev          # Local dev server
npm run typecheck    # TypeScript check
npm test             # Vitest unit & OOXML export verification suite
npm run build:all    # Builds app/ (GitHub Pages) + download/ (offline single-file HTML)
```

See [`docs/architecture.md`](docs/architecture.md) for technical details on subflow projection, ELK compound layout, and OOXML DrawingML export.

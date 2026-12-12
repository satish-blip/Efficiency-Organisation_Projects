# Learn SAS in 3 Hours — Interactive Data Manipulation Course

An interactive, DataCamp / Codecademy / Kaggle Learn–style self-learning web application that turns a complete beginner into someone who can confidently read, write, and modify real-world SAS data manipulation code in **2–3 hours** — focused on the **20% of SAS that drives 80% of daily productivity**.

## Launch Live on GitHub Pages (No Setup Needed)

- **Interactive Course:** https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/
- **One-Page A4 Printable Cheat Sheet:** https://satish-blip.github.io/Efficiency-Organisation_Projects/learn-sas-in-3-hours/cheatsheet.html

## Optional Local Run (Zero Dependencies)

No Node.js, build step, or SAS license required.

- **Option 1 (Instant):** Double-click `index.html` in your browser.
- **Option 2 (Local Server):**
  ```bash
  cd learn-sas-in-3-hours
  python3 -m http.server 8765
  # Open http://localhost:8765/index.html
  # Print A4 Cheat Sheet: http://localhost:8765/cheatsheet.html
  ```

## Complete 2–3 Hour Course Structure (170 Minutes)

| # | Module | Duration | Core Skills |
|---|--------|----------|-------------|
| 1 | What is SAS? | 10 min | Why SAS exists, enterprise & insurance workflow, how SAS thinks |
| 2 | Understanding SAS Datasets | 15 min | Observations, Variables, Numeric vs Character, Missing `.`, `WORK` vs `LIBNAME` |
| 3 | The SAS Program Structure | 15 min | `DATA` step vs `PROC` step, `INPUT → DATA → PROC → OUTPUT`, SAS Log |
| 4 | DATA Step Essentials | 30 min | `DATA`, `SET`, `DATALINES`, `KEEP`, `DROP`, `RENAME`, new variables, `IF` vs `WHERE` |
| 5 | Sorting Data | 10 min | `PROC SORT`, `OUT=`, `BY`, `DESCENDING`, `NODUPKEY` |
| 6 | Filtering Data | 15 min | `WHERE`, `IF`, `IN`, `BETWEEN`, character conditions, missing-value `<` trap |
| 7 | Summary Statistics | 20 min | `PROC MEANS`, `PROC FREQ`, `PROC SUMMARY`, `CLASS` / `GROUP BY` |
| 8 | Joining Tables | 30 min | `PROC SORT` + `MERGE` + `BY` + `IN=`, LEFT/INNER/FULL/ANTI joins, SQL vs SAS thinking |
| 9 | PROC SQL (80/20) | 25 min | `SELECT`, `FROM`, `WHERE`, `GROUP BY`, `ORDER BY`, `JOIN`, `QUIT;` |
| 10 | Reporting | 15 min | `PROC PRINT`, `PROC REPORT`, `FORMAT`, `RBREAK AFTER / SUMMARIZE` |

## Web Application & Implementation Architecture

```
learn-sas-in-3-hours/
├── index.html          # Main interactive SPA (Dark/Light mode, mobile-friendly)
├── cheatsheet.html     # Standalone single-page A4 printable SAS Cheat Sheet
├── css/
│   ├── styles.css      # Modern dark-first UI, workbench, tables, simulators
│   └── cheatsheet.css  # Precision 210mm x 297mm single-A4-page print layout
└── js/
    ├── datasets.js     # 5 realistic UK insurance & actuarial tables (WORK.*)
    ├── sas-engine.js   # Zero-eval client-side SAS interpreter & SAS Log simulator
    ├── diagrams.js     # Pipeline SVG, PDV Factory Simulator, Join Visualizer, Before/After diffs
    ├── lessons-part1.js# Modules 1–5 (5-step pedagogy: Intuition → Visual → Syntax → Practice → Insurance)
    ├── lessons-part2.js# Modules 6–10
    ├── exercises.js    # 10 Beginner Insurance Practice Exercises with instant automated grading
    ├── assessment.js   # 10-question Beginner Assessment, 10 Golden Rules, Mental Model, Playground templates
    └── app.js          # SPA router, localStorage progress tracker, dataset modal, self-test harness
```

## Built-In Insurance & Actuarial Datasets (`WORK.*`)

- `work.customers` (10 rows): `customer_id`, `full_name`, `age`, `region`, `tenure_years`, `segment`
- `work.policies` (12 rows): `policy_id`, `customer_id`, `product`, `start_date`, `annual_premium`, `excess`, `exposure`, `status`
- `work.claims` (12 rows): `claim_id`, `policy_id`, `customer_id`, `claim_date`, `product`, `claim_amount` (includes missing `.` for `CLM10`), `excess`, `claim_status`, `peril`
- `work.products` (4 rows): `product`, `line_of_business`, `target_loss_ratio`, `commission_rate`
- `work.exposure` (8 rows): `region`, `product`, `earned_exposure`, `policy_count`, `total_premium`, `claim_count`, `incurred_claims`

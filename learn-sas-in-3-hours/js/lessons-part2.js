/* ============================================================================
   Learn SAS in 3 Hours — Curriculum Part 2 (Modules 6–10, 90 mins)
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};
  window.SASLearn.MODULES = window.SASLearn.MODULES || [];

  const PART2 = [
    // =========================================================================
    // MODULE 6: FILTERING DATA (15 mins)
    // =========================================================================
    {
      id: 'm6',
      number: 6,
      title: 'Filtering Data',
      duration: 15,
      tagline: 'Master WHERE, IF, IN, BETWEEN, character conditions, and the SAS missing-value trap.',
      concepts: [
        {
          id: 'm6-c1',
          title: 'IN, BETWEEN, Character Filters & The Missing Value Trap',
          what: 'SAS gives you clean, readable operators for filtering: IN for lists, BETWEEN for ranges, UPCASE/CONTAINS for text, and IS NOT MISSING to protect numeric filters.',
          why: 'In real insurance datasets, you rarely filter by one exact number. You filter by product lists (Motor, Home), claim bands (£500–£5,000), or text perils — and missing values can silently sneak into "<" filters!',
          when: 'Every time you subset policies, claims, or customers.',
          intuition: 'IN is like ticking multiple checkboxes in an Excel filter. BETWEEN is Excel\'s "Number Filters → Between".',
          beforeAfter: {
            beforeTitle: 'Trap: WHERE claim_amount < 1000',
            beforeCols: ['claim_id', 'claim_amount', 'Why Included?'],
            beforeRows: [
              { claim_id: 'CLM02', claim_amount: 680, 'Why Included?': '680 < 1000 ✓' },
              { claim_id: 'CLM10', claim_amount: null, 'Why Included?': 'TRAP! . < 1000 is TRUE!' }
            ],
            afterTitle: 'Safe: WHERE claim_amount < 1000 AND claim_amount IS NOT MISSING',
            afterCols: ['claim_id', 'claim_amount', 'Result'],
            afterRows: [
              { claim_id: 'CLM02', claim_amount: 680, Result: 'Cleanly kept ✓' },
              { claim_id: 'CLM04', claim_amount: 490, Result: 'Cleanly kept ✓' }
            ]
          },
          syntax: `DATA work.target_claims;
    SET work.claims;
    WHERE product IN ('Motor', 'Home')
      AND claim_amount BETWEEN 500 AND 5000
      AND UPCASE(claim_status) = 'SETTLED';
RUN;

/* Safe less-than filter (excludes missing .) */
WHERE claim_amount < 1000 AND claim_amount IS NOT MISSING;`,
          mistakes: [
            'THE #1 SAS TRAP: Numeric missing (.) is treated as negative infinity! So WHERE claim_amount < 1000 accidentally includes missing rows unless you add AND claim_amount IS NOT MISSING.',
            'Character comparisons are CASE-SENSITIVE: "motor" does NOT equal "Motor". Use UPCASE(product) = "MOTOR" when unsure.',
            'Forgetting quotes around character values: WHERE product = Motor; fails — always write \'Motor\'.'
          ],
          realWorld: 'Underwriters isolate settled Motor & Home claims between £500 and £5,000 to study mid-tier attritional losses without large-loss distortion or unsettled missing amounts.',
          practice: {
            id: 'm6-p1',
            prompt: 'Create work.mid_claims from work.claims containing only Motor or Home claims (use IN) with claim_amount BETWEEN 500 AND 5000.',
            starter: `DATA work.mid_claims;\n    SET work.claims;\n    WHERE product IN ('Motor', 'Home')\n      AND claim_amount ___ 500 AND 5000;\nRUN;`,
            hint: 'Use BETWEEN 500 AND 5000 (BETWEEN automatically excludes missing values!).',
            solution: `DATA work.mid_claims;\n    SET work.claims;\n    WHERE product IN ('Motor', 'Home')\n      AND claim_amount BETWEEN 500 AND 5000;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.mid_claims;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.mid_claims without errors.' };
              const ok = ds.rows.length === 7 && ds.rows.every(r => ['Motor', 'Home'].includes(r.product) && r.claim_amount >= 500 && r.claim_amount <= 5000);
              if (ok) return { pass: true, msg: 'Spot on! All 7 Motor/Home claims between £500 and £5,000 captured cleanly.' };
              return { pass: false, msg: `Expected 7 matching rows, got ${ds.rows.length}.` };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 7: SUMMARY STATISTICS (20 mins)
    // =========================================================================
    {
      id: 'm7',
      number: 7,
      title: 'Summary Statistics',
      duration: 20,
      tagline: 'Aggregate numbers with PROC MEANS & PROC SUMMARY, and count categories with PROC FREQ.',
      concepts: [
        {
          id: 'm7-c1',
          title: 'PROC MEANS, PROC FREQ & PROC SUMMARY',
          what: 'PROC MEANS calculates numeric statistics (N, SUM, MEAN, MIN, MAX) grouped by CLASS variables. PROC FREQ counts categorical frequencies and 2-way cross-tabs. PROC SUMMARY saves those grouped totals into a new dataset.',
          why: 'Instead of writing loops, 4 lines of PROC MEANS or PROC FREQ replace an entire Excel PivotTable.',
          when: 'Use PROC FREQ for counts/percentages of text categories (e.g. policies by product). Use PROC MEANS for sums/averages of numbers (e.g. total claims by product). Use PROC SUMMARY when you need the output as a dataset.',
          intuition: 'PROC MEANS = Excel PivotTable with SUM/AVERAGE values. PROC FREQ = Excel PivotTable with COUNT & % of Total. CLASS = PivotTable Rows (GROUP BY).',
          beforeAfter: {
            beforeTitle: 'work.claims (12 rows)',
            beforeCols: ['product', 'claim_amount'],
            beforeRows: [
              { product: 'Motor', claim_amount: 2450 },
              { product: 'Motor', claim_amount: 680 },
              { product: 'Home', claim_amount: 4200 }
            ],
            afterTitle: 'PROC MEANS Output (CLASS product)',
            afterCols: ['product', 'n', 'sum', 'mean'],
            afterRows: [
              { product: 'Home', n: 3, sum: 6470, mean: 2156.67 },
              { product: 'Motor', n: 6, sum: 12610, mean: 2101.67 },
              { product: 'Pet', n: 1, sum: 490, mean: 490 }
            ]
          },
          syntax: `/* 1. Numeric totals & averages by product */
PROC MEANS DATA=work.claims N SUM MEAN MAX;
    CLASS product;
    VAR claim_amount;
RUN;

/* 2. Category counts & 2-way cross-tab */
PROC FREQ DATA=work.policies;
    TABLES product;
    TABLES product * status;
RUN;

/* 3. Save summary directly to a new dataset */
PROC SUMMARY DATA=work.claims NWAY;
    CLASS product;
    VAR claim_amount;
    OUTPUT OUT=work.prod_summary SUM=total_claims MEAN=avg_claim N=claim_count;
RUN;`,
          mistakes: [
            'Running PROC FREQ on a continuous numeric variable like claim_amount — you\'ll get a giant table with 1 row per unique pound amount! Use PROC MEANS for numbers.',
            'Forgetting NWAY in PROC SUMMARY — without NWAY, SAS also outputs a grand-total row mixed into your grouped rows.'
          ],
          realWorld: 'Every Monday morning, claims managers run PROC FREQ on claim_status and PROC MEANS on claim_amount by product to spot spikes in Motor or Flood severity.',
          practice: {
            id: 'm7-p1',
            prompt: 'Run PROC MEANS on work.claims to show N, SUM, and MEAN of claim_amount grouped by product (CLASS product;).',
            starter: `PROC MEANS DATA=work.claims N SUM MEAN;\n    CLASS ___;\n    VAR ___;\nRUN;`,
            hint: 'Use CLASS product; and VAR claim_amount;',
            solution: `PROC MEANS DATA=work.claims N SUM MEAN;\n    CLASS product;\n    VAR claim_amount;\nRUN;`,
            validate: (res) => {
              if (!res.ok || res.outputs.length === 0) return { pass: false, msg: 'Run PROC MEANS to produce a summary report.' };
              const rpt = res.outputs[0];
              if (rpt.columns.includes('product') && rpt.columns.includes('sum') && rpt.rows.length === 4) {
                return { pass: true, msg: 'Brilliant! Check the Report Output tab — Motor leads with £12,610 across 6 claims.' };
              }
              return { pass: false, msg: 'Make sure CLASS product; and VAR claim_amount; are set.' };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 8: JOINING TABLES (30 mins) — MOST IMPORTANT TOPIC
    // =========================================================================
    {
      id: 'm8',
      number: 8,
      title: 'Joining Tables (MERGE vs SQL)',
      duration: 30,
      tagline: 'The #1 real-world SAS skill: PROC SORT + MERGE + BY + IN= flags vs SQL Thinking.',
      concepts: [
        {
          id: 'm8-c1',
          title: '8.1 Customer Table + Claims Table = Merged Table',
          what: 'DATA step MERGE combines two or more datasets side-by-side by a shared key (BY variable). Temporary IN= flags (e.g. IN=a, IN=b) let you choose LEFT, INNER, FULL, or ANTI joins.',
          why: 'Real insurance data is split across normalized tables (customers, policies, claims). Joining them accurately without duplicating or losing rows is the single most valuable SAS skill.',
          when: 'Use DATA step MERGE for 1-to-1 or 1-to-many joins (e.g. 1 Customer → Many Claims) when you also want to create derived variables in the same step. Use PROC SQL for many-to-many joins.',
          intuition: 'SQL Thinking is a matchmaker who compares every row against every row in any order. SAS Thinking is TWO ZIPPERS: both tables MUST be sorted by the key first, then SAS zips them together row-by-row!',
          diagram: 'join',
          syntax: `/* STEP 1: ALWAYS sort BOTH tables by the BY key first! */
PROC SORT DATA=work.customers OUT=work.cust_s; BY customer_id; RUN;
PROC SORT DATA=work.claims    OUT=work.clm_s;  BY customer_id; RUN;

/* STEP 2: MERGE with IN= flags */
DATA work.cust_claims;
    MERGE work.cust_s(IN=a)
          work.clm_s(IN=b);
    BY customer_id;
    IF a;                  /* LEFT JOIN: keep all customers! */
    /* IF a AND b;         <-- INNER JOIN: matched only */
    /* IF a AND NOT b;     <-- ANTI JOIN: customers with 0 claims */
RUN;`,
          mistakes: [
            'Forgetting PROC SORT before MERGE ... BY — SAS immediately throws ERROR: BY variables are not properly sorted.',
            'Doing a many-to-many MERGE in a DATA step! SAS MERGE does NOT do a Cartesian match on many-to-many keys — switch to PROC SQL whenever both tables have duplicate keys.',
            'Forgetting that same-named non-key columns in the RIGHT table overwrite the LEFT table (e.g. both policies and claims have an "excess" column — use RENAME= if you want both).'
          ],
          realWorld: 'Joining work.customers (10 policyholders) with work.claims (12 claims) via LEFT JOIN (IF a;) keeps no-claim customers C006, C008, and C010 so your portfolio claim frequency denominator stays accurate!',
          practice: {
            id: 'm8-p1',
            prompt: 'Perform a LEFT JOIN of work.customers and work.claims by customer_id into work.cust_left (keep ALL customers using IF a;). Remember to PROC SORT both tables first!',
            starter: `PROC SORT DATA=work.customers OUT=work.c_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.cl_s; BY customer_id; RUN;\n\nDATA work.cust_left;\n    MERGE work.c_s(IN=a) work.cl_s(IN=b);\n    BY customer_id;\n    IF ___;\nRUN;`,
            hint: 'For a LEFT JOIN keeping all customers from table A, write IF a;',
            solution: `PROC SORT DATA=work.customers OUT=work.c_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.cl_s; BY customer_id; RUN;\n\nDATA work.cust_left;\n    MERGE work.c_s(IN=a) work.cl_s(IN=b);\n    BY customer_id;\n    IF a;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.cust_left;
              if (!res.ok || !ds) return { pass: false, msg: 'Check the SAS Log — make sure both tables are sorted and work.cust_left is created.' };
              const hasNoClaim = ds.rows.some(r => r.customer_id === 'C006' && (r.claim_id === '' || r.claim_id == null));
              if (ds.rows.length === 15 && hasNoClaim) {
                return { pass: true, msg: 'Awesome! 15 rows total: all 12 matched claims PLUS the 3 no-claim customers (C006, C008, C010) preserved.' };
              }
              return { pass: false, msg: `Expected 15 rows (LEFT JOIN), got ${ds.rows.length}. Use IF a; to keep all customers.` };
            }
          }
        },
        {
          id: 'm8-c2',
          title: '8.2 Finding No-Claim Customers (Anti-Join)',
          what: 'Using IF a AND NOT b; after MERGE returns ONLY records present in table A that have ZERO matches in table B.',
          why: 'In insurance, finding policyholders who made zero claims is essential for No-Claims Discount (NCD) renewals and low-risk customer marketing.',
          when: 'Whenever you need "in A, not in B" (unclaimed policies, unpaid invoices, unmatched IDs).',
          intuition: 'Ask the zipper: "Was this customer on the Left side (a=1) AND NOT on the Right side (b=0)?"',
          syntax: `DATA work.no_claim_custs;
    MERGE work.c_s(IN=a) work.cl_s(IN=b);
    BY customer_id;
    IF a AND NOT b;
    KEEP customer_id full_name region segment;
RUN;`,
          mistakes: [
            'Writing IF a AND b = 0; works too, just remember a and b are 1 (present) or 0 (absent) and are automatically dropped from the final output dataset.'
          ],
          realWorld: 'Marketing requests a list of claim-free customers (C006, C008, C010) to send a 10% loyalty renewal offer.',
          practice: {
            id: 'm8-p2',
            prompt: 'Sort work.customers and work.claims by customer_id, then create work.claim_free containing ONLY customers who have NO claims (IF a AND NOT b;).',
            starter: `PROC SORT DATA=work.customers OUT=work.c_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.cl_s; BY customer_id; RUN;\n\nDATA work.claim_free;\n    MERGE work.c_s(IN=a) work.cl_s(IN=b);\n    BY customer_id;\n    IF ___;\nRUN;`,
            hint: 'Write IF a AND NOT b;',
            solution: `PROC SORT DATA=work.customers OUT=work.c_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.cl_s; BY customer_id; RUN;\n\nDATA work.claim_free;\n    MERGE work.c_s(IN=a) work.cl_s(IN=b);\n    BY customer_id;\n    IF a AND NOT b;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.claim_free;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.claim_free without errors.' };
              const ids = ds.rows.map(r => r.customer_id).sort().join(',');
              if (ids === 'C006,C008,C010') {
                return { pass: true, msg: 'Perfect! You identified the exact 3 claim-free customers: C006, C008, and C010.' };
              }
              return { pass: false, msg: `Expected C006, C008, C010, got [${ids}]. Use IF a AND NOT b;` };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 9: PROC SQL (25 mins)
    // =========================================================================
    {
      id: 'm9',
      number: 9,
      title: 'PROC SQL (The Practical 80/20)',
      duration: 25,
      tagline: 'SELECT, FROM, WHERE, GROUP BY, ORDER BY, and JOIN — without needing PROC SORT first.',
      concepts: [
        {
          id: 'm9-c1',
          title: 'Practical PROC SQL for Grouping & Joining',
          what: 'PROC SQL lets you run standard SQL queries directly on SAS datasets — no pre-sorting required — and save results with CREATE TABLE ... AS SELECT.',
          why: 'With 6 SQL keywords (SELECT, FROM, WHERE, GROUP BY, ORDER BY, JOIN), you can join, filter, aggregate, and sort in ONE single step instead of 3 separate DATA/PROC steps.',
          when: 'Use PROC SQL when joining unsorted tables, doing many-to-many joins, or building quick grouped KPI tables.',
          intuition: 'If DATA step is a step-by-step factory recipe, PROC SQL is ordering from a restaurant menu: you describe WHAT table you want, and SAS figures out HOW to fetch and sort it.',
          beforeAfter: {
            beforeTitle: 'work.claims (12 rows)',
            beforeCols: ['product', 'claim_amount'],
            beforeRows: [
              { product: 'Motor', claim_amount: 2450 },
              { product: 'Home', claim_amount: 4200 },
              { product: 'Pet', claim_amount: 490 }
            ],
            afterTitle: 'PROC SQL GROUP BY product ORDER BY total DESC',
            afterCols: ['product', 'claim_count', 'total_claims'],
            afterRows: [
              { product: 'Motor', claim_count: 6, total_claims: 12610 },
              { product: 'Home', claim_count: 3, total_claims: 6470 },
              { product: 'Pet', claim_count: 2, total_claims: 490 },
              { product: 'Travel', claim_count: 1, total_claims: 340 }
            ]
          },
          syntax: `PROC SQL;
    CREATE TABLE work.prod_kpis AS
    SELECT a.product,
           COUNT(*) AS claim_count,
           SUM(a.claim_amount) AS total_claims,
           AVG(a.claim_amount) AS avg_claim
    FROM work.claims AS a
    WHERE a.claim_status = 'Settled'
    GROUP BY a.product
    ORDER BY total_claims DESC;
QUIT;   /* <-- Notice QUIT; instead of RUN;! */`,
          mistakes: [
            'Ending PROC SQL with RUN; instead of QUIT; — PROC SQL stays active until QUIT;.',
            'Forgetting commas between SELECT columns! (In DATA step KEEP uses spaces; in PROC SQL SELECT uses commas!)'
          ],
          realWorld: 'Actuaries love PROC SQL to join policies + claims + products and compute regional loss ratios in one readable block.',
          practice: {
            id: 'm9-p1',
            prompt: 'Use PROC SQL to create work.sql_summary from work.claims with product, COUNT(*) AS n_claims, and SUM(claim_amount) AS total_claims, grouped by product and ordered by total_claims DESC.',
            starter: `PROC SQL;\n    CREATE TABLE work.sql_summary AS\n    SELECT product,\n           COUNT(*) AS n_claims,\n           SUM(claim_amount) AS total_claims\n    FROM work.claims\n    GROUP BY ___\n    ORDER BY total_claims ___;\nQUIT;`,
            hint: 'GROUP BY product and ORDER BY total_claims DESC;',
            solution: `PROC SQL;\n    CREATE TABLE work.sql_summary AS\n    SELECT product,\n           COUNT(*) AS n_claims,\n           SUM(claim_amount) AS total_claims\n    FROM work.claims\n    GROUP BY product\n    ORDER BY total_claims DESC;\nQUIT;`,
            validate: (res) => {
              const ds = res.datasets.sql_summary;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.sql_summary using PROC SQL and end with QUIT;.' };
              if (ds.rows.length === 4 && ds.rows[0].product === 'Motor' && ds.rows[0].total_claims === 12610) {
                return { pass: true, msg: 'Clean SQL! Motor is ranked #1 with £12,610 across 6 claims.' };
              }
              return { pass: false, msg: 'Check GROUP BY product and ORDER BY total_claims DESC.' };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 10: REPORTING (15 mins)
    // =========================================================================
    {
      id: 'm10',
      number: 10,
      title: 'Reporting (PROC PRINT & PROC REPORT)',
      duration: 15,
      tagline: 'Turn clean datasets into formatted, executive-ready management reports.',
      concepts: [
        {
          id: 'm10-c1',
          title: 'PROC PRINT vs PROC REPORT',
          what: 'PROC PRINT quickly displays rows with optional VAR, SUM, FORMAT, and TITLE. PROC REPORT builds grouped, formatted executive summary tables with grand totals (RBREAK AFTER / SUMMARIZE).',
          why: 'Stakeholders never want raw unformatted datasets — they want clean currency formatting, readable headers, grouped subtotals, and a grand total row.',
          when: 'Use PROC PRINT for quick QA checks and simple listings. Use PROC REPORT for polished management summaries.',
          intuition: 'PROC PRINT = printing an Excel sheet with a Total row at the bottom. PROC REPORT = a formatted executive PivotTable ready for a board pack.',
          syntax: `/* 1. Quick formatted listing with grand total */
TITLE 'Settled Motor Claims';
PROC PRINT DATA=work.claims NOOBS;
    WHERE product = 'Motor';
    VAR claim_id claim_date claim_amount excess;
    SUM claim_amount;
    FORMAT claim_amount excess gbp12.2;
RUN;

/* 2. Grouped Executive Summary Report */
TITLE 'Claims Summary by Product';
PROC REPORT DATA=work.claims;
    COLUMN product claim_amount excess;
    DEFINE product      / GROUP 'Product Line';
    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';
    DEFINE excess       / ANALYSIS SUM FORMAT=gbp12.2 'Total Excess';
    RBREAK AFTER / SUMMARIZE;
RUN;`,
          mistakes: [
            'Forgetting GROUP on the category variable in PROC REPORT — without GROUP, PROC REPORT prints every individual detail row instead of collapsing by product.',
            'Forgetting RBREAK AFTER / SUMMARIZE; when you want a grand total row at the bottom.'
          ],
          realWorld: 'At month-end close, a 7-line PROC REPORT produces the exact Product Line Claims Summary table pasted into the Chief Actuary\'s email.',
          practice: {
            id: 'm10-p1',
            prompt: 'Run PROC REPORT on work.claims to show total claim_amount grouped by product with a grand total row (RBREAK AFTER / SUMMARIZE;).',
            starter: `TITLE 'Executive Claims Summary';\nPROC REPORT DATA=work.claims;\n    COLUMN product claim_amount;\n    DEFINE product      / ___ 'Product';\n    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';\n    RBREAK AFTER / ___;\nRUN;`,
            hint: 'Use GROUP for product and SUMMARIZE for RBREAK AFTER.',
            solution: `TITLE 'Executive Claims Summary';\nPROC REPORT DATA=work.claims;\n    COLUMN product claim_amount;\n    DEFINE product      / GROUP 'Product';\n    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';\n    RBREAK AFTER / SUMMARIZE;\nRUN;`,
            validate: (res) => {
              if (!res.ok || res.outputs.length === 0) return { pass: false, msg: 'Run PROC REPORT to generate the summary report.' };
              const rpt = res.outputs[0];
              if (rpt.rows.length === 4 && rpt.summaryRow) {
                return { pass: true, msg: 'Congratulations! You built a clean grouped executive report with a grand total (£19,910.00).' };
              }
              return { pass: false, msg: 'Make sure product has / GROUP and RBREAK AFTER / SUMMARIZE; is included.' };
            }
          }
        }
      ]
    }
  ];

  window.SASLearn.MODULES = window.SASLearn.MODULES.concat(PART2);
})();

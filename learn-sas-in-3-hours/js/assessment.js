/* ============================================================================
   Learn SAS in 3 Hours — Mental Model, 10 Golden Rules, Beginner Assessment
   & Playground Templates
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};

  // ---- Deliverable #4: SAS Mental Model ----
  window.SASLearn.MENTAL_MODEL = [
    {
      icon: '📊',
      title: 'A SAS Dataset = An Excel Worksheet',
      analogy: 'Think of a SAS dataset as a clean, structured Excel worksheet.',
      detail: 'Rows are called Observations. Columns are called Variables. Every column is strictly either Numeric (numbers & dates) or Character (text).',
      sasSnippet: 'work.claims  /* 12 Observations (rows), 9 Variables (columns) */'
    },
    {
      icon: '🏭',
      title: 'The DATA Step = A Factory Assembly Line',
      analogy: 'Think of the DATA step as a factory machine that processes ONE row at a time.',
      detail: 'SAS loads Row 1 into its workbench (PDV), calculates new columns, checks IF conditions, drops Row 1 onto the output table, then repeats automatically for Row 2, Row 3... until the end of the file.',
      sasSnippet: 'DATA work.net; SET work.claims; net = claim_amount - excess; RUN;'
    },
    {
      icon: '🧰',
      title: 'PROC Steps = Specialized Power Tools',
      analogy: 'Think of PROC steps as pre-built tools that analyse or display finished datasets.',
      detail: 'You never write manual loops to sort, count, average, or print. Hand your dataset to PROC SORT, PROC MEANS, PROC FREQ, PROC PRINT, or PROC REPORT.',
      sasSnippet: 'PROC MEANS DATA=work.claims SUM MEAN; CLASS product; VAR claim_amount; RUN;'
    },
    {
      icon: '🗂️',
      title: 'WORK vs LIBNAME = Desk Tray vs Filing Cabinet',
      analogy: 'WORK is your temporary desk tray (cleared when you go home). A LIBNAME is a permanent filing cabinet.',
      detail: 'Intermediate tables live in WORK (work.temp). Final monthly reserving or pricing tables are saved to a permanent library defined with LIBNAME.',
      sasSnippet: "LIBNAME prod '/insurance/monthly';  /* Permanent */\nDATA prod.final_claims; SET work.clean; RUN;"
    },
    {
      icon: '🤐',
      title: 'SAS MERGE vs PROC SQL = Two Zippers vs A Matchmaker',
      analogy: 'DATA step MERGE zips two PRE-SORTED lists side-by-side. PROC SQL is a matchmaker that joins unsorted tables.',
      detail: 'Always PROC SORT both tables before MERGE ... BY, and use IN=a / IN=b to pick Left (IF a;) or Inner (IF a AND b;). For many-to-many joins, always use PROC SQL.',
      sasSnippet: 'MERGE work.cust_s(IN=a) work.clm_s(IN=b); BY customer_id; IF a;'
    }
  ];

  // ---- Deliverable #7: Knowledge Compression — 10 Golden Rules ----
  window.SASLearn.GOLDEN_RULES = [
    { num: 1, title: 'Every statement ends with a semicolon (;)', detail: '90% of beginner SAS syntax errors are a single missing semicolon. When in doubt, scan the line ABOVE the error for a missing ;.', code: 'WHERE claim_amount > 1000;' },
    { num: 2, title: 'DATA builds tables; PROC analyses them', detail: 'Use DATA steps to filter, derive columns, and merge. Use PROC steps to sort, summarise, count, and report.', code: 'DATA out; SET in; ... RUN;\nPROC MEANS DATA=out; RUN;' },
    { num: 3, title: 'DATA steps run row-by-row automatically', detail: 'You do not need a FOR loop over rows. Every statement inside a DATA step executes once per observation from top to bottom.', code: 'net_claim = claim_amount - excess;' },
    { num: 4, title: 'WORK is temporary; LIBNAME is permanent', detail: 'Anything in work.* disappears when your session closes. Save deliverables to a permanent LIBNAME.', code: 'DATA work.scratch; ... RUN;' },
    { num: 5, title: 'Numeric missing is (.) and sorts SMALLEST', detail: 'In SAS, numeric missing (.) is smaller than every negative number! Always protect "<" filters with IS NOT MISSING.', code: 'WHERE claim_amount < 1000 AND claim_amount IS NOT MISSING;' },
    { num: 6, title: 'WHERE filters input; IF filters after math', detail: 'WHERE runs before the DATA step reads rows (fast, works in PROCs). IF runs after new variables are created.', code: 'WHERE status="Settled";\nnet = claim_amount - excess;\nIF net > 1500;' },
    { num: 7, title: 'Always PROC SORT before MERGE ... BY', detail: 'DATA step MERGE requires BOTH datasets to be sorted by the BY variable first, or SAS throws a sort error.', code: 'PROC SORT DATA=work.claims; BY customer_id; RUN;' },
    { num: 8, title: 'Use IN=a and IN=b to control SAS joins', detail: 'IF a; = LEFT JOIN. IF a AND b; = INNER JOIN. IF a AND NOT b; = ANTI-JOIN (no-claim customers).', code: 'MERGE cust(IN=a) clm(IN=b); BY customer_id; IF a;' },
    { num: 9, title: 'Use PROC SQL for many-to-many & quick KPIs', detail: 'PROC SQL needs no pre-sorting, handles many-to-many joins safely, and ALWAYS ends with QUIT; (not RUN;).', code: 'PROC SQL; SELECT product, SUM(claim_amount) FROM work.claims GROUP BY product; QUIT;' },
    { num: 10, title: 'Read the SAS Log first, every single time', detail: 'Green NOTES tell you exact row counts read & written. Never trust an output table without checking the Log for 0-row accidents or WARNINGs.', code: 'NOTE: WORK.LARGE_CLAIMS has 6 observations and 9 variables.' }
  ];

  // ---- Beginner Assessment (10 Applied Questions) ----
  window.SASLearn.ASSESSMENT = [
    {
      id: 'q1',
      module: 'Module 2',
      question: 'In SAS, how is a missing NUMERIC value represented and how does it behave in "WHERE claim_amount < 1000;"?',
      options: [
        'Represented as 0, and excluded from < 1000',
        'Represented as a dot (.), and INCLUDED in < 1000 because (.) is smaller than every number',
        'Represented as NULL, and excluded from < 1000',
        'Represented as blank (""), and causes an ERROR'
      ],
      answer: 1,
      explanation: 'Numeric missing is a dot (.) and behaves like negative infinity in comparisons. Always add AND claim_amount IS NOT MISSING when using < or <=.'
    },
    {
      id: 'q2',
      module: 'Module 3',
      question: 'Which SAS step should you use to create a new column called loss_ratio = claim_amount / annual_premium?',
      options: ['PROC PRINT', 'PROC SORT', 'DATA step', 'PROC FREQ'],
      answer: 2,
      explanation: 'DATA steps create and modify datasets row-by-row. PROC steps sort, summarise, or report on existing datasets.'
    },
    {
      id: 'q3',
      module: 'Module 4',
      question: 'Why does the code below throw an ERROR in SAS?\n\nDATA work.out;\n  SET work.claims;\n  net = claim_amount - excess;\n  WHERE net > 1000;\nRUN;',
      options: [
        'Missing RUN statement',
        'WHERE runs BEFORE net is created, so net is not on the input file',
        'net cannot contain a minus sign',
        'SET must come after WHERE'
      ],
      answer: 1,
      explanation: 'WHERE filters observations as they are read from work.claims, before net exists. Replace WHERE net > 1000; with IF net > 1000;.'
    },
    {
      id: 'q4',
      module: 'Module 4',
      question: 'Which KEEP statement has valid SAS syntax?',
      options: [
        'KEEP policy_id, product, annual_premium;',
        'KEEP policy_id product annual_premium;',
        'KEEP (policy_id, product);',
        'KEEP = policy_id, product;'
      ],
      answer: 1,
      explanation: 'In a DATA step statement, SAS separates variable names with SPACES, never commas.'
    },
    {
      id: 'q5',
      module: 'Module 5',
      question: 'How do you sort work.claims by product ascending, and claim_amount highest-to-lowest?',
      options: [
        'BY product claim_amount DESCENDING;',
        'BY product DESCENDING claim_amount;',
        'SORT BY product, claim_amount DESC;',
        'ORDER BY product DESC claim_amount;'
      ],
      answer: 1,
      explanation: 'In PROC SORT, the keyword DESCENDING always goes immediately BEFORE the variable it modifies.'
    },
    {
      id: 'q6',
      module: 'Module 7',
      question: 'Which procedure is best for counting how many policies belong to each product category (Motor, Home, Pet, Travel)?',
      options: ['PROC FREQ', 'PROC SORT', 'PROC PRINT', 'DATA step'],
      answer: 0,
      explanation: 'PROC FREQ is built specifically for categorical counts, percentages, and 2-way cross-tabs.'
    },
    {
      id: 'q7',
      module: 'Module 8',
      question: 'What MUST you do before running: DATA out; MERGE customers(IN=a) claims(IN=b); BY customer_id; IF a; RUN; ?',
      options: [
        'Run PROC PRINT on both datasets',
        'Run PROC SORT by customer_id on BOTH datasets',
        'Convert customer_id to numeric',
        'End the DATA step with QUIT;'
      ],
      answer: 1,
      explanation: 'DATA step MERGE ... BY requires BOTH input datasets to be sorted by the BY variable first.'
    },
    {
      id: 'q8',
      module: 'Module 8',
      question: 'In MERGE customers(IN=a) claims(IN=b); BY customer_id; which IF statement finds ONLY customers who have ZERO claims?',
      options: ['IF a;', 'IF a AND b;', 'IF a AND NOT b;', 'IF b;'],
      answer: 2,
      explanation: 'IF a AND NOT b; keeps rows present in customers (a=1) and absent from claims (b=0) — an anti-join.'
    },
    {
      id: 'q9',
      module: 'Module 9',
      question: 'What keyword properly terminates a PROC SQL block?',
      options: ['END;', 'STOP;', 'RUN;', 'QUIT;'],
      answer: 3,
      explanation: 'PROC SQL stays active across multiple queries until you explicitly close it with QUIT;.'
    },
    {
      id: 'q10',
      module: 'Module 10',
      question: 'In PROC REPORT, which statement adds a grand total row at the bottom of the report?',
      options: [
        'SUM ALL;',
        'RBREAK AFTER / SUMMARIZE;',
        'TOTAL ROW;',
        'GROUP BY TOTAL;'
      ],
      answer: 1,
      explanation: 'RBREAK AFTER / SUMMARIZE; instructs PROC REPORT to print a grand summary row after all groups.'
    }
  ];

  // ---- Playground Starter Templates ----
  window.SASLearn.PLAYGROUND_TEMPLATES = [
    {
      name: 'Filter Large Claims',
      code: `/* Filter claims above £1,000 and compute net payout */\nDATA work.large_claims;\n    SET work.claims;\n    WHERE claim_amount > 1000;\n    net_claim = claim_amount - excess;\nRUN;\n\nPROC PRINT DATA=work.large_claims NOOBS;\n    VAR claim_id product claim_amount excess net_claim;\n    SUM claim_amount net_claim;\n    FORMAT claim_amount excess net_claim gbp12.2;\nRUN;`
    },
    {
      name: 'Left Merge Customers + Claims',
      code: `/* Sort both tables first, then LEFT JOIN */\nPROC SORT DATA=work.customers OUT=work.c_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.cl_s; BY customer_id; RUN;\n\nDATA work.cust_claims;\n    MERGE work.c_s(IN=a) work.cl_s(IN=b);\n    BY customer_id;\n    IF a;\n    KEEP customer_id full_name region claim_id product claim_amount;\nRUN;`
    },
    {
      name: 'PROC MEANS + PROC FREQ',
      code: `/* Summarise claims by product & cross-tab policy status */\nPROC MEANS DATA=work.claims N SUM MEAN MAX;\n    CLASS product;\n    VAR claim_amount;\nRUN;\n\nPROC FREQ DATA=work.policies;\n    TABLES product * status;\nRUN;`
    },
    {
      name: 'PROC SQL Join & KPIs',
      code: `/* Join customers & claims and rank regions by total claims */\nPROC SQL;\n    CREATE TABLE work.region_kpis AS\n    SELECT a.region,\n           COUNT(b.claim_id) AS claim_count,\n           SUM(b.claim_amount) AS total_claims,\n           AVG(b.claim_amount) AS avg_claim\n    FROM work.customers AS a\n    LEFT JOIN work.claims AS b\n      ON a.customer_id = b.customer_id\n    GROUP BY a.region\n    ORDER BY total_claims DESC;\nQUIT;`
    },
    {
      name: 'Executive PROC REPORT',
      code: `TITLE 'UK Insurance Claims — Executive Summary';\nPROC REPORT DATA=work.claims;\n    COLUMN product claim_amount excess;\n    DEFINE product      / GROUP 'Product Line';\n    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';\n    DEFINE excess       / ANALYSIS SUM FORMAT=gbp12.2 'Total Excess';\n    RBREAK AFTER / SUMMARIZE;\nRUN;`
    }
  ];
})();

/* ============================================================================
   Learn SAS in 3 Hours — 10 Interactive Beginner Insurance Practice Exercises
   Namespace: window.SASLearn.EXERCISES
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};

  window.SASLearn.EXERCISES = [
    {
      id: 'ex1',
      number: 1,
      title: 'Filter All Claims Greater Than £1,000',
      moduleRef: 'Module 4 & 6',
      dataset: 'claims',
      question: 'Create a new dataset called work.large_claims from work.claims containing ONLY claims where claim_amount is strictly greater than 1000.',
      starter: `DATA work.large_claims;\n    SET work.claims;\n    /* Write your filter below */\n    \nRUN;`,
      hint: 'Use WHERE claim_amount > 1000; (or IF claim_amount > 1000;). Note: missing values (.) are smaller than 1000 so they are automatically excluded.',
      solution: `DATA work.large_claims;\n    SET work.claims;\n    WHERE claim_amount > 1000;\nRUN;`,
      explanation: 'WHERE claim_amount > 1000; filters rows as SAS reads work.claims. Out of 12 claims, exactly 6 exceed £1,000 (CLM01, CLM03, CLM05, CLM07, CLM09, CLM11).',
      validate: (res) => {
        const ds = res.datasets.large_claims;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.large_claims without SAS errors.' };
        if (ds.rows.length === 6 && ds.rows.every(r => r.claim_amount > 1000)) {
          return { pass: true, msg: 'Correct! 6 claims over £1,000 captured in work.large_claims.' };
        }
        return { pass: false, msg: `Expected 6 rows with claim_amount > 1000, got ${ds.rows.length}.` };
      }
    },
    {
      id: 'ex2',
      number: 2,
      title: 'Create New Variables (Net Claim & Severity Band)',
      moduleRef: 'Module 4',
      dataset: 'claims',
      question: 'From work.claims, create work.claims_banded with two new variables: net_claim = claim_amount - excess, and severity_band set to "High" if claim_amount > 2000 else "Standard".',
      starter: `DATA work.claims_banded;\n    SET work.claims;\n    /* 1. Compute net_claim */\n    \n    /* 2. Assign severity_band */\n    \nRUN;`,
      hint: 'Write net_claim = claim_amount - excess; followed by IF claim_amount > 2000 THEN severity_band = \'High\'; ELSE severity_band = \'Standard\';',
      solution: `DATA work.claims_banded;\n    SET work.claims;\n    LENGTH severity_band $ 10;\n    net_claim = claim_amount - excess;\n    IF claim_amount > 2000 THEN severity_band = 'High';\n    ELSE severity_band = 'Standard';\nRUN;`,
      explanation: 'Assignments create new numeric columns in the PDV, and IF-THEN-ELSE derives categorical bands. Declaring LENGTH severity_band $ 10; prevents SAS from truncating "Standard" to 4 characters.',
      validate: (res) => {
        const ds = res.datasets.claims_banded;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.claims_banded without errors.' };
        const c1 = ds.rows.find(r => r.claim_id === 'CLM01');
        const c2 = ds.rows.find(r => r.claim_id === 'CLM02');
        if (c1 && c1.net_claim === 2200 && c1.severity_band === 'High' && c2 && c2.net_claim === 380 && c2.severity_band === 'Standard') {
          return { pass: true, msg: 'Spot on! Both net_claim and severity_band are calculated accurately.' };
        }
        return { pass: false, msg: 'Check net_claim = claim_amount - excess and severity_band ("High" when > 2000 else "Standard").' };
      }
    },
    {
      id: 'ex3',
      number: 3,
      title: 'Sort Claims by Policyholder & Highest Amount',
      moduleRef: 'Module 5',
      dataset: 'claims',
      question: 'Sort work.claims into work.claims_sorted by customer_id ascending, and within each customer by claim_amount DESCENDING.',
      starter: `PROC SORT DATA=work.claims OUT=work.claims_sorted;\n    /* Add your BY statement */\n    \nRUN;`,
      hint: 'Remember DESCENDING goes BEFORE the variable name: BY customer_id DESCENDING claim_amount;',
      solution: `PROC SORT DATA=work.claims OUT=work.claims_sorted;\n    BY customer_id DESCENDING claim_amount;\nRUN;`,
      explanation: 'In PROC SORT, DESCENDING applies only to the variable immediately following it. Here C001 appears first with their largest claim (£2,450) at the top.',
      validate: (res) => {
        const ds = res.datasets.claims_sorted;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.claims_sorted using PROC SORT.' };
        const r0 = ds.rows[0], r1 = ds.rows[1], r2 = ds.rows[2];
        if (r0 && r0.customer_id === 'C001' && r0.claim_amount === 2450 && r1.claim_amount === 920 && r2.claim_amount === 410) {
          return { pass: true, msg: 'Perfect! C001\'s claims are ordered £2,450 → £920 → £410.' };
        }
        return { pass: false, msg: 'Check BY customer_id DESCENDING claim_amount; — C001\'s £2,450 claim should be row 1.' };
      }
    },
    {
      id: 'ex4',
      number: 4,
      title: 'Count Policies by Product',
      moduleRef: 'Module 7',
      dataset: 'policies',
      question: 'Use PROC FREQ on work.policies to count how many policies exist for each product.',
      starter: `PROC FREQ DATA=work.policies;\n    /* Add TABLES statement */\n    \nRUN;`,
      hint: 'Use TABLES product;',
      solution: `PROC FREQ DATA=work.policies;\n    TABLES product;\nRUN;`,
      explanation: 'PROC FREQ produces a frequency distribution showing Motor (5), Home (3), Pet (2), and Travel (2) along with percentages and cumulative totals.',
      validate: (res) => {
        if (!res.ok || res.outputs.length === 0) return { pass: false, msg: 'Run PROC FREQ to produce a frequency table.' };
        const rpt = res.outputs[0];
        if (rpt.columns.includes('product') && rpt.columns.includes('Frequency') && rpt.rows.length === 4) {
          return { pass: true, msg: 'Great! Motor has 5 policies (41.67%), Home 3, Pet 2, Travel 2.' };
        }
        return { pass: false, msg: 'Use PROC FREQ DATA=work.policies; TABLES product; RUN;' };
      }
    },
    {
      id: 'ex5',
      number: 5,
      title: 'Merge Customer and Claims Tables (Left Join)',
      moduleRef: 'Module 8',
      dataset: 'customers',
      question: 'Sort work.customers and work.claims by customer_id, then MERGE them into work.customer_claims keeping ALL customers (Left Join using IN=a and IF a;).',
      starter: `PROC SORT DATA=work.customers OUT=work.cust_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.clm_s;  BY customer_id; RUN;\n\nDATA work.customer_claims;\n    /* MERGE with IN= flags and BY customer_id */\n    \nRUN;`,
      hint: 'MERGE work.cust_s(IN=a) work.clm_s(IN=b); BY customer_id; IF a;',
      solution: `PROC SORT DATA=work.customers OUT=work.cust_s; BY customer_id; RUN;\nPROC SORT DATA=work.claims    OUT=work.clm_s;  BY customer_id; RUN;\n\nDATA work.customer_claims;\n    MERGE work.cust_s(IN=a) work.clm_s(IN=b);\n    BY customer_id;\n    IF a;\nRUN;`,
      explanation: 'Sorting both tables first satisfies SAS\'s sequential zipper-merge requirement. IF a; keeps all 10 customers — producing 15 rows (12 matched claims + 3 claim-free customers C006, C008, C010).',
      validate: (res) => {
        const ds = res.datasets.customer_claims;
        if (!res.ok || !ds) return { pass: false, msg: 'Check the SAS Log — ensure both tables are sorted and work.customer_claims is created.' };
        const hasC006 = ds.rows.some(r => r.customer_id === 'C006');
        if (ds.rows.length === 15 && hasC006) {
          return { pass: true, msg: 'Excellent! All 15 rows of the Customer LEFT JOIN Claims table are ready.' };
        }
        return { pass: false, msg: `Expected 15 rows (Left Join keeping all customers), got ${ds.rows.length}.` };
      }
    },
    {
      id: 'ex6',
      number: 6,
      title: 'Keep & Rename Policy Columns',
      moduleRef: 'Module 4',
      dataset: 'policies',
      question: 'From work.policies, create work.policy_rates keeping ONLY policy_id, product, annual_premium, and exposure, and rename annual_premium to premium_gbp.',
      starter: `DATA work.policy_rates;\n    SET work.policies;\n    /* KEEP 4 columns and RENAME annual_premium */\n    \nRUN;`,
      hint: 'KEEP policy_id product annual_premium exposure; and RENAME annual_premium = premium_gbp;',
      solution: `DATA work.policy_rates;\n    SET work.policies;\n    KEEP policy_id product annual_premium exposure;\n    RENAME annual_premium = premium_gbp;\nRUN;`,
      explanation: 'KEEP narrows the dataset to just the 4 needed columns (space-separated, no commas!), and RENAME updates annual_premium to premium_gbp when writing the output table.',
      validate: (res) => {
        const ds = res.datasets.policy_rates;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.policy_rates without errors.' };
        const cols = ds.columns.map(c => c.name);
        if (cols.length === 4 && cols.includes('policy_id') && cols.includes('product') && cols.includes('premium_gbp') && cols.includes('exposure')) {
          return { pass: true, msg: 'Clean! work.policy_rates has the exact 4 columns with premium_gbp renamed.' };
        }
        return { pass: false, msg: `Expected [policy_id, product, premium_gbp, exposure], got [${cols.join(', ')}].` };
      }
    },
    {
      id: 'ex7',
      number: 7,
      title: 'Filter Motor & Home Claims (£500 to £5,000)',
      moduleRef: 'Module 6',
      dataset: 'claims',
      question: 'Create work.core_claims from work.claims containing ONLY Motor or Home claims where claim_amount is BETWEEN 500 AND 5000.',
      starter: `DATA work.core_claims;\n    SET work.claims;\n    /* Use IN and BETWEEN */\n    \nRUN;`,
      hint: "WHERE product IN ('Motor', 'Home') AND claim_amount BETWEEN 500 AND 5000;",
      solution: `DATA work.core_claims;\n    SET work.claims;\n    WHERE product IN ('Motor', 'Home')\n      AND claim_amount BETWEEN 500 AND 5000;\nRUN;`,
      explanation: 'Combining IN and BETWEEN creates crystal-clear, readable filters and safely excludes missing values (.) and outliers above £5,000.',
      validate: (res) => {
        const ds = res.datasets.core_claims;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.core_claims without errors.' };
        if (ds.rows.length === 7 && ds.rows.every(r => ['Motor', 'Home'].includes(r.product) && r.claim_amount >= 500 && r.claim_amount <= 5000)) {
          return { pass: true, msg: 'Nailed it! All 7 Motor/Home claims in the £500–£5,000 band extracted.' };
        }
        return { pass: false, msg: `Expected 7 rows, got ${ds.rows.length}.` };
      }
    },
    {
      id: 'ex8',
      number: 8,
      title: 'Summarise Claims by Product (PROC MEANS)',
      moduleRef: 'Module 7',
      dataset: 'claims',
      question: 'Use PROC MEANS on work.claims to calculate N, SUM, and MEAN of claim_amount grouped by product.',
      starter: `PROC MEANS DATA=work.claims N SUM MEAN;\n    /* Group by product, analyse claim_amount */\n    \nRUN;`,
      hint: 'Add CLASS product; and VAR claim_amount;',
      solution: `PROC MEANS DATA=work.claims N SUM MEAN;\n    CLASS product;\n    VAR claim_amount;\nRUN;`,
      explanation: 'CLASS product; splits work.claims into groups (like GROUP BY) and VAR claim_amount; calculates N, SUM, and MEAN for each product.',
      validate: (res) => {
        if (!res.ok || res.outputs.length === 0) return { pass: false, msg: 'Run PROC MEANS to produce a summary output.' };
        const rpt = res.outputs[0];
        if (rpt.columns.includes('product') && rpt.columns.includes('sum') && rpt.columns.includes('mean') && rpt.rows.length === 4) {
          return { pass: true, msg: 'Great! You summarised all 4 products cleanly in 4 lines of SAS.' };
        }
        return { pass: false, msg: 'Include CLASS product; and VAR claim_amount; with N SUM MEAN.' };
      }
    },
    {
      id: 'ex9',
      number: 9,
      title: 'Group & Rank Claims Using PROC SQL',
      moduleRef: 'Module 9',
      dataset: 'claims',
      question: 'Using PROC SQL, create work.sql_product_claims from work.claims with product, COUNT(*) AS claim_count, SUM(claim_amount) AS total_claims, and AVG(claim_amount) AS avg_claim, grouped by product and ordered by total_claims DESC.',
      starter: `PROC SQL;\n    CREATE TABLE work.sql_product_claims AS\n    SELECT product,\n           COUNT(*) AS claim_count,\n           SUM(claim_amount) AS total_claims,\n           AVG(claim_amount) AS avg_claim\n    FROM work.claims\n    /* Add GROUP BY and ORDER BY */\n    ;\nQUIT;`,
      hint: 'Add GROUP BY product and ORDER BY total_claims DESC before the semicolon.',
      solution: `PROC SQL;\n    CREATE TABLE work.sql_product_claims AS\n    SELECT product,\n           COUNT(*) AS claim_count,\n           SUM(claim_amount) AS total_claims,\n           AVG(claim_amount) AS avg_claim\n    FROM work.claims\n    GROUP BY product\n    ORDER BY total_claims DESC;\nQUIT;`,
      explanation: 'PROC SQL lets you aggregate and sort in a single step — no PROC SORT needed! Remember to end PROC SQL with QUIT;.',
      validate: (res) => {
        const ds = res.datasets.sql_product_claims;
        if (!res.ok || !ds) return { pass: false, msg: 'Create work.sql_product_claims using PROC SQL.' };
        if (ds.rows.length === 4 && ds.rows[0].product === 'Motor' && ds.rows[0].total_claims === 12610) {
          return { pass: true, msg: 'Spot on! Motor leads (£12,610), followed by Home (£6,470), Pet (£490), Travel (£340).' };
        }
        return { pass: false, msg: 'Check GROUP BY product and ORDER BY total_claims DESC.' };
      }
    },
    {
      id: 'ex10',
      number: 10,
      title: 'Build an Executive Summary Report (PROC REPORT)',
      moduleRef: 'Module 10',
      dataset: 'claims',
      question: 'Use PROC REPORT on work.claims to show total claim_amount and total excess grouped by product, formatted with gbp12.2, including a grand total row (RBREAK AFTER / SUMMARIZE;).',
      starter: `TITLE 'Executive Claims Report by Product';\nPROC REPORT DATA=work.claims;\n    COLUMN product claim_amount excess;\n    DEFINE product      / GROUP 'Product';\n    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';\n    DEFINE excess       / ANALYSIS SUM FORMAT=gbp12.2 'Total Excess';\n    /* Add grand total row */\n    \nRUN;`,
      hint: 'Add RBREAK AFTER / SUMMARIZE; right before RUN;.',
      solution: `TITLE 'Executive Claims Report by Product';\nPROC REPORT DATA=work.claims;\n    COLUMN product claim_amount excess;\n    DEFINE product      / GROUP 'Product';\n    DEFINE claim_amount / ANALYSIS SUM FORMAT=gbp12.2 'Total Claims';\n    DEFINE excess       / ANALYSIS SUM FORMAT=gbp12.2 'Total Excess';\n    RBREAK AFTER / SUMMARIZE;\nRUN;`,
      explanation: 'PROC REPORT collapses rows by GROUP variables, sums ANALYSIS variables, applies currency formatting, and appends a clean grand total row with RBREAK AFTER / SUMMARIZE;.',
      validate: (res) => {
        if (!res.ok || res.outputs.length === 0) return { pass: false, msg: 'Run PROC REPORT to generate the report.' };
        const rpt = res.outputs[0];
        if (rpt.rows.length === 4 && rpt.summaryRow) {
          return { pass: true, msg: 'Bravo! Executive report complete with £19,910.00 total claims and £2,550.00 total excess.' };
        }
        return { pass: false, msg: 'Make sure RBREAK AFTER / SUMMARIZE; is included so the grand total row appears.' };
      }
    }
  ];
})();

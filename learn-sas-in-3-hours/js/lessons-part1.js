/* ============================================================================
   Learn SAS in 3 Hours — Curriculum Part 1 (Modules 1–5, 80 mins)
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};
  window.SASLearn.MODULES = window.SASLearn.MODULES || [];

  const PART1 = [
    // =========================================================================
    // MODULE 1: WHAT IS SAS? (10 mins)
    // =========================================================================
    {
      id: 'm1',
      number: 1,
      title: 'What is SAS?',
      duration: 10,
      tagline: 'Why SAS exists, how companies use it, and how SAS thinks about data.',
      concepts: [
        {
          id: 'm1-c1',
          title: 'Why SAS Exists & How It Thinks',
          what: 'SAS (Statistical Analysis System) is a table-focused programming language built to clean, join, summarise, and audit millions of rows of data reliably.',
          why: 'Excel slows down and breaks around 1 million rows and has no audit trail. Regulated industries (insurance, banking, pharma, government) need repeatable, auditable scripts that process huge tables identically every month.',
          when: 'Use SAS whenever you are transforming policy/claims tables, building pricing/reserving datasets, or generating monthly regulatory reports.',
          intuition: 'Think of SAS as an automated, supercharged Excel where every click is written down as a readable recipe. Instead of dragging formulas down 500,000 rows, you write 5 lines of SAS and hit Run.',
          diagram: 'workflow',
          syntax: `/* Your first SAS program — copy & inspect a claims table */
DATA work.motor_claims;
    SET work.claims;
    WHERE product = 'Motor';
RUN;

PROC PRINT DATA=work.motor_claims;
RUN;`,
          mistakes: [
            'Forgetting the semicolon (;) at the end of a statement — every SAS statement MUST end with ;',
            'Trying to edit a dataset "in place" without realizing SAS prefers reading an input table and writing a clean new output table.'
          ],
          realWorld: 'An actuarial analyst at a UK insurer runs a 40-line SAS script on the 1st of every month to pull 2.4 million Motor policies, attach claims, compute loss ratios, and produce the board pack in 90 seconds.',
          practice: {
            id: 'm1-p1',
            prompt: 'Run your very first SAS program! Create a dataset called work.home_claims from work.claims containing only Home claims (product = \'Home\').',
            starter: `DATA work.home_claims;\n    SET work.claims;\n    WHERE product = '___';\nRUN;`,
            hint: "Replace '___' with 'Home' (exact capitalization matters in SAS!).",
            solution: `DATA work.home_claims;\n    SET work.claims;\n    WHERE product = 'Home';\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.home_claims;
              if (!res.ok) return { pass: false, msg: 'Check your SAS Log for errors (did you keep the semicolon?).' };
              if (!ds) return { pass: false, msg: 'Create the dataset named work.home_claims.' };
              if (ds.rows.length === 3 && ds.rows.every(r => r.product === 'Home')) {
                return { pass: true, msg: 'Spot on! You just created work.home_claims with all 3 Home claims.' };
              }
              return { pass: false, msg: `Expected 3 Home claims, but got ${ds.rows.length} rows. Check your WHERE condition ('Home' is case-sensitive).` };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 2: UNDERSTANDING SAS DATASETS (15 mins)
    // =========================================================================
    {
      id: 'm2',
      number: 2,
      title: 'Understanding SAS Datasets',
      duration: 15,
      tagline: 'Rows (Observations), Columns (Variables), Types, Missing Values, and Libraries.',
      concepts: [
        {
          id: 'm2-c1',
          title: 'Observations, Variables, Types & Libraries',
          what: 'A SAS dataset is a rectangular table made of Observations (rows) and Variables (columns). Every variable is either Numeric or Character.',
          why: 'SAS uses its own vocabulary in logs and error messages ("12 observations read", "Variable X is uninitialized"). Knowing these 5 words makes every SAS Log crystal clear.',
          when: 'Every single time you inspect a table, filter a column, or check for missing values.',
          intuition: 'Think of a SAS dataset as a single Excel worksheet. Rows = Observations. Columns = Variables. WORK is your temporary scratchpad desk; a LIBNAME is a permanent filing cabinet folder.',
          diagram: 'anatomy',
          syntax: `/* Permanent vs Temporary Libraries */
LIBNAME actuary '/data/insurance/2025';  /* Permanent folder */

DATA work.temp_copy;        /* Temporary — deleted when session ends */
    SET work.claims;        /* Reading from WORK library */
RUN;

/* Checking missing values */
/* Numeric missing is a dot (.)  |  Character missing is blank ('') */
WHERE claim_amount IS NOT MISSING;`,
          mistakes: [
            'Writing claim_amount = "" instead of claim_amount = . for a numeric variable.',
            'Forgetting that WORK datasets disappear when you close SAS — save final outputs to a permanent library.'
          ],
          realWorld: 'In work.claims, CLM10 is an Open pet claim whose final payout is not yet known, so claim_amount is stored as a dot (.).',
          practice: {
            id: 'm2-p1',
            prompt: 'Inspect work.claims and create work.known_claims that keeps ONLY rows where claim_amount is NOT missing (exclude CLM10).',
            starter: `DATA work.known_claims;\n    SET work.claims;\n    /* Filter out missing claim_amount */\n    WHERE claim_amount IS NOT ___;\nRUN;`,
            hint: 'Use WHERE claim_amount IS NOT MISSING; (or WHERE claim_amount > .;).',
            solution: `DATA work.known_claims;\n    SET work.claims;\n    WHERE claim_amount IS NOT MISSING;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.known_claims;
              if (!res.ok || !ds) return { pass: false, msg: 'Make sure work.known_claims is created without errors.' };
              if (ds.rows.length === 11 && ds.rows.every(r => r.claim_amount !== null)) {
                return { pass: true, msg: 'Excellent! 11 observations kept and the missing claim (CLM10) is cleanly excluded.' };
              }
              return { pass: false, msg: `Expected 11 non-missing rows, got ${ds.rows.length}.` };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 3: THE SAS PROGRAM STRUCTURE (15 mins)
    // =========================================================================
    {
      id: 'm3',
      number: 3,
      title: 'The SAS Program Structure',
      duration: 15,
      tagline: 'DATA Steps build tables. PROC Steps analyse them. Every statement ends with ;',
      concepts: [
        {
          id: 'm3-c1',
          title: 'DATA Step vs PROC Step & The SAS Log',
          what: 'Almost every SAS program is a sequence of two building blocks: DATA steps (to create/modify datasets) and PROC steps (to sort, summarise, or report on datasets).',
          why: 'Separating "data preparation" (DATA) from "analysis/reporting" (PROC) makes SAS programs easy to read, debug, and audit.',
          when: 'Always! Start with a DATA step to shape your table, then pass that table into one or more PROC steps.',
          intuition: 'DATA step = kitchen prep (chopping, mixing, filtering ingredients). PROC step = appliances (oven, blender, plating) that act on the prepared dish.',
          beforeAfter: {
            beforeTitle: 'Raw Program Blueprint',
            beforeCols: ['Step', 'Keyword', 'Ends With', 'Purpose'],
            beforeRows: [
              { Step: '1', Keyword: 'DATA ...;', 'Ends With': 'RUN;', Purpose: 'Create or modify a dataset' },
              { Step: '2', Keyword: 'PROC SORT / MEANS / PRINT', 'Ends With': 'RUN;', Purpose: 'Sort, summarise, or display' },
              { Step: '3', Keyword: 'PROC SQL;', 'Ends With': 'QUIT;', Purpose: 'SQL queries & joins' }
            ],
            afterTitle: 'Reading the SAS Log',
            afterCols: ['Log Prefix', 'Meaning', 'Action'],
            afterRows: [
              { 'Log Prefix': 'NOTE:', Meaning: 'Normal status & row counts', Action: 'Verify row counts!' },
              { 'Log Prefix': 'WARNING:', Meaning: 'Ran, but something looks risky', Action: 'Read & fix' },
              { 'Log Prefix': 'ERROR:', Meaning: 'Step stopped / failed', Action: 'Fix syntax & re-run' }
            ]
          },
          syntax: `/* Step 1: DATA step creates a clean dataset */
DATA work.active_policies;
    SET work.policies;
    WHERE status = 'Active';
RUN;

/* Step 2: PROC step prints the first 5 rows */
PROC PRINT DATA=work.active_policies(OBS=5);
RUN;`,
          mistakes: [
            'Missing a semicolon (;) — this causes SAS to merge two lines into one and throw a confusing syntax error.',
            'Ignoring the SAS Log — always check "NOTE: The data set WORK.X has N observations" to confirm you didn\'t accidentally drop all rows!'
          ],
          realWorld: 'Before sending numbers to underwriters, analysts always combine a DATA step (filter active policies) with PROC PRINT(OBS=10) to visually spot-check the output.',
          practice: {
            id: 'm3-p1',
            prompt: 'Fix the two-step SAS program below: create work.active_pol from work.policies where status = \'Active\', then print it with PROC PRINT.',
            starter: `DATA work.active_pol;\n    SET work.policies;\n    WHERE status = 'Active';\nRUN;\n\nPROC ___ DATA=work.active_pol;\nRUN;`,
            hint: 'Replace ___ with PRINT to display the dataset.',
            solution: `DATA work.active_pol;\n    SET work.policies;\n    WHERE status = 'Active';\nRUN;\n\nPROC PRINT DATA=work.active_pol;\nRUN;`,
            validate: (res) => {
              if (!res.ok) return { pass: false, msg: 'Check the SAS Log for syntax errors.' };
              const ds = res.datasets.active_pol;
              if (!ds || ds.rows.length !== 10) return { pass: false, msg: 'work.active_pol should have 10 Active policies.' };
              if (res.outputs.length === 0) return { pass: false, msg: 'Add PROC PRINT DATA=work.active_pol; RUN; to produce report output.' };
              return { pass: true, msg: 'Nice! You ran a complete DATA → PROC pipeline and printed all 10 active policies.' };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 4: DATA STEP ESSENTIALS (30 mins) — Practice after EVERY concept!
    // =========================================================================
    {
      id: 'm4',
      number: 4,
      title: 'DATA Step Essentials',
      duration: 30,
      tagline: 'Master SET, KEEP, DROP, RENAME, creating new variables, IF, and WHERE.',
      concepts: [
        {
          id: 'm4-c1',
          title: '4.1 Creating Datasets & The SET Statement',
          what: 'DATA names the output table you are creating. SET tells SAS which existing table(s) to read from. You can also type tiny test tables inline using INPUT and DATALINES.',
          why: '95% of your daily SAS work starts with reading an existing table via SET (or stacking two monthly tables via SET jan feb;) to build a new table.',
          when: 'Every time you transform a dataset or combine two tables with the same columns vertically.',
          intuition: 'SET is like File → Save As in Excel, or pasting February\'s rows right underneath January\'s rows.',
          diagram: 'pdv',
          syntax: `/* Copy an existing dataset */
DATA work.claims_copy;
    SET work.claims;
RUN;

/* Or create a tiny dataset from scratch */
DATA work.mini_rates;
    INPUT product $ base_rate;
    DATALINES;
Motor 650
Home 420
Pet 280
;
RUN;`,
          mistakes: [
            'Writing DATA work.claims; SET work.claims; when testing — if your code has a logic bug, you just overwrote your original input table! Always use a new output name while developing.'
          ],
          realWorld: 'Actuaries stack quarterly claims extracts (SET q1_claims q2_claims q3_claims q4_claims;) into one annual dataset in 3 lines.',
          practice: {
            id: 'm4-p1',
            prompt: 'Create a tiny dataset called work.test_products using INPUT and DATALINES with 2 rows: Motor 700 and Home 450.',
            starter: `DATA work.test_products;\n    INPUT product $ avg_prem;\n    DATALINES;\nMotor 700\nHome 450\n;\nRUN;`,
            hint: 'Run the starter code directly or customize the values — make sure product has $ (character) and avg_prem is numeric!',
            solution: `DATA work.test_products;\n    INPUT product $ avg_prem;\n    DATALINES;\nMotor 700\nHome 450\n;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.test_products;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.test_products with INPUT and DATALINES.' };
              if (ds.rows.length >= 2 && ds.columns.length === 2) {
                return { pass: true, msg: `Great! You created work.test_products with ${ds.rows.length} observations from scratch.` };
              }
              return { pass: false, msg: 'Expected at least 2 rows and 2 columns.' };
            }
          }
        },
        {
          id: 'm4-c2',
          title: '4.2 KEEP, DROP & RENAME Columns',
          what: 'KEEP selects only the columns you want. DROP removes columns you don\'t want. RENAME changes column names (RENAME old=new;).',
          why: 'Real insurance tables have 150+ columns. Keeping only the 5 columns you need makes your tables faster, cleaner, and easier to read.',
          when: 'Use KEEP when you want a few columns out of many; use DROP when you want almost all columns except 1–2.',
          intuition: 'KEEP = hide all Excel columns except the ones you highlight. DROP = right-click → Delete column. RENAME = edit the column header.',
          beforeAfter: {
            beforeTitle: 'work.policies (8 cols)',
            beforeCols: ['policy_id', 'product', 'annual_premium', 'excess', 'status'],
            beforeRows: [
              { policy_id: 'P1001', product: 'Motor', annual_premium: 780, excess: 250, status: 'Active' },
              { policy_id: 'P1002', product: 'Home', annual_premium: 420, excess: 150, status: 'Active' }
            ],
            afterTitle: 'work.pol_slim (3 cols, renamed)',
            afterCols: ['policy_id', 'product', 'premium_gbp'],
            afterRows: [
              { policy_id: 'P1001', product: 'Motor', premium_gbp: 780 },
              { policy_id: 'P1002', product: 'Home', premium_gbp: 420 }
            ]
          },
          syntax: `DATA work.pol_slim;
    SET work.policies;
    KEEP policy_id product annual_premium;
    RENAME annual_premium = premium_gbp;
RUN;`,
          mistakes: [
            'Putting commas between column names in KEEP/DROP! SAS uses SPACES, not commas: KEEP policy_id product; (NOT KEEP policy_id, product;).',
            'Using the NEW renamed variable name inside the same DATA step — RENAME happens at output time, so reference the OLD name inside the step.'
          ],
          realWorld: 'Before sharing a claims file with an external broker, you DROP customer_name and KEEP only policy_id, product, and claim_amount.',
          practice: {
            id: 'm4-p2',
            prompt: 'From work.policies, create work.pol_clean keeping ONLY policy_id, product, and annual_premium, and rename annual_premium to premium_gbp.',
            starter: `DATA work.pol_clean;\n    SET work.policies;\n    KEEP ___;\n    RENAME annual_premium = ___;\nRUN;`,
            hint: 'KEEP policy_id product annual_premium; (space-separated!) and RENAME annual_premium = premium_gbp;',
            solution: `DATA work.pol_clean;\n    SET work.policies;\n    KEEP policy_id product annual_premium;\n    RENAME annual_premium = premium_gbp;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.pol_clean;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.pol_clean without errors.' };
              const names = ds.columns.map(c => c.name);
              if (names.length === 3 && names.includes('policy_id') && names.includes('product') && names.includes('premium_gbp')) {
                return { pass: true, msg: 'Clean! work.pol_clean has the exact 3 columns with premium_gbp renamed.' };
              }
              return { pass: false, msg: `Expected columns [policy_id, product, premium_gbp], got [${names.join(', ')}].` };
            }
          }
        },
        {
          id: 'm4-c3',
          title: '4.3 Creating New Variables & IF-THEN-ELSE',
          what: 'Create new numeric or character columns using simple assignment (=) and conditional IF-THEN-ELSE logic.',
          why: 'Actuarial and analytics work constantly derives new metrics: net_claim, loss_ratio, age_band, or high-value flags.',
          when: 'Inside a DATA step right after SET.',
          intuition: 'Exactly like adding a new formula column in Excel (e.g. =F2-G2 or =IF(F2>2000,"High","Standard")), except SAS automatically applies it to every row.',
          beforeAfter: {
            beforeTitle: 'work.claims',
            beforeCols: ['claim_id', 'claim_amount', 'excess'],
            beforeRows: [
              { claim_id: 'CLM01', claim_amount: 2450, excess: 250 },
              { claim_id: 'CLM02', claim_amount: 680, excess: 300 }
            ],
            afterTitle: 'work.claims_enriched',
            afterCols: ['claim_id', 'claim_amount', 'excess', 'net_claim', 'band'],
            afterRows: [
              { claim_id: 'CLM01', claim_amount: 2450, excess: 250, net_claim: 2200, band: 'High' },
              { claim_id: 'CLM02', claim_amount: 680, excess: 300, net_claim: 380, band: 'Standard' }
            ]
          },
          syntax: `DATA work.claims_enriched;
    SET work.claims;
    LENGTH band $ 10;                  /* Prevents text truncation! */
    net_claim = claim_amount - excess;
    IF claim_amount > 2000 THEN band = 'High';
    ELSE band = 'Standard';
RUN;`,
          mistakes: [
            'Forgetting LENGTH for a new character variable: if the first branch sets band = "High" (4 chars), real SAS truncates "Standard" to "Stan" unless you declare LENGTH band $ 10; first!',
            'Remember: arithmetic with a missing value (.) produces missing (.) — e.g. . - 100 = .'
          ],
          realWorld: 'Calculating net payout after policyholder excess (net_claim = claim_amount - excess) and flagging large losses (> £2,000) for senior claims handlers.',
          practice: {
            id: 'm4-p3',
            prompt: 'From work.claims, create work.claims_net with a new variable net_claim = claim_amount - excess and a variable is_large set to "Yes" if claim_amount > 1000 else "No".',
            starter: `DATA work.claims_net;\n    SET work.claims;\n    net_claim = ___;\n    IF claim_amount > 1000 THEN is_large = 'Yes';\n    ELSE is_large = 'No';\nRUN;`,
            hint: 'Set net_claim = claim_amount - excess;',
            solution: `DATA work.claims_net;\n    SET work.claims;\n    net_claim = claim_amount - excess;\n    IF claim_amount > 1000 THEN is_large = 'Yes';\n    ELSE is_large = 'No';\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.claims_net;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.claims_net without errors.' };
              const c1 = ds.rows.find(r => r.claim_id === 'CLM01');
              const c2 = ds.rows.find(r => r.claim_id === 'CLM02');
              if (c1 && c1.net_claim === 2200 && c1.is_large === 'Yes' && c2 && c2.net_claim === 380 && c2.is_large === 'No') {
                return { pass: true, msg: 'Awesome! net_claim and is_large are computed cleanly for every row.' };
              }
              return { pass: false, msg: 'Check your net_claim formula (claim_amount - excess) and IF-THEN-ELSE logic.' };
            }
          }
        },
        {
          id: 'm4-c4',
          title: '4.4 WHERE vs IF Inside a DATA Step',
          what: 'Both WHERE and subsetting IF filter rows, but WHERE runs BEFORE SAS reads rows into the DATA step, while IF runs AFTER new variables are calculated.',
          why: 'Using WHERE on a newly created variable causes an ERROR because that variable does not exist on the input file yet!',
          when: 'Use WHERE to filter existing input columns (faster, also works in PROCs). Use IF to filter on newly calculated variables or MERGE IN= flags.',
          intuition: 'WHERE is a bouncer at the front door checking IDs before anyone enters. IF is a manager inside the factory checking the finished product.',
          syntax: `DATA work.big_net_claims;
    SET work.claims;
    WHERE claim_status = 'Settled';    /* Existing column -> WHERE is fast! */
    net_claim = claim_amount - excess;
    IF net_claim > 1500;               /* New variable -> MUST use IF! */
RUN;`,
          mistakes: [
            'Writing WHERE net_claim > 1500; — SAS throws: ERROR: Variable net_claim is not on file.'
          ],
          realWorld: 'Filter to Settled claims at input time with WHERE, compute net_claim, then keep only net claims above £1,500 using IF.',
          practice: {
            id: 'm4-p4',
            prompt: 'Create work.big_net from work.claims: filter to claim_status = \'Settled\' using WHERE, compute net_claim = claim_amount - excess, then keep rows where net_claim > 1500 using IF.',
            starter: `DATA work.big_net;\n    SET work.claims;\n    WHERE claim_status = 'Settled';\n    net_claim = claim_amount - excess;\n    ___ net_claim > 1500;\nRUN;`,
            hint: 'Use IF net_claim > 1500; (not WHERE, because net_claim was just created!).',
            solution: `DATA work.big_net;\n    SET work.claims;\n    WHERE claim_status = 'Settled';\n    net_claim = claim_amount - excess;\n    IF net_claim > 1500;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.big_net;
              if (!res.ok || !ds) return { pass: false, msg: 'Check the SAS Log — did you use IF instead of WHERE for net_claim?' };
              if (ds.rows.length === 3 && ds.rows.every(r => r.claim_status === 'Settled' && r.net_claim > 1500)) {
                return { pass: true, msg: 'Nailed it! 3 settled claims have net_claim > £1,500 (CLM01, CLM03, CLM05).' };
              }
              return { pass: false, msg: `Expected 3 rows, got ${ds.rows.length}.` };
            }
          }
        }
      ]
    },

    // =========================================================================
    // MODULE 5: SORTING DATA (10 mins)
    // =========================================================================
    {
      id: 'm5',
      number: 5,
      title: 'Sorting Data',
      duration: 10,
      tagline: 'Order rows with PROC SORT, DESCENDING, multi-key BY, and NODUPKEY.',
      concepts: [
        {
          id: 'm5-c1',
          title: 'PROC SORT, DESCENDING & NODUPKEY',
          what: 'PROC SORT reorders observations in a dataset by one or more BY variables, and can optionally remove duplicate keys with NODUPKEY.',
          why: 'Sorting is both a reporting tool (largest claims first!) and a STRICT prerequisite before merging tables with DATA step MERGE ... BY.',
          when: 'Before every MERGE ... BY, before top-N inspection, or when deduplicating a customer/policy list.',
          intuition: 'Exactly like Excel\'s Sort & Remove Duplicates — except you can write OUT= to leave your original table untouched.',
          beforeAfter: {
            beforeTitle: 'work.claims (unsorted)',
            beforeCols: ['claim_id', 'product', 'claim_amount'],
            beforeRows: [
              { claim_id: 'CLM01', product: 'Motor', claim_amount: 2450 },
              { claim_id: 'CLM03', product: 'Home', claim_amount: 4200 },
              { claim_id: 'CLM02', product: 'Motor', claim_amount: 680 }
            ],
            afterTitle: 'BY product DESCENDING claim_amount',
            afterCols: ['claim_id', 'product', 'claim_amount'],
            afterRows: [
              { claim_id: 'CLM03', product: 'Home', claim_amount: 4200 },
              { claim_id: 'CLM01', product: 'Motor', claim_amount: 2450 },
              { claim_id: 'CLM02', product: 'Motor', claim_amount: 680 }
            ]
          },
          syntax: `/* Sort ascending by product, then highest claim first */
PROC SORT DATA=work.claims OUT=work.claims_sorted;
    BY product DESCENDING claim_amount;
RUN;

/* Deduplicate: keep 1 row per customer_id */
PROC SORT DATA=work.claims OUT=work.unique_claimants NODUPKEY;
    BY customer_id;
RUN;`,
          mistakes: [
            'Putting DESCENDING AFTER the variable name (wrong: BY claim_amount DESCENDING; — right: BY DESCENDING claim_amount;).',
            'Forgetting OUT= when you don\'t want to overwrite the original dataset.'
          ],
          realWorld: 'Sorting claims by DESCENDING claim_amount immediately surfaces your £6,100 and £4,200 large losses at the top of the table.',
          practice: {
            id: 'm5-p1',
            prompt: 'Sort work.claims into work.top_claims by DESCENDING claim_amount so the largest claim appears first.',
            starter: `PROC SORT DATA=work.claims OUT=work.top_claims;\n    BY ___ claim_amount;\nRUN;`,
            hint: 'Place DESCENDING right before claim_amount.',
            solution: `PROC SORT DATA=work.claims OUT=work.top_claims;\n    BY DESCENDING claim_amount;\nRUN;`,
            validate: (res) => {
              const ds = res.datasets.top_claims;
              if (!res.ok || !ds) return { pass: false, msg: 'Create work.top_claims using PROC SORT.' };
              if (ds.rows[0] && ds.rows[0].claim_id === 'CLM07' && ds.rows[0].claim_amount === 6100) {
                return { pass: true, msg: 'Perfect! CLM07 (£6,100) is now row 1 in work.top_claims.' };
              }
              return { pass: false, msg: 'The first row should be CLM07 (£6,100). Check BY DESCENDING claim_amount;' };
            }
          }
        }
      ]
    }
  ];

  window.SASLearn.MODULES = window.SASLearn.MODULES.concat(PART1);
})();

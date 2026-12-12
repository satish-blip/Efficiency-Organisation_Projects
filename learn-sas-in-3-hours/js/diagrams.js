/* ============================================================================
   Learn SAS in 3 Hours — Interactive Diagrams & Visual Simulators
   Namespace: window.SASLearn.Diagrams
   ============================================================================ */
(function () {
  window.SASLearn = window.SASLearn || {};

  function esc(str) {
    if (str === null || str === undefined) return '.';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---- 1. Interactive SAS Workflow Pipeline ----
  function renderWorkflowPipeline(container) {
    const stages = [
      {
        id: 'input',
        title: '1. INPUT DATA',
        subtitle: 'Raw Tables (WORK / LIBNAME)',
        color: '#38bdf8',
        analogy: 'Like opening an untouched Excel workbook from a shared drive.',
        example: 'work.claims (12 rows, 9 columns) — SAS never overwrites your source unless you tell it to.'
      },
      {
        id: 'data',
        title: '2. DATA STEP',
        subtitle: 'Clean • Filter • Derive • Merge',
        color: '#10b981',
        analogy: 'A factory conveyor belt that processes ONE row at a time.',
        example: 'DATA work.large_claims; SET work.claims; WHERE claim_amount > 1000; net_claim = claim_amount - excess; RUN;'
      },
      {
        id: 'proc',
        title: '3. PROC STEP',
        subtitle: 'Sort • Summarise • Report',
        color: '#a78bfa',
        analogy: 'Specialized power tools (PivotTable, Sort, Chart) that analyse a finished table.',
        example: 'PROC MEANS DATA=work.large_claims SUM MEAN; CLASS product; VAR net_claim; RUN;'
      },
      {
        id: 'output',
        title: '4. OUTPUT',
        subtitle: 'New Datasets, Reports & SAS Log',
        color: '#f59e0b',
        analogy: 'Your polished management summary + an audit trail (SAS Log) proving every row count.',
        example: 'Clean summary table by Motor/Home + green NOTE confirming 6 observations written.'
      }
    ];

    container.innerHTML = `
      <div class="diagram-card">
        <div class="diagram-header">
          <span class="diagram-badge">Interactive Flow</span>
          <span class="diagram-hint">Click any stage to inspect its intuition &amp; insurance example</span>
        </div>
        <div class="pipeline-flow">
          ${stages.map((s, idx) => `
            <button type="button" class="pipeline-node ${idx === 0 ? 'active' : ''}" data-stage="${s.id}" style="--stage-color:${s.color}">
              <div class="pipeline-node-title">${s.title}</div>
              <div class="pipeline-node-sub">${s.subtitle}</div>
            </button>
            ${idx < stages.length - 1 ? '<div class="pipeline-arrow">↓</div>' : ''}
          `).join('')}
        </div>
        <div class="pipeline-detail" id="pipeline-detail"></div>
      </div>
    `;

    const detailEl = container.querySelector('#pipeline-detail');
    function showStage(id) {
      const s = stages.find(x => x.id === id) || stages[0];
      container.querySelectorAll('.pipeline-node').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.stage === s.id);
      });
      detailEl.innerHTML = `
        <div class="pipeline-detail-grid">
          <div>
            <div class="detail-label">Mental Model</div>
            <p>${esc(s.analogy)}</p>
          </div>
          <div>
            <div class="detail-label">Insurance Example</div>
            <code>${esc(s.example)}</code>
          </div>
        </div>
      `;
    }
    container.querySelectorAll('.pipeline-node').forEach(btn => {
      btn.addEventListener('click', () => showStage(btn.dataset.stage));
    });
    showStage('input');
  }

  // ---- 2. Interactive PDV Factory Machine Simulator ----
  function renderPdvSimulator(container) {
    const sampleClaims = [
      { claim_id: 'CLM01', product: 'Motor', claim_amount: 2450, excess: 250 },
      { claim_id: 'CLM02', product: 'Motor', claim_amount: 680,  excess: 300 },
      { claim_id: 'CLM03', product: 'Home',  claim_amount: 4200, excess: 200 },
      { claim_id: 'CLM04', product: 'Pet',   claim_amount: 490,  excess: 100 },
      { claim_id: 'CLM05', product: 'Motor', claim_amount: 1850, excess: 250 }
    ];

    let step = -1; // -1 = not started, 0..4 = current row index, 5 = finished
    let outputRows = [];
    let timer = null;

    container.innerHTML = `
      <div class="diagram-card pdv-sim">
        <div class="diagram-header">
          <div>
            <span class="diagram-badge">Live Factory Simulator</span>
            <strong style="margin-left:8px;">Watch the DATA Step Process One Row at a Time</strong>
          </div>
          <div class="sim-controls">
            <button type="button" class="btn btn-primary btn-sm" data-act="step">Step Next Row →</button>
            <button type="button" class="btn btn-secondary btn-sm" data-act="play">Auto-Play</button>
            <button type="button" class="btn btn-ghost btn-sm" data-act="reset">Reset</button>
          </div>
        </div>
        <pre class="mini-code">DATA work.large_claims;
    SET work.claims;
    net_claim = claim_amount - excess;
    IF claim_amount > 1000;
RUN;</pre>
        <div class="pdv-grid">
          <div class="pdv-pane">
            <div class="pdv-pane-title">Input: work.claims</div>
            <table class="mini-table" data-role="in-table"></table>
          </div>
          <div class="pdv-pane pdv-workbench">
            <div class="pdv-pane-title">Factory Workbench (PDV)</div>
            <div data-role="pdv-box" class="pdv-box">Click <strong>Step Next Row</strong> to load Row 1 into the DATA step machine.</div>
          </div>
          <div class="pdv-pane">
            <div class="pdv-pane-title">Output: work.large_claims</div>
            <table class="mini-table" data-role="out-table"></table>
          </div>
        </div>
      </div>
    `;

    const inTable = container.querySelector('[data-role="in-table"]');
    const pdvBox = container.querySelector('[data-role="pdv-box"]');
    const outTable = container.querySelector('[data-role="out-table"]');

    function draw() {
      inTable.innerHTML = `
        <thead><tr><th>claim_id</th><th>product</th><th>claim_amount</th><th>excess</th></tr></thead>
        <tbody>
          ${sampleClaims.map((r, i) => `
            <tr class="${i === step ? 'row-active' : (i < step ? 'row-done' : '')}">
              <td>${r.claim_id}</td><td>${r.product}</td><td>£${r.claim_amount}</td><td>£${r.excess}</td>
            </tr>
          `).join('')}
        </tbody>
      `;

      if (step === -1) {
        pdvBox.innerHTML = `<div class="pdv-idle">Ready! SAS will read <strong>1 row at a time</strong>, compute <code>net_claim</code>, test <code>IF claim_amount &gt; 1000</code>, and either write or discard the row.</div>`;
      } else if (step < sampleClaims.length) {
        const r = sampleClaims[step];
        const net = r.claim_amount - r.excess;
        const pass = r.claim_amount > 1000;
        pdvBox.innerHTML = `
          <div class="pdv-step-tag">Processing Row ${step + 1} of ${sampleClaims.length}</div>
          <div class="pdv-slots">
            <div class="pdv-slot"><span>claim_id</span><strong>${r.claim_id}</strong></div>
            <div class="pdv-slot"><span>claim_amount</span><strong>£${r.claim_amount}</strong></div>
            <div class="pdv-slot"><span>excess</span><strong>£${r.excess}</strong></div>
            <div class="pdv-slot highlight"><span>net_claim</span><strong>£${net}</strong></div>
          </div>
          <div class="pdv-gate ${pass ? 'gate-pass' : 'gate-fail'}">
            IF ${r.claim_amount} &gt; 1000 → <strong>${pass ? 'TRUE ✓ Write to Output' : 'FALSE ✗ Discard Row'}</strong>
          </div>
        `;
      } else {
        pdvBox.innerHTML = `<div class="pdv-done">✓ End of file reached! 5 rows read, <strong>${outputRows.length} rows written</strong> to <code>work.large_claims</code>.</div>`;
      }

      outTable.innerHTML = `
        <thead><tr><th>claim_id</th><th>product</th><th>net_claim</th></tr></thead>
        <tbody>
          ${outputRows.length === 0
            ? '<tr><td colspan="3" class="muted-cell">No rows written yet</td></tr>'
            : outputRows.map(r => `<tr class="row-added"><td>${r.claim_id}</td><td>${r.product}</td><td>£${r.net_claim}</td></tr>`).join('')}
        </tbody>
      `;
    }

    function advance() {
      if (step >= sampleClaims.length) {
        if (timer) { clearInterval(timer); timer = null; }
        return;
      }
      step++;
      if (step < sampleClaims.length) {
        const r = sampleClaims[step];
        if (r.claim_amount > 1000) {
          outputRows.push({ claim_id: r.claim_id, product: r.product, net_claim: r.claim_amount - r.excess });
        }
      }
      draw();
      if (step >= sampleClaims.length && timer) { clearInterval(timer); timer = null; }
    }

    container.querySelector('[data-act="step"]').addEventListener('click', advance);
    container.querySelector('[data-act="play"]').addEventListener('click', () => {
      if (timer) { clearInterval(timer); timer = null; return; }
      if (step >= sampleClaims.length) { step = -1; outputRows = []; draw(); }
      advance();
      timer = setInterval(advance, 1100);
    });
    container.querySelector('[data-act="reset"]').addEventListener('click', () => {
      if (timer) { clearInterval(timer); timer = null; }
      step = -1;
      outputRows = [];
      draw();
    });
    draw();
  }

  // ---- 3. Interactive SAS Join Visualizer (Customer + Claims = Merged) ----
  function renderJoinSimulator(container) {
    const leftTbl = [
      { customer_id: 'C001', full_name: 'Amelia Clarke', region: 'London' },
      { customer_id: 'C002', full_name: 'Oliver Wright', region: 'Midlands' },
      { customer_id: 'C006', full_name: 'Noah Bennett',  region: 'South' },
      { customer_id: 'C008', full_name: 'George Taylor', region: 'South' }
    ];
    const rightTbl = [
      { customer_id: 'C001', claim_id: 'CLM01', claim_amount: 2450 },
      { customer_id: 'C001', claim_id: 'CLM06', claim_amount: 920 },
      { customer_id: 'C002', claim_id: 'CLM02', claim_amount: 680 },
      { customer_id: 'C099', claim_id: 'CLM99', claim_amount: 1500 }
    ];

    const modes = {
      left: {
        label: 'LEFT JOIN (IF a;)',
        desc: 'Keep ALL customers from the left table. Customers with no claims (C006, C008) stay with missing (.) claim values.',
        sas: `PROC SORT DATA=work.customers; BY customer_id; RUN;\nPROC SORT DATA=work.claims;    BY customer_id; RUN;\n\nDATA work.cust_claims;\n    MERGE work.customers(IN=a)\n          work.claims(IN=b);\n    BY customer_id;\n    IF a;\nRUN;`,
        sql: `PROC SQL;\n    CREATE TABLE work.cust_claims AS\n    SELECT a.*, b.claim_id, b.claim_amount\n    FROM work.customers AS a\n    LEFT JOIN work.claims AS b\n      ON a.customer_id = b.customer_id;\nQUIT;`,
        rows: [
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM01', claim_amount: 2450, status: 'match' },
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM06', claim_amount: 920,  status: 'match' },
          { customer_id: 'C002', full_name: 'Oliver Wright', claim_id: 'CLM02', claim_amount: 680,  status: 'match' },
          { customer_id: 'C006', full_name: 'Noah Bennett',  claim_id: '',      claim_amount: null, status: 'left-only' },
          { customer_id: 'C008', full_name: 'George Taylor', claim_id: '',      claim_amount: null, status: 'left-only' }
        ]
      },
      inner: {
        label: 'INNER JOIN (IF a AND b;)',
        desc: 'Keep ONLY customers who have at least one matching claim. Unmatched customers (C006, C008) and orphan claims (C099) are dropped.',
        sas: `DATA work.matched_only;\n    MERGE work.customers(IN=a)\n          work.claims(IN=b);\n    BY customer_id;\n    IF a AND b;\nRUN;`,
        sql: `PROC SQL;\n    CREATE TABLE work.matched_only AS\n    SELECT a.*, b.claim_id, b.claim_amount\n    FROM work.customers AS a\n    INNER JOIN work.claims AS b\n      ON a.customer_id = b.customer_id;\nQUIT;`,
        rows: [
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM01', claim_amount: 2450, status: 'match' },
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM06', claim_amount: 920,  status: 'match' },
          { customer_id: 'C002', full_name: 'Oliver Wright', claim_id: 'CLM02', claim_amount: 680,  status: 'match' }
        ]
      },
      full: {
        label: 'FULL OUTER (no IF)',
        desc: 'Keep EVERY row from BOTH tables — matched pairs, no-claim customers, and unmatched orphan claims (C099).',
        sas: `DATA work.all_records;\n    MERGE work.customers(IN=a)\n          work.claims(IN=b);\n    BY customer_id;\n    /* No IF statement = Full Outer Join */\nRUN;`,
        sql: `PROC SQL;\n    CREATE TABLE work.all_records AS\n    SELECT COALESCE(a.customer_id, b.customer_id) AS customer_id,\n           a.full_name, b.claim_id, b.claim_amount\n    FROM work.customers AS a\n    FULL JOIN work.claims AS b\n      ON a.customer_id = b.customer_id;\nQUIT;`,
        rows: [
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM01', claim_amount: 2450, status: 'match' },
          { customer_id: 'C001', full_name: 'Amelia Clarke', claim_id: 'CLM06', claim_amount: 920,  status: 'match' },
          { customer_id: 'C002', full_name: 'Oliver Wright', claim_id: 'CLM02', claim_amount: 680,  status: 'match' },
          { customer_id: 'C006', full_name: 'Noah Bennett',  claim_id: '',      claim_amount: null, status: 'left-only' },
          { customer_id: 'C008', full_name: 'George Taylor', claim_id: '',      claim_amount: null, status: 'left-only' },
          { customer_id: 'C099', full_name: '',              claim_id: 'CLM99', claim_amount: 1500, status: 'right-only' }
        ]
      },
      anti: {
        label: 'NO-CLAIM CUSTOMERS (IF a AND NOT b;)',
        desc: 'Find customers who have ZERO claims — hugely useful for No-Claims Discount (NCD) & retention campaigns!',
        sas: `DATA work.no_claim_customers;\n    MERGE work.customers(IN=a)\n          work.claims(IN=b);\n    BY customer_id;\n    IF a AND NOT b;\nRUN;`,
        sql: `PROC SQL;\n    CREATE TABLE work.no_claim_customers AS\n    SELECT a.*\n    FROM work.customers AS a\n    LEFT JOIN work.claims AS b\n      ON a.customer_id = b.customer_id\n    WHERE b.customer_id IS NULL;\nQUIT;`,
        rows: [
          { customer_id: 'C006', full_name: 'Noah Bennett',  claim_id: '', claim_amount: null, status: 'left-only' },
          { customer_id: 'C008', full_name: 'George Taylor', claim_id: '', claim_amount: null, status: 'left-only' }
        ]
      }
    };

    container.innerHTML = `
      <div class="diagram-card join-sim">
        <div class="diagram-header">
          <span class="diagram-badge">Interactive Join Simulator</span>
          <div class="join-tabs">
            ${Object.keys(modes).map((k, i) => `<button type="button" class="pill-btn ${i === 0 ? 'active' : ''}" data-mode="${k}">${modes[k].label}</button>`).join('')}
          </div>
        </div>
        <p class="join-desc" data-role="desc"></p>
        <div class="join-visual-grid">
          <div class="pdv-pane">
            <div class="pdv-pane-title">Table A: Customers (IN=a)</div>
            <table class="mini-table">
              <thead><tr><th>customer_id</th><th>full_name</th><th>region</th></tr></thead>
              <tbody>${leftTbl.map(r => `<tr><td><strong>${r.customer_id}</strong></td><td>${r.full_name}</td><td>${r.region}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          <div class="join-op">+</div>
          <div class="pdv-pane">
            <div class="pdv-pane-title">Table B: Claims (IN=b)</div>
            <table class="mini-table">
              <thead><tr><th>customer_id</th><th>claim_id</th><th>amount</th></tr></thead>
              <tbody>${rightTbl.map(r => `<tr><td><strong>${r.customer_id}</strong></td><td>${r.claim_id}</td><td>£${r.claim_amount}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          <div class="join-op">=</div>
          <div class="pdv-pane">
            <div class="pdv-pane-title">Merged Output Table</div>
            <table class="mini-table" data-role="merged-tbl"></table>
          </div>
        </div>
        <div class="join-code-compare">
          <div>
            <div class="detail-label">SAS DATA Step Thinking (Sorted Zipper)</div>
            <pre class="mini-code" data-role="sas-code"></pre>
          </div>
          <div>
            <div class="detail-label">PROC SQL Thinking (Set-Based)</div>
            <pre class="mini-code" data-role="sql-code"></pre>
          </div>
        </div>
      </div>
    `;

    function setMode(key) {
      const m = modes[key];
      container.querySelectorAll('.pill-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === key));
      container.querySelector('[data-role="desc"]').textContent = m.desc;
      container.querySelector('[data-role="sas-code"]').textContent = m.sas;
      container.querySelector('[data-role="sql-code"]').textContent = m.sql;
      container.querySelector('[data-role="merged-tbl"]').innerHTML = `
        <thead><tr><th>customer_id</th><th>full_name</th><th>claim_id</th><th>amount</th></tr></thead>
        <tbody>
          ${m.rows.map(r => `
            <tr class="join-row-${r.status}">
              <td><strong>${r.customer_id}</strong></td>
              <td>${r.full_name || '<span class="missing-val">(blank)</span>'}</td>
              <td>${r.claim_id || '<span class="missing-val">(blank)</span>'}</td>
              <td>${r.claim_amount == null ? '<span class="missing-val">.</span>' : '£' + r.claim_amount}</td>
            </tr>
          `).join('')}
        </tbody>
      `;
    }

    container.querySelectorAll('.pill-btn').forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
    setMode('left');
  }

  // ---- 4. Visual Dataset Anatomy Explorer (Module 2) ----
  function renderDatasetAnatomy(container) {
    const notes = {
      obs: 'Observations = Rows. Each row is one individual record (here, one insurance claim). SAS counts them as "observations".',
      var: 'Variables = Columns. Each column holds one attribute (claim_id, product, claim_amount).',
      types: 'SAS has only TWO data types: Numeric (numbers & dates, e.g., claim_amount = 2450) and Character (text, e.g., product = "Motor").',
      missing: 'Missing values: Numeric missing is a single dot ( . ). Character missing is a blank string ( "" ). Watch out: in SAS, . is smaller than every negative number!',
      lib: 'Two-level naming: WORK.CLAIMS means dataset "claims" inside the temporary "WORK" library (deleted when your SAS session closes).'
    };

    container.innerHTML = `
      <div class="diagram-card anatomy-card">
        <div class="diagram-header">
          <span class="diagram-badge">Interactive Anatomy</span>
          <div class="join-tabs">
            <button type="button" class="pill-btn active" data-part="obs">Observations (Rows)</button>
            <button type="button" class="pill-btn" data-part="var">Variables (Columns)</button>
            <button type="button" class="pill-btn" data-part="types">Numeric vs Character</button>
            <button type="button" class="pill-btn" data-part="missing">Missing Value (.)</button>
            <button type="button" class="pill-btn" data-part="lib">WORK.CLAIMS</button>
          </div>
        </div>
        <div class="anatomy-lib-bar" data-role="lib-bar">Library: <strong>WORK</strong> &nbsp;.&nbsp; Dataset: <strong>CLAIMS</strong></div>
        <table class="mini-table anatomy-table" data-role="tbl">
          <thead>
            <tr>
              <th data-col="obs">#</th>
              <th data-col="char">claim_id <span class="type-pill char">Char</span></th>
              <th data-col="char">product <span class="type-pill char">Char</span></th>
              <th data-col="num">claim_amount <span class="type-pill num">Num</span></th>
              <th data-col="char">claim_status <span class="type-pill char">Char</span></th>
            </tr>
          </thead>
          <tbody>
            <tr data-row="1"><td>1</td><td data-t="char">CLM01</td><td data-t="char">Motor</td><td data-t="num">2450</td><td data-t="char">Settled</td></tr>
            <tr data-row="2"><td>2</td><td data-t="char">CLM03</td><td data-t="char">Home</td><td data-t="num">4200</td><td data-t="char">Settled</td></tr>
            <tr data-row="3"><td>3</td><td data-t="char">CLM10</td><td data-t="char">Pet</td><td data-t="num" data-miss="1"><span class="missing-val">.</span></td><td data-t="char">Open</td></tr>
          </tbody>
        </table>
        <div class="anatomy-callout" data-role="note"></div>
      </div>
    `;

    const tbl = container.querySelector('[data-role="tbl"]');
    const noteEl = container.querySelector('[data-role="note"]');
    const libBar = container.querySelector('[data-role="lib-bar"]');

    function highlight(part) {
      container.querySelectorAll('.pill-btn').forEach(b => b.classList.toggle('active', b.dataset.part === part));
      tbl.className = 'mini-table anatomy-table hl-' + part;
      libBar.classList.toggle('hl-active', part === 'lib');
      noteEl.textContent = notes[part];
    }

    container.querySelectorAll('.pill-btn').forEach(b => b.addEventListener('click', () => highlight(b.dataset.part)));
    highlight('obs');
  }

  // ---- 5. Reusable Before/After Table Renderer ----
  function renderBeforeAfterHtml(beforeTitle, beforeCols, beforeRows, afterTitle, afterCols, afterRows) {
    function buildTable(cols, rows) {
      return `
        <div class="table-scroll">
          <table class="mini-table">
            <thead><tr>${cols.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead>
            <tbody>
              ${rows.map(r => `<tr>${cols.map(c => {
                const v = r[c];
                return `<td>${v === null || v === undefined ? '<span class="missing-val">.</span>' : esc(v)}</td>`;
              }).join('')}</tr>`).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
    return `
      <div class="before-after-grid">
        <div class="ba-card">
          <div class="ba-label before">BEFORE: ${esc(beforeTitle)}</div>
          ${buildTable(beforeCols, beforeRows)}
        </div>
        <div class="ba-arrow">→</div>
        <div class="ba-card">
          <div class="ba-label after">AFTER: ${esc(afterTitle)}</div>
          ${buildTable(afterCols, afterRows)}
        </div>
      </div>
    `;
  }

  window.SASLearn.Diagrams = {
    renderWorkflowPipeline,
    renderPdvSimulator,
    renderJoinSimulator,
    renderDatasetAnatomy,
    renderBeforeAfterHtml
  };
})();

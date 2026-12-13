/* ============================================================================
   Learn SAS in 3 Hours — Interactive Web Application Controller
   ============================================================================ */
(function () {
  const SL = window.SASLearn;
  const STORAGE_KEY = 'learn_sas_3h_progress_v1';

  // ---- Persistent Progress State ----
  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { completedModules: [], completedPractices: [], completedExercises: [], assessmentScore: null, theme: 'dark' };
  }

  let state = loadProgress();

  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) {}
    updateProgressUI();
    renderSidebar();
  }

  function esc(str) {
    if (str === null || str === undefined) return '.';
    return String(str).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }

  // ---- Minimalistic Mode helpers (shared runtime: js/minimal-mode.js) ----
  const MM = window.EOMinimal || { get: () => false, adv: (h) => h, autosave: () => ({ restored: false, clear() {}, stop() {} }), draft: () => ({ load: () => null, save() {}, clear() {} }), undo() {}, onChange() {} };

  // ---- Theme ----
  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.theme || 'dark');
    const btn = document.getElementById('theme-toggle');
    if (btn) btn.textContent = state.theme === 'light' ? '🌙' : '☀️';
  }

  // ---- Progress Bar ----
  function updateProgressUI() {
    const totalItems = SL.MODULES.length + SL.EXERCISES.length; // 10 modules + 10 exercises = 20
    const doneCount = state.completedModules.length + state.completedExercises.length;
    const pct = Math.round((doneCount / totalItems) * 100);
    const totalMins = SL.MODULES.reduce((a, m) => a + m.duration, 0);
    const doneMins = SL.MODULES.filter(m => state.completedModules.includes(m.id)).reduce((a, m) => a + m.duration, 0);
    const leftMins = Math.max(0, totalMins - doneMins);

    const lbl = document.getElementById('progress-label');
    const timeEl = document.getElementById('time-remaining');
    const fill = document.getElementById('progress-fill');
    if (lbl) lbl.textContent = `${pct}% Complete`;
    if (timeEl) timeEl.textContent = `${leftMins} min left`;
    if (fill) fill.style.width = `${pct}%`;
  }

  // ---- Sidebar ----
  function currentRoute() {
    return (location.hash || '#home').replace(/^#/, '') || 'home';
  }

  function renderSidebar() {
    const nav = document.getElementById('sidebar-nav');
    if (!nav) return;
    const route = currentRoute();

    const item = (hash, icon, label, badgeHtml = '') => `
      <a href="#${hash}" class="nav-item ${route === hash ? 'active' : ''}">
        <span class="nav-item-left"><span>${icon}</span><span class="nav-item-title">${esc(label)}</span></span>
        ${badgeHtml}
      </a>
    `;

    nav.innerHTML = `
      <div class="nav-section-label">Start Here</div>
      ${item('home', '🏠', 'Course Dashboard')}
      ${item('mental-model', '🧠', 'SAS Mental Model')}

      <div class="nav-section-label">10-Module Path (170 min)</div>
      ${SL.MODULES.map(m => {
        const done = state.completedModules.includes(m.id);
        return item(`module/${m.id}`, done ? '<span class="nav-check">✓</span>' : `${m.number}.`, m.title, `<span class="nav-badge">${m.duration}m</span>`);
      }).join('')}

      <div class="nav-section-label">Practice &amp; Mastery</div>
      ${item('exercises', '🏋️', '10 Practice Exercises', `<span class="nav-badge">${state.completedExercises.length}/10</span>`)}
      ${item('playground', '⚡', 'SAS Playground')}
      ${item('assessment', '🎓', 'Beginner Assessment', state.assessmentScore !== null ? `<span class="nav-badge">${state.assessmentScore}/10</span>` : '')}
      ${item('rules', '⭐', '10 Golden Rules')}
      ${item('cheatsheet', '📄', 'One-Page Cheat Sheet')}
    `;
  }

  // ---- Reusable Data Table & Report Renderer ----
  function renderTableHtml(columns, rows, summaryRow, colTypes) {
    if (!rows || rows.length === 0) {
      return '<p class="muted">0 observations returned.</p>';
    }
    return `
      <div class="table-scroll">
        <table class="data-table">
          <thead>
            <tr>
              ${columns.map(c => {
                const t = colTypes && colTypes[c];
                const pill = t ? `<span class="type-pill ${t}">${t === 'num' ? 'Num' : 'Char'}</span>` : '';
                return `<th>${esc(c)}${pill}</th>`;
              }).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => `
              <tr>
                ${columns.map(c => {
                  const v = r[c];
                  return `<td>${v === null || v === undefined ? '<span class="missing-val">.</span>' : esc(v)}</td>`;
                }).join('')}
              </tr>
            `).join('')}
            ${summaryRow ? `
              <tr class="summary-row">
                ${columns.map(c => `<td>${esc(summaryRow[c] ?? '')}</td>`).join('')}
              </tr>
            ` : ''}
          </tbody>
        </table>
      </div>
    `;
  }

  // ---- Reusable Interactive SAS Workbench ----
  function mountWorkbench(container, opts) {
    const { id, prompt, starter, hint, solution, explanation, validate, onPass, showTemplates } = opts;

    container.innerHTML = `
      <div class="workbench" data-wb="${esc(id)}">
        <div class="workbench-header">
          <strong>💻 Interactive SAS Editor</strong>
          ${showTemplates ? `
            ${MM.adv(`<div class="toolbar-group">
              ${SL.PLAYGROUND_TEMPLATES.map((t, idx) => `<button type="button" class="btn btn-secondary btn-xs" data-tpl="${idx}">${esc(t.name)}</button>`).join('')}
            </div>`, { label: 'Starter templates' })}
          ` : '<span class="muted" style="font-size:0.78rem;">Shortcut: Ctrl/Cmd + Enter to Run</span>'}
        </div>
        ${prompt ? `<div class="workbench-prompt">${esc(prompt)}</div>` : ''}
        <div class="editor-wrap">
          <textarea class="sas-editor" spellcheck="false" aria-label="SAS Code Editor" data-eo-save="code">${esc(starter)}</textarea>
        </div>
        <div class="workbench-toolbar">
          <div class="toolbar-group">
            <button type="button" class="btn btn-emerald btn-sm" data-act="run">▶ Run SAS Code</button>
            ${hint ? '<button type="button" class="btn btn-secondary btn-sm" data-act="hint">💡 Hint</button>' : ''}
            ${solution ? '<button type="button" class="btn btn-secondary btn-sm" data-act="solution">👁️ Solution</button>' : ''}
            <button type="button" class="btn btn-ghost btn-sm" data-act="reset">↺ Reset</button>
          </div>
          <span class="muted" style="font-size:0.76rem;"><span class="eo-mm-saved" data-role="saved"></span> <span data-role="status">Ready</span></span>
        </div>
        <div class="hint-box" data-role="hint-box"></div>
        <div class="feedback-banner" data-role="feedback"></div>
        <div class="output-tabs">
          <button type="button" class="out-tab active" data-tab="data">Output Data</button>
          <button type="button" class="out-tab" data-tab="report">Report Output</button>
          <button type="button" class="out-tab" data-tab="log">SAS Log</button>
          <button type="button" class="out-tab eo-min-only" data-act="copy" style="margin-left:auto;">Copy output</button>
        </div>
        <div class="output-panel" data-role="out-panel">
          <p class="muted" style="margin:0;">Click <strong>Run SAS Code</strong> to execute your program and inspect the output dataset, report, and SAS Log.</p>
        </div>
      </div>
    `;

    const editor = container.querySelector('.sas-editor');
    const statusEl = container.querySelector('[data-role="status"]');
    const hintBox = container.querySelector('[data-role="hint-box"]');
    const fbEl = container.querySelector('[data-role="feedback"]');
    const outPanel = container.querySelector('[data-role="out-panel"]');
    let lastRes = null;
    let activeTab = 'data';
    // Minimalistic Mode: keep typed code across reloads (per editor), with a calm "Saved" note.
    const savedEl = container.querySelector('[data-role="saved"]');
    const codeDraft = MM.autosave(editor, 'sas:code:' + id, { status: savedEl });
    if (codeDraft.restored) statusEl.textContent = 'Your last code was restored';
    function replaceCode(next, message) {
      const prev = editor.value;
      editor.value = next;
      if (MM.get()) {
        codeDraft.clear();
        if (prev !== next) MM.undo(message, () => { editor.value = prev; editor.dispatchEvent(new Event('input', { bubbles: true })); });
      }
    }

    function renderOutput() {
      if (!lastRes) return;
      container.querySelectorAll('.out-tab').forEach(b => b.classList.toggle('active', b.dataset.tab === activeTab));

      if (activeTab === 'log') {
        outPanel.innerHTML = `<div class="sas-log">${lastRes.log.map(l => `<div class="log-${l.level}">${esc(l.text)}</div>`).join('')}</div>`;
        return;
      }
      if (activeTab === 'report') {
        if (!lastRes.outputs.length) {
          outPanel.innerHTML = '<p class="muted" style="margin:0;">No PROC report output generated. Use PROC PRINT, PROC MEANS, PROC FREQ, PROC REPORT, or PROC SQL SELECT to view report tables.</p>';
          return;
        }
        outPanel.innerHTML = lastRes.outputs.map(o => `
          <div style="margin-bottom:16px;">
            <div style="font-weight:700;margin-bottom:6px;color:var(--accent);">${esc(o.title)}</div>
            ${renderTableHtml(o.columns, o.rows, o.summaryRow)}
          </div>
        `).join('');
        return;
      }
      // Default: data tab
      if (!lastRes.createdDatasets.length) {
        if (lastRes.outputs.length > 0) {
          activeTab = 'report';
          renderOutput();
          return;
        }
        outPanel.innerHTML = '<p class="muted" style="margin:0;">No new dataset created in this run. Check the <strong>Report Output</strong> or <strong>SAS Log</strong> tab.</p>';
        return;
      }
      const lastDsName = lastRes.createdDatasets[lastRes.createdDatasets.length - 1];
      const ds = lastRes.datasets[lastDsName];
      const colTypes = {};
      ds.columns.forEach(c => { colTypes[c.name] = c.type; });
      outPanel.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;">
          <strong style="color:var(--emerald);">WORK.${esc(ds.name.toUpperCase())}</strong>
          <span class="muted" style="font-size:0.78rem;">${ds.rows.length} observations × ${ds.columns.length} variables</span>
        </div>
        ${renderTableHtml(ds.columns.map(c => c.name), ds.rows, null, colTypes)}
      `;
    }

    function execute() {
      lastRes = SL.Engine.run(editor.value);
      statusEl.textContent = lastRes.ok ? 'Executed ✓' : 'Error — check SAS Log';
      activeTab = !lastRes.ok ? 'log' : (lastRes.createdDatasets.length ? 'data' : (lastRes.outputs.length ? 'report' : 'log'));
      renderOutput();

      if (validate) {
        const check = validate(lastRes);
        fbEl.className = 'feedback-banner show ' + (check.pass ? 'pass' : 'fail');
        fbEl.innerHTML = (check.pass ? '✓ ' : '✗ ') + esc(check.msg) + (check.pass && explanation ? `<div style="font-weight:400;margin-top:4px;color:var(--text);">${esc(explanation)}</div>` : '');
        if (check.pass && onPass) onPass();
      }
    }

    container.querySelector('[data-act="run"]').addEventListener('click', execute);
    container.querySelector('[data-act="reset"]').addEventListener('click', () => {
      replaceCode(starter, 'Code reset to the starter program.');
      fbEl.className = 'feedback-banner';
      hintBox.className = 'hint-box';
    });
    const hintBtn = container.querySelector('[data-act="hint"]');
    if (hintBtn) {
      hintBtn.addEventListener('click', () => {
        hintBox.innerHTML = `<strong>💡 Hint:</strong> ${esc(hint)}`;
        hintBox.classList.toggle('show');
      });
    }
    const solBtn = container.querySelector('[data-act="solution"]');
    if (solBtn) {
      solBtn.addEventListener('click', () => {
        replaceCode(solution, 'Your code was replaced by the solution.');
        if (explanation) {
          hintBox.innerHTML = `<strong>Explanation:</strong> ${esc(explanation)}`;
          hintBox.classList.add('show');
        }
      });
    }
    container.querySelectorAll('.out-tab[data-tab]').forEach(btn => {
      btn.addEventListener('click', () => { activeTab = btn.dataset.tab; renderOutput(); });
    });
    const copyBtn = container.querySelector('[data-act="copy"]');
    copyBtn.addEventListener('click', () => {
      const text = outPanel.innerText.trim();
      const done = (label) => { copyBtn.textContent = label; setTimeout(() => { copyBtn.textContent = 'Copy output'; }, 1800); };
      if (!lastRes) return done('Run the code first');
      if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => done('Copied'), () => done('Copy blocked by the browser'));
      else done('Copy blocked by the browser');
    });
    container.querySelectorAll('[data-tpl]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tpl = SL.PLAYGROUND_TEMPLATES[parseInt(btn.dataset.tpl, 10)];
        if (tpl) { replaceCode(tpl.code, 'Template loaded.'); execute(); }
      });
    });
    editor.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); execute(); }
      if (e.key === 'Tab') {
        e.preventDefault();
        const s = editor.selectionStart, end = editor.selectionEnd;
        editor.value = editor.value.substring(0, s) + '    ' + editor.value.substring(end);
        editor.selectionStart = editor.selectionEnd = s + 4;
      }
    });
  }

  // ---- VIEWS ----
  function renderHome(main) {
    const nextMod = SL.MODULES.find(m => !state.completedModules.includes(m.id)) || SL.MODULES[0];
    main.innerHTML = `
      <div class="hero-card">
        <div class="page-eyebrow">⚡ 80/20 Practical SAS Accelerator</div>
        <h1>Learn SAS Data Manipulation in 3 Hours</h1>
        <p class="muted" style="max-width:680px;margin:0;">
          No academic fluff. Learn the exact 20% of SAS that powers 80% of real-world insurance, actuarial, and business analytics — through visual diagrams, before/after tables, and an in-browser SAS code runner.
        </p>
        <div class="hero-actions">
          <a href="#module/${nextMod.id}" class="btn btn-primary">▶ ${state.completedModules.length ? 'Continue: Module ' + nextMod.number : 'Start Module 1'}</a>
          ${MM.adv(`<a href="#mental-model" class="btn btn-secondary">🧠 SAS Mental Model</a>
          <a href="#playground" class="btn btn-secondary">⚡ Open Playground</a>
          <a href="cheatsheet.html" target="_blank" class="btn btn-secondary">🖨️ One-Page A4 Cheat Sheet</a>`, { label: 'Other ways in' })}
        </div>
      </div>

      ${MM.adv(`<div class="stats-grid">
        <div class="stat-card"><div class="stat-val">${state.completedModules.length} / 10</div><div class="stat-lbl">Modules Completed</div></div>
        <div class="stat-card"><div class="stat-val">${state.completedExercises.length} / 10</div><div class="stat-lbl">Practice Exercises</div></div>
        <div class="stat-card"><div class="stat-val">2h 50m</div><div class="stat-lbl">Total Course Time</div></div>
        <div class="stat-card"><div class="stat-val">${state.assessmentScore !== null ? state.assessmentScore + '/10' : '—'}</div><div class="stat-lbl">Assessment Score</div></div>
      </div>`, { label: 'Your progress in numbers', summary: `${state.completedModules.length} of 10 modules done`, cls: 'eo-adv-block' })}

      <h2 style="margin:0 0 14px;font-size:1.25rem;">Your 10-Module Learning Path</h2>
      <div class="module-grid">
        ${SL.MODULES.map(m => {
          const done = state.completedModules.includes(m.id);
          return `
            <a href="#module/${m.id}" class="module-card">
              <div>
                <div class="module-card-top">
                  <span class="module-num">Module ${m.number} ${done ? '• ✓ Done' : ''}</span>
                  <span class="time-pill">⏱ ${m.duration} min</span>
                </div>
                <h3>${esc(m.title)}</h3>
                <p>${esc(m.tagline)}</p>
              </div>
            </a>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderMentalModel(main) {
    main.innerHTML = `
      <div class="page-header">
        <div class="page-eyebrow">🧠 Deliverable #4 • Intuition First</div>
        <h1>The SAS Mental Model</h1>
        <p class="muted">Before memorising a single keyword, lock in these 5 simple analogies. Everything in SAS clicks once you picture these.</p>
      </div>
      <div class="cards-2col" style="margin-bottom:24px;">
        ${SL.MENTAL_MODEL.map(m => `
          <div class="rule-card">
            <div style="font-size:1.5rem;margin-bottom:6px;">${m.icon}</div>
            <h3 style="margin:0 0 6px;font-size:1.05rem;">${esc(m.title)}</h3>
            <p style="margin:0 0 8px;color:var(--emerald);font-weight:600;font-size:0.9rem;">"${esc(m.analogy)}"</p>
            <p class="muted" style="margin:0 0 10px;font-size:0.86rem;">${esc(m.detail)}</p>
            <pre class="mini-code" style="margin:0;">${esc(m.sasSnippet)}</pre>
          </div>
        `).join('')}
      </div>
      <div id="mm-pipeline"></div>
      <div id="mm-pdv"></div>
    `;
    SL.Diagrams.renderWorkflowPipeline(document.getElementById('mm-pipeline'));
    SL.Diagrams.renderPdvSimulator(document.getElementById('mm-pdv'));
  }

  function renderModule(main, modId) {
    const idx = SL.MODULES.findIndex(m => m.id === modId);
    const mod = SL.MODULES[idx] || SL.MODULES[0];
    const prevMod = SL.MODULES[idx - 1];
    const nextMod = SL.MODULES[idx + 1];
    const isDone = state.completedModules.includes(mod.id);

    main.innerHTML = `
      <div class="page-header">
        <div class="page-eyebrow">Module ${mod.number} of ${SL.MODULES.length} • ⏱ ${mod.duration} minutes</div>
        <h1>${esc(mod.title)}</h1>
        <p class="muted">${esc(mod.tagline)}</p>
      </div>
      <div id="module-concepts"></div>
      <div class="lesson-footer">
        <div>${prevMod ? `<a href="#module/${prevMod.id}" class="btn btn-secondary">← Module ${prevMod.number}: ${esc(prevMod.title)}</a>` : '<span></span>'}</div>
        <div class="toolbar-group">
          <button type="button" class="btn ${isDone ? 'btn-secondary' : 'btn-emerald'}" id="toggle-mod-done">
            ${isDone ? '✓ Module Completed' : 'Mark Module Complete'}
          </button>
          ${nextMod ? `<a href="#module/${nextMod.id}" class="btn btn-primary">Next: Module ${nextMod.number} →</a>` : `<a href="#exercises" class="btn btn-primary">Go to 10 Practice Exercises →</a>`}
        </div>
      </div>
    `;

    const holder = document.getElementById('module-concepts');
    mod.concepts.forEach(c => {
      const card = document.createElement('section');
      card.className = 'concept-card';
      card.innerHTML = `
        <h2>${esc(c.title)}</h2>
        <div class="callout intuition">
          <div class="callout-title">1. Intuition First</div>
          <div>${esc(c.intuition)}</div>
        </div>
        <div class="info-trio">
          <div class="info-box"><div class="info-box-title">What It Does</div>${esc(c.what)}</div>
          <div class="info-box"><div class="info-box-title">Why It Exists</div>${esc(c.why)}</div>
          <div class="info-box"><div class="info-box-title">When To Use It</div>${esc(c.when)}</div>
        </div>
        <div data-role="visual-slot"></div>
        <div style="margin-top:14px;">
          <div class="detail-label">3. Syntax Pattern</div>
          <pre class="code-block">${esc(c.syntax)}</pre>
        </div>
        <div class="callout mistake">
          <div class="callout-title">Common Beginner Mistakes</div>
          <ul>${c.mistakes.map(m => `<li>${esc(m)}</li>`).join('')}</ul>
        </div>
        <div data-role="practice-slot"></div>
        <div class="callout realworld">
          <div class="callout-title">5. Real-World Insurance Example</div>
          <div>${esc(c.realWorld)}</div>
        </div>
      `;
      holder.appendChild(card);

      const vSlot = card.querySelector('[data-role="visual-slot"]');
      if (c.diagram === 'workflow') SL.Diagrams.renderWorkflowPipeline(vSlot);
      else if (c.diagram === 'anatomy') SL.Diagrams.renderDatasetAnatomy(vSlot);
      else if (c.diagram === 'pdv') SL.Diagrams.renderPdvSimulator(vSlot);
      else if (c.diagram === 'join') SL.Diagrams.renderJoinSimulator(vSlot);
      else if (c.beforeAfter) {
        const b = c.beforeAfter;
        vSlot.innerHTML = SL.Diagrams.renderBeforeAfterHtml(b.beforeTitle, b.beforeCols, b.beforeRows, b.afterTitle, b.afterCols, b.afterRows);
      }

      if (c.practice) {
        mountWorkbench(card.querySelector('[data-role="practice-slot"]'), {
          id: c.practice.id,
          prompt: '4. Practice Now: ' + c.practice.prompt,
          starter: c.practice.starter,
          hint: c.practice.hint,
          solution: c.practice.solution,
          validate: c.practice.validate,
          onPass: () => {
            if (!state.completedPractices.includes(c.practice.id)) {
              state.completedPractices.push(c.practice.id);
              saveProgress();
            }
          }
        });
      }
    });

    document.getElementById('toggle-mod-done').addEventListener('click', () => {
      if (state.completedModules.includes(mod.id)) {
        state.completedModules = state.completedModules.filter(x => x !== mod.id);
      } else {
        state.completedModules.push(mod.id);
      }
      saveProgress();
      renderModule(main, mod.id);
    });
  }

  function renderExercises(main) {
    main.innerHTML = `
      <div class="page-header">
        <div class="page-eyebrow">🏋️ Deliverable #5 • Hands-On Insurance Lab</div>
        <h1>10 Beginner SAS Practice Exercises</h1>
        <p class="muted">Solve all 10 realistic insurance &amp; actuarial tasks. Each exercise runs live in your browser with instant automated grading.</p>
      </div>
      <div class="join-tabs" id="ex-pills" style="margin-bottom:18px;"></div>
      <div id="ex-stage"></div>
    `;

    let activeIdx = 0;
    function showEx(i) {
      activeIdx = i;
      const ex = SL.EXERCISES[i];
      const pills = document.getElementById('ex-pills');
      pills.innerHTML = SL.EXERCISES.map((e, idx) => {
        const done = state.completedExercises.includes(e.id);
        return `<button type="button" class="pill-btn ${idx === activeIdx ? 'active' : ''}" data-i="${idx}">${done ? '✓ ' : ''}Ex ${e.number}</button>`;
      }).join('');
      pills.querySelectorAll('.pill-btn').forEach(b => b.addEventListener('click', () => showEx(parseInt(b.dataset.i, 10))));

      const stage = document.getElementById('ex-stage');
      stage.innerHTML = `
        <div class="concept-card">
          <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;margin-bottom:8px;">
            <span class="diagram-badge">Exercise ${ex.number} of 10 • ${esc(ex.moduleRef)}</span>
            <span class="muted" style="font-size:0.8rem;">Primary table: <code>work.${esc(ex.dataset)}</code></span>
          </div>
          <h2>${esc(ex.title)}</h2>
          <div id="ex-wb"></div>
        </div>
      `;
      mountWorkbench(document.getElementById('ex-wb'), {
        id: ex.id,
        prompt: ex.question,
        starter: ex.starter,
        hint: ex.hint,
        solution: ex.solution,
        explanation: ex.explanation,
        validate: ex.validate,
        onPass: () => {
          if (!state.completedExercises.includes(ex.id)) {
            state.completedExercises.push(ex.id);
            saveProgress();
            const pill = document.querySelector(`#ex-pills .pill-btn[data-i="${activeIdx}"]`);
            if (pill && !pill.textContent.startsWith('✓')) pill.textContent = '✓ ' + pill.textContent;
          }
        }
      });
    }
    showEx(0);
  }

  function renderPlayground(main) {
    main.innerHTML = `
      <div class="page-header">
        <div class="page-eyebrow">⚡ Free-Form SAS Sandbox</div>
        <h1>Interactive SAS Practice Playground</h1>
        <p class="muted">Experiment freely with <code>work.customers</code>, <code>work.policies</code>, <code>work.claims</code>, <code>work.products</code>, and <code>work.exposure</code>. Pick a starter template or write your own SAS program.</p>
      </div>
      <div id="pg-wb"></div>
    `;
    mountWorkbench(document.getElementById('pg-wb'), {
      id: 'playground',
      starter: SL.PLAYGROUND_TEMPLATES[0].code,
      showTemplates: true
    });
  }

  function renderAssessment(main) {
    // Minimalistic Mode: unsubmitted answers survive a reload.
    const answerDraft = MM.draft('sas:assessment');
    const answers = (MM.get() && answerDraft.load()) || {};
    let submitted = false;

    function draw() {
      let score = 0;
      if (submitted) {
        SL.ASSESSMENT.forEach(q => { if (answers[q.id] === q.answer) score++; });
      }
      main.innerHTML = `
        <div class="page-header">
          <div class="page-eyebrow">🎓 Beginner Assessment</div>
          <h1>SAS Readiness Check (10 Questions)</h1>
          <p class="muted">Test your practical SAS instincts across DATA steps, missing values, joins, PROC SQL, and reporting.</p>
        </div>
        ${submitted ? `
          <div class="hero-card" style="padding:20px;margin-bottom:20px;">
            <h2 style="margin:0 0 6px;">Your Score: ${score} / ${SL.ASSESSMENT.length} (${Math.round((score / SL.ASSESSMENT.length) * 100)}%)</h2>
            <p class="muted" style="margin:0;">${score >= 8 ? '🎉 SAS Ready! You have mastered the core 80/20 of real-world SAS data manipulation.' : 'Good effort! Review the explanations below and revisit the linked modules.'}</p>
          </div>
        ` : ''}
        ${SL.ASSESSMENT.map((q, idx) => `
          <div class="quiz-card">
            <div class="detail-label">Question ${idx + 1} • ${esc(q.module)}</div>
            <div style="font-weight:600;white-space:pre-wrap;margin-bottom:10px;">${esc(q.question)}</div>
            ${q.options.map((opt, oi) => {
              let cls = 'quiz-option';
              if (submitted) {
                if (oi === q.answer) cls += ' correct';
                else if (answers[q.id] === oi) cls += ' wrong';
              } else if (answers[q.id] === oi) cls += ' selected';
              return `<button type="button" class="${cls}" data-q="${q.id}" data-o="${oi}">${esc(opt)}</button>`;
            }).join('')}
            ${submitted ? `<div class="callout intuition" style="margin-top:10px;margin-bottom:0;"><strong>Explanation:</strong> ${esc(q.explanation)}</div>` : ''}
          </div>
        `).join('')}
        <div class="toolbar-group">
          <button type="button" class="btn btn-primary" id="submit-quiz-btn">Submit Assessment</button>
          <button type="button" class="btn btn-secondary" id="retake-quiz-btn">Retake</button>
        </div>
      `;

      main.querySelectorAll('.quiz-option').forEach(btn => {
        btn.addEventListener('click', () => {
          if (submitted) return;
          answers[btn.dataset.q] = parseInt(btn.dataset.o, 10);
          if (MM.get()) answerDraft.save(answers);
          draw();
        });
      });
      document.getElementById('submit-quiz-btn').addEventListener('click', () => {
        submitted = true;
        answerDraft.clear();
        let sc = 0;
        SL.ASSESSMENT.forEach(q => { if (answers[q.id] === q.answer) sc++; });
        state.assessmentScore = sc;
        saveProgress();
        draw();
      });
      document.getElementById('retake-quiz-btn').addEventListener('click', () => {
        Object.keys(answers).forEach(k => delete answers[k]);
        submitted = false;
        draw();
      });
    }
    draw();
  }

  function renderRules(main) {
    main.innerHTML = `
      <div class="page-header">
        <div class="page-eyebrow">⭐ Deliverable #7 • Knowledge Compression</div>
        <h1>Everything You Really Need To Remember About SAS</h1>
        <p class="muted">Memorise these 10 rules and you can confidently handle 80% of daily SAS data manipulation work.</p>
      </div>
      <div class="cards-2col">
        ${SL.GOLDEN_RULES.map(r => `
          <div class="rule-card">
            <div style="display:flex;align-items:center;margin-bottom:8px;">
              <span class="rule-num">${r.num}</span>
              <strong style="font-size:0.98rem;">${esc(r.title)}</strong>
            </div>
            <p class="muted" style="margin:0 0 10px;font-size:0.86rem;">${esc(r.detail)}</p>
            <pre class="mini-code" style="margin:0;">${esc(r.code)}</pre>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderCheatSheetView(main) {
    main.innerHTML = `
      <div class="page-header" style="display:flex;justify-content:space-between;align-items:flex-end;flex-wrap:wrap;gap:12px;">
        <div>
          <div class="page-eyebrow">📄 Deliverable #3 • Single A4 Page</div>
          <h1>One-Page Printable SAS Cheat Sheet</h1>
          <p class="muted" style="margin:0;">Engineered to fit cleanly on ONE single A4 page for your desk or PDF reference.</p>
        </div>
        <div class="toolbar-group">
          <a href="cheatsheet.html" target="_blank" class="btn btn-primary">🖨️ Open &amp; Print Single A4 Sheet</a>
        </div>
      </div>
      <iframe src="cheatsheet.html" title="One-Page SAS Cheat Sheet" style="width:100%;height:1180px;border:1px solid var(--border);border-radius:12px;background:#1e293b;"></iframe>
    `;
  }

  // ---- Dataset Explorer Modal ----
  function setupDatasetModal() {
    const modal = document.getElementById('datasets-modal');
    const tabs = document.getElementById('dataset-modal-tabs');
    const body = document.getElementById('dataset-modal-body');
    const names = Object.keys(SL.DATASETS);

    function showDs(name) {
      const ds = SL.DATASETS[name];
      tabs.innerHTML = names.map(n => `<button type="button" class="pill-btn ${n === name ? 'active' : ''}" data-ds="${n}">work.${n} (${SL.DATASETS[n].rows.length})</button>`).join('');
      tabs.querySelectorAll('.pill-btn').forEach(b => b.addEventListener('click', () => showDs(b.dataset.ds)));
      const colTypes = {};
      ds.columns.forEach(c => { colTypes[c.name] = c.type; });
      body.innerHTML = `
        <p class="muted" style="margin-top:0;">${esc(ds.description)}</p>
        ${renderTableHtml(ds.columns.map(c => c.name), ds.rows, null, colTypes)}
      `;
    }

    document.querySelectorAll('#open-datasets-btn, [data-open-datasets]').forEach(b => b.addEventListener('click', () => {
      showDs('claims');
      modal.classList.remove('hidden');
    }));
    document.addEventListener('keydown', (e) => { if (MM.get() && e.key === 'Escape' && !modal.classList.contains('hidden')) modal.classList.add('hidden'); });
    document.getElementById('close-datasets-btn').addEventListener('click', () => modal.classList.add('hidden'));
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.classList.add('hidden'); });
  }

  // ---- Router ----
  function route() {
    const main = document.getElementById('main-content');
    const r = currentRoute();
    // Close mobile sidebar on navigate
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-backdrop').classList.remove('open');

    if (r === 'home') renderHome(main);
    else if (r === 'mental-model') renderMentalModel(main);
    else if (r.startsWith('module/')) renderModule(main, r.split('/')[1]);
    else if (r === 'exercises') renderExercises(main);
    else if (r === 'playground') renderPlayground(main);
    else if (r === 'assessment') renderAssessment(main);
    else if (r === 'rules') renderRules(main);
    else if (r === 'cheatsheet') renderCheatSheetView(main);
    else renderHome(main);

    renderSidebar();
    window.scrollTo(0, 0);
  }

  // ---- Automated Self-Test Helper (for browser verification) ----
  SL.runSelfTest = function () {
    const failures = [];
    let total = 0;

    SL.MODULES.forEach(m => {
      m.concepts.forEach(c => {
        if (c.practice) {
          total++;
          const res = SL.Engine.run(c.practice.solution);
          const check = c.practice.validate(res);
          if (!check.pass) failures.push({ id: c.practice.id, msg: check.msg, log: res.log });
        }
      });
    });

    SL.EXERCISES.forEach(ex => {
      total++;
      const res = SL.Engine.run(ex.solution);
      const check = ex.validate(res);
      if (!check.pass) failures.push({ id: ex.id, msg: check.msg, log: res.log });
    });

    return { total, passed: total - failures.length, failed: failures.length, failures };
  };

  // ---- Init ----
  document.addEventListener('DOMContentLoaded', () => {
    applyTheme();
    updateProgressUI();
    setupDatasetModal();

    if (window.EODesign) window.EODesign.picker(document.getElementById('design-btn'));
    if (window.EODesign) window.EODesign.picker(document.getElementById('design-btn-2'));
    document.getElementById('theme-toggle').addEventListener('click', () => {
      state.theme = state.theme === 'dark' ? 'light' : 'dark';
      applyTheme();
      saveProgress();
    });

    document.getElementById('mobile-menu-btn').addEventListener('click', () => {
      document.getElementById('sidebar').classList.toggle('open');
      document.getElementById('sidebar-backdrop').classList.toggle('open');
    });
    document.getElementById('sidebar-backdrop').addEventListener('click', () => {
      document.getElementById('sidebar').classList.remove('open');
      document.getElementById('sidebar-backdrop').classList.remove('open');
    });

    document.getElementById('reset-progress-btn').addEventListener('click', () => {
      const fresh = { completedModules: [], completedPractices: [], completedExercises: [], assessmentScore: null, theme: state.theme };
      if (MM.get()) {
        // Minimalistic Mode: no pop-up; reset at once and offer Undo.
        const before = state;
        state = fresh;
        saveProgress();
        route();
        MM.undo('Progress reset.', () => { state = before; saveProgress(); route(); });
      } else if (confirm('Reset all module, exercise, and assessment progress?')) {
        state = fresh;
        saveProgress();
        route();
      }
    });

    window.addEventListener('hashchange', route);
    route();
  });
})();

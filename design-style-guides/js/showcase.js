/* ============================================================================
   5 Website Design Style Guides — Interactive Visual Showcase Controller
   ============================================================================ */
(function () {
  const stage = document.getElementById('stage');
  const stageOuter = document.getElementById('stage-outer');
  const toastEl = document.getElementById('copy-toast');
  let toastTimer = null;

  function showToast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 1800);
  }

  function copyHex(hex) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(hex).catch(() => {});
    }
    showToast(`Copied ${hex}`);
  }

  // ---- Style Metadata & Tokens ----
  const STYLES = [
    {
      id: 'chrono',
      num: '01 · Minimalist Futurist',
      name: 'Chrono Swiss',
      desc: 'Swiss International Typographic grid + AI telemetry. 95% monochrome chalk & ink with 5% Cherenkov Chartreuse voltage.',
      quirk: 'Live Grid Crosshair + [G] Overlay',
      previewBg: '#F7F7F5', previewColor: '#0A0A0B', previewFont: "'Space Grotesk', sans-serif",
      swatches: [
        { name: 'Obsidian Ink', hex: '#0A0A0B', role: 'Primary' },
        { name: 'Carbon Slate', hex: '#161618', role: 'Dark Surface' },
        { name: 'Cherenkov Chartreuse', hex: '#CCFF00', role: 'Unexpected Accent' },
        { name: 'Deep Moss Signal', hex: '#3B4D00', role: 'AA Accent Text' },
        { name: 'Archival Chalk', hex: '#F7F7F5', role: 'Canvas' },
        { name: 'Signal Zinc', hex: '#D4D4D8', role: 'Hairline Grid' }
      ],
      typeRows: [
        { label: 'Display · 76px', font: "'Space Grotesk', sans-serif", size: '2.6rem', weight: 700, sample: 'Inference in 14ms.' },
        { label: 'H2 · 36px', font: "'Space Grotesk', sans-serif", size: '1.7rem', weight: 600, sample: 'Zero-trust architecture' },
        { label: 'Body · 16px', font: "'Inter', sans-serif", size: '1rem', weight: 400, sample: 'Deterministic pipelines built for regulated enterprise teams.' },
        { label: 'Mono · 12px', font: "'JetBrains Mono', monospace", size: '0.78rem', weight: 500, sample: 'SYS_OK // LATENCY: 14.2MS // COL 07/12' }
      ]
    },
    {
      id: 'marginalia',
      num: '02 · Playful Executive',
      name: 'The Marginalia Boardroom',
      desc: 'Financial Times editorial gravitas on warm vellum paper, punctuated by highlighter marigold sweeps and cheeky margin footnotes.',
      quirk: 'Clickable Editor Margin Notes ¹ ²',
      previewBg: '#FAF7F2', previewColor: '#111E2D', previewFont: "'Newsreader', serif",
      swatches: [
        { name: 'Oxford Navy', hex: '#111E2D', role: 'Primary' },
        { name: 'Oxblood Burgundy', hex: '#6E1E2B', role: 'Editorial Accent' },
        { name: 'Highlighter Marigold', hex: '#FACC15', role: 'Playful Highlight' },
        { name: 'Pale Butter', hex: '#FEF3C7', role: 'Soft Tint' },
        { name: 'Warm Vellum', hex: '#FAF7F2', role: 'Canvas' },
        { name: 'Sanded Cream', hex: '#F2ECE1', role: 'Secondary Surface' }
      ],
      typeRows: [
        { label: 'Display · 68px', font: "'Newsreader', serif", size: '2.5rem', weight: 500, sample: 'Strategy built for realists.' },
        { label: 'H2 · 34px', font: "'Newsreader', serif", size: '1.65rem', weight: 500, sample: 'Quarterly executive briefing' },
        { label: 'Body · 17px', font: "'Plus Jakarta Sans', sans-serif", size: '1rem', weight: 400, sample: 'Clear decisions backed by auditable models and human candor.' },
        { label: 'Footnote · 13px', font: "'IBM Plex Mono', monospace", size: '0.8rem', weight: 400, sample: '[1] Verified across 42 enterprise boardrooms.' }
      ]
    },
    {
      id: 'phosphor',
      num: '03 · Neo-Retro Tech',
      name: 'Phosphor & Putty',
      desc: 'Modern Retina craft meets 1990s workstation ergonomics: titanium putty, pinstripe window chrome, hard offset shadows, and hyperlink cobalt.',
      quirk: 'Window-Shade [—] + ⌘K Command Bar',
      previewBg: '#E8E6DF', previewColor: '#141413', previewFont: "'Space Grotesk', sans-serif",
      swatches: [
        { name: 'Terminal Ink', hex: '#141413', role: 'Primary Frame' },
        { name: 'Hyperlink Cobalt', hex: '#0033CC', role: 'Primary CTA' },
        { name: 'Phosphor Emerald', hex: '#009E54', role: 'Live Status' },
        { name: 'Floppy Amber', hex: '#E85D04', role: 'Warm Pop' },
        { name: 'Workstation Putty', hex: '#E8E6DF', role: 'Desktop Canvas' },
        { name: 'Pure Paper', hex: '#FAF9F6', role: 'Window Surface' }
      ],
      typeRows: [
        { label: 'Display · 62px', font: "'Space Grotesk', sans-serif", size: '2.4rem', weight: 700, sample: 'Software that feels instant.' },
        { label: 'H2 · 30px', font: "'Space Grotesk', sans-serif", size: '1.55rem', weight: 600, sample: 'Direct keyboard ergonomics' },
        { label: 'Body · 16px', font: "'IBM Plex Sans', sans-serif", size: '1rem', weight: 400, sample: 'Zero bloat, crisp 1px frames, and honest clickable controls.' },
        { label: 'Chrome · 12px', font: "'IBM Plex Mono', monospace", size: '0.78rem', weight: 600, sample: 'READY | UTF-8 | ⌘K COMMAND PALETTE' }
      ]
    },
    {
      id: 'travertine',
      num: '04 · Organic Premium',
      name: 'Travertine & Moss',
      desc: 'Architectural calm inspired by Japanese pottery and Nordic stone. Honed travertine, deep lichen, terracotta accents, and sunlit radial warmth.',
      quirk: 'Time-of-Day Sunlight Shift Dial',
      previewBg: '#F6F3EC', previewColor: '#1C2E26', previewFont: "'Instrument Serif', serif",
      swatches: [
        { name: 'Deep Lichen', hex: '#1C2E26', role: 'Primary' },
        { name: 'Sage Eucalyptus', hex: '#4A6657', role: 'Secondary' },
        { name: 'Sun-Baked Terracotta', hex: '#C4633E', role: 'Warm Accent' },
        { name: 'Golden Hour Sand', hex: '#E9D7C0', role: 'Sunlight Aura' },
        { name: 'Honed Travertine', hex: '#F6F3EC', role: 'Canvas' },
        { name: 'Forest Canopy', hex: '#14221C', role: 'Deep Band' }
      ],
      typeRows: [
        { label: 'Display · 72px', font: "'Instrument Serif', serif", size: '2.8rem', weight: 400, sample: 'Financial calm, crafted to last.' },
        { label: 'H2 · 38px', font: "'Instrument Serif', serif", size: '1.85rem', weight: 400, sample: 'Unhurried precision' },
        { label: 'Body · 16.5px', font: "'Plus Jakarta Sans', sans-serif", size: '1rem', weight: 400, sample: 'Generous negative space and honest tactile surfaces.' },
        { label: 'Label · 11.5px', font: "'IBM Plex Mono', monospace", size: '0.74rem', weight: 400, sample: 'NO. 01 — BOTANICAL ARCHITECTURE' }
      ]
    },
    {
      id: 'specimen',
      num: '05 · Creative Laboratory',
      name: 'Specimen Lab 04',
      desc: 'Controlled visual chaos on a 32px engineering graph-paper grid: risograph Cyan/Magenta overprints, tilted Volt stickers, and live lab controls.',
      quirk: 'Live Chaos Slider (0% → 100%)',
      previewBg: '#FAFAFC', previewColor: '#121318', previewFont: "'Syne', sans-serif",
      swatches: [
        { name: 'Lab Graphite', hex: '#121318', role: 'Primary' },
        { name: 'Blueprint Cyan', hex: '#00A3FF', role: 'Secondary 1' },
        { name: 'Riso Magenta', hex: '#FF2E88', role: 'Secondary 2' },
        { name: 'Isotope Volt', hex: '#FFE600', role: 'Sticker Accent' },
        { name: 'Ultraviolet Lab', hex: '#6C2BD9', role: 'Overprint' },
        { name: 'Lab Coat White', hex: '#FAFAFC', role: 'Graph Canvas' }
      ],
      typeRows: [
        { label: 'Display · 84px', font: "'Syne', sans-serif", size: '2.6rem', weight: 800, sample: 'Interfaces that think.' },
        { label: 'H2 · 38px', font: "'Syne', sans-serif", size: '1.65rem', weight: 700, sample: 'Controlled visual chaos' },
        { label: 'Body · 16px', font: "'Inter', sans-serif", size: '1rem', weight: 400, sample: 'Experimental AI prototypes anchored to an exact 8px grid.' },
        { label: 'Stamp · 11px', font: "'Space Mono', monospace", size: '0.74rem', weight: 700, sample: 'EXP-2026-04 // SEED #8492 // PUBLIC BETA' }
      ]
    }
  ];

  // ---- Shared Spec Sheet Renderer ----
  function renderSpecSheet(style, compHtml) {
    return `
      <section class="spec-section">
        <div class="spec-inner">
          <div class="spec-kicker">Design System Tokens · Click any swatch to copy Hex</div>
          <h2 class="spec-heading" style="font-family:${style.previewFont}">${style.name} — Visual System</h2>

          <div class="swatch-grid">
            ${style.swatches.map(s => `
              <button type="button" class="swatch-card" data-copy="${s.hex}">
                <div class="swatch-color" style="background:${s.hex}"></div>
                <div class="swatch-info">
                  <span class="swatch-name">${s.name}</span>
                  <span class="swatch-hex">${s.hex} · ${s.role}</span>
                </div>
              </button>
            `).join('')}
          </div>

          <div class="spec-kicker">Live Typography Scale</div>
          <div class="type-specimen">
            ${style.typeRows.map(t => `
              <div class="type-row">
                <span style="font-family:${t.font};font-size:${t.size};font-weight:${t.weight};line-height:1.15;">${t.sample}</span>
                <span class="type-meta">${t.label}</span>
              </div>
            `).join('')}
          </div>

          <div class="spec-kicker">Interactive Component Kit</div>
          <div class="comp-strip">${compHtml}</div>
        </div>
      </section>
    `;
  }

  // ---- 0. OVERVIEW GALLERY ----
  function renderOverview() {
    stage.innerHTML = `
      <div class="overview-wrap">
        <div class="overview-hero">
          <h1>5 Website Design Style Guides — Visual Gallery</h1>
          <p>Compare all 5 distinct brand directions side-by-side in their real fonts and palettes. Click any card to inspect its live example homepage, interactive quirky element, click-to-copy swatches, and responsive 390px mobile preview.</p>
        </div>
        <div class="overview-grid">
          ${STYLES.map(s => `
            <a href="#${s.id}" class="ov-card">
              <div class="ov-preview" style="background:${s.previewBg};color:${s.previewColor};">
                <div style="font-family:'JetBrains Mono',monospace;font-size:0.68rem;text-transform:uppercase;letter-spacing:0.08em;opacity:0.75;">${s.num}</div>
                <div style="font-family:${s.previewFont};font-size:1.75rem;line-height:1.05;font-weight:700;">${s.name}</div>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:0.72rem;font-weight:700;padding:4px 10px;border-radius:${s.id === 'chrono' ? '0' : (s.id === 'travertine' || s.id === 'specimen' ? '99px' : '4px')};background:${s.swatches[0].hex};color:${s.previewBg};">Explore →</span>
                  <span style="font-family:'JetBrains Mono',monospace;font-size:0.66rem;padding:3px 7px;background:${s.swatches[2].hex};color:#0A0A0B;font-weight:700;">${s.quirk}</span>
                </div>
              </div>
              <div class="ov-meta">
                <div class="ov-meta-top">
                  <span class="ov-num">${s.num}</span>
                  <div class="ov-swatches">${s.swatches.slice(0, 4).map(c => `<span class="ov-dot" style="background:${c.hex}" title="${c.name} ${c.hex}"></span>`).join('')}</div>
                </div>
                <h2 class="ov-title">${s.name}</h2>
                <p class="ov-desc">${s.desc}</p>
                <div class="ov-cta">Open Interactive Preview →</div>
              </div>
            </a>
          `).join('')}
        </div>
      </div>
    `;
  }

  // ---- 1. CHRONO SWISS ----
  function renderChrono() {
    const s = STYLES[0];
    stage.innerHTML = `
      <div class="theme-chrono" id="chrono-root">
        <div class="ch-frame">
          <div class="ch-grid-overlay">${Array(12).fill('<div class="ch-grid-col"></div>').join('')}</div>
          <nav class="ch-nav">
            <div class="ch-logo"><span class="ch-dot"></span>KINETIC // OS</div>
            <div class="ch-links"><span>Engine</span><span>Security</span><span>Benchmarks</span><span>Docs</span></div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="ch-btn ghost" id="ch-grid-btn">Grid [G]</button>
              <button type="button" class="ch-btn">Deploy ↗</button>
            </div>
          </nav>

          <section class="ch-hero">
            <div class="ch-hero-left">
              <div class="ch-mono">[00] SWISS PRECISION · AI INFRASTRUCTURE</div>
              <h1 class="ch-h1">Autonomous systems for regulated industries.</h1>
              <p style="max-width:480px;color:#3F3F46;margin:0 0 24px;">Deterministic model routing, cryptographic audit logs, and 14ms inference across global edge nodes.</p>
              <div style="display:flex;gap:10px;flex-wrap:wrap;">
                <button type="button" class="ch-btn">Start Evaluation ↗</button>
                <button type="button" class="ch-btn ghost">Read Spec v2.4</button>
              </div>
            </div>
            <div class="ch-hero-right">
              <div class="ch-mono" style="color:#CCFF00;">● LIVE_TELEMETRY · ZURICH-01</div>
              <div class="ch-telemetry" style="margin:20px 0;">
                <div>P99_LATENCY ...... <span class="ch-acid">14.2 ms</span></div>
                <div>AUDIT_HASH ....... <span class="ch-acid">VERIFIED</span></div>
                <div>THROUGHPUT ....... 48,200 req/s</div>
                <div>UPTIME_365D ...... 99.998%</div>
              </div>
              <div class="ch-mono" style="color:#71717A;">PRESS [G] TO INSPECT 12-COL SWISS GRID</div>
            </div>
          </section>

          <section class="ch-bento">
            <div class="ch-cell"><div class="ch-mono">[01] SPEED</div><h3>14ms Deterministic Edge</h3><p style="font-size:0.88rem;color:#52525B;margin:0;">Zero cold starts. Hardware-pinned inference kernels with predictable latency bounds.</p></div>
            <div class="ch-cell"><div class="ch-mono">[02] AUDIT</div><h3>Cryptographic Trace</h3><p style="font-size:0.88rem;color:#52525B;margin:0;">Every prompt, policy check, and output is signed and replayable for regulators.</p></div>
            <div class="ch-cell"><div class="ch-mono">[03] CONTROL</div><h3>Zero-Trust Isolation</h3><p style="font-size:0.88rem;color:#52525B;margin:0;">Single-tenant enclaves with customer-managed keys and zero training retention.</p></div>
          </section>

          ${renderSpecSheet(s, `
            <div class="ch-cell" style="border:1px solid #D4D4D8;">
              <div class="ch-mono" style="margin-bottom:10px;">Buttons (Hover for Polarity Flip)</div>
              <div style="display:flex;gap:8px;flex-wrap:wrap;">
                <button type="button" class="ch-btn">Primary ↗</button>
                <button type="button" class="ch-btn ghost">Secondary</button>
              </div>
            </div>
            <div class="ch-cell" style="border:1px solid #D4D4D8;">
              <div class="ch-mono" style="margin-bottom:6px;">API Key Input (Focus for Chartreuse Ring)</div>
              <input type="text" class="ch-input" placeholder="sk_live_zurich_9402..." />
            </div>
          `)}
        </div>
        <div class="ch-hud" id="ch-hud"><span>X: 0000 · Y: 0000 · COL 01/12</span><button type="button" class="ch-btn" style="padding:3px 7px;font-size:0.65rem;" id="ch-hud-grid">GRID [G]</button></div>
      </div>
    `;

    const root = document.getElementById('chrono-root');
    const hudSpan = document.querySelector('#ch-hud span');
    const toggleGrid = () => root.classList.toggle('show-grid');
    document.getElementById('ch-grid-btn').addEventListener('click', toggleGrid);
    document.getElementById('ch-hud-grid').addEventListener('click', toggleGrid);
    root.addEventListener('mousemove', (e) => {
      const col = Math.min(12, Math.max(1, Math.ceil((e.clientX / window.innerWidth) * 12)));
      hudSpan.textContent = `X: ${String(e.clientX).padStart(4, '0')} · Y: ${String(e.clientY).padStart(4, '0')} · COL ${String(col).padStart(2, '0')}/12`;
    });
    window._activeKeyHandler = (e) => {
      if ((e.key === 'g' || e.key === 'G') && document.activeElement.tagName !== 'INPUT') toggleGrid();
    };
  }

  // ---- 2. THE MARGINALIA BOARDROOM ----
  function renderMarginalia() {
    const s = STYLES[1];
    stage.innerHTML = `
      <div class="theme-marginalia">
        <div class="mg-wrap">
          <nav class="mg-nav">
            <div class="mg-logo">Alder &amp; Co.</div>
            <div style="display:flex;gap:12px;align-items:center;">
              <button type="button" class="mg-btn sec">Client Dossier</button>
              <button type="button" class="mg-btn">Book a Briefing</button>
            </div>
          </nav>

          <section class="mg-grid">
            <div>
              <div class="mg-kicker">ISSUE NO. 14 · EXECUTIVE OPERATING SYSTEM</div>
              <h1 class="mg-h1">Strategy software built for people who <span class="mg-hl">hate strategy software.</span><button type="button" class="mg-sup active" data-note="1" aria-label="Read margin note 1">1</button></h1>
              <p style="font-size:1.08rem;color:#3E4C59;max-width:580px;line-height:1.65;">
                Board-ready forecasting, capital allocation, and regulatory audit trails with <strong>99.99% uptime</strong><button type="button" class="mg-sup" data-note="2" aria-label="Read margin note 2">2</button>—without a single bloated slide deck.
              </p>
              <div style="display:flex;gap:12px;margin-top:24px;flex-wrap:wrap;">
                <button type="button" class="mg-btn">Request Private Demo</button>
                <button type="button" class="mg-btn sec">Read the 2026 Report</button>
              </div>
            </div>
            <aside class="mg-rail">
              <div class="mg-kicker">Editor's Margin Notes</div>
              <div class="mg-note active" data-note-card="1">
                <strong style="color:#6E1E2B;">¹ Editorial Note:</strong> Yes, we actually sat through 400 hours of quarterly board meetings so your Monday morning doesn't have to feel like one.
              </div>
              <div class="mg-note" data-note-card="2">
                <strong style="color:#6E1E2B;">² On 99.99% Uptime:</strong> The remaining 0.01% is four minutes a month, usually while our CTO nervously refreshes Grafana at 3 a.m.
              </div>
            </aside>
          </section>

          <div class="mg-double-rule"></div>

          <section class="mg-metrics">
            <div class="mg-card"><div class="mg-kicker">CLOSE VELOCITY</div><div style="font-family:'Newsreader',serif;font-size:2.3rem;margin:6px 0;">3.4× faster</div><div style="font-size:0.84rem;color:#64748B;">Average reduction in monthly board-pack preparation.</div></div>
            <div class="mg-card"><div class="mg-kicker">AUDIT COVERAGE</div><div style="font-family:'Newsreader',serif;font-size:2.3rem;margin:6px 0;">100% traced</div><div style="font-size:0.84rem;color:#64748B;">Every figure links directly to its underlying ledger cell.</div></div>
            <div class="mg-card"><div class="mg-kicker">RETENTION</div><div style="font-family:'Newsreader',serif;font-size:2.3rem;margin:6px 0;">98.2% net</div><div style="font-size:0.84rem;color:#64748B;">Trusted by 140+ CFOs across London, Zurich, and New York.</div></div>
          </section>
        </div>

        ${renderSpecSheet(s, `
          <div class="mg-card">
            <div class="mg-kicker" style="margin-bottom:10px;">Buttons (Hover for Marigold Offset)</div>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="mg-btn">Primary Action</button>
              <button type="button" class="mg-btn sec">Secondary</button>
            </div>
          </div>
          <div class="mg-card">
            <div class="mg-kicker" style="margin-bottom:8px;">Executive Input (Focus for Warm Halo)</div>
            <input type="email" class="mg-input" placeholder="partner@alder-advisory.co.uk" />
          </div>
        `)}
      </div>
    `;

    stage.querySelectorAll('.mg-sup').forEach(btn => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.note;
        stage.querySelectorAll('.mg-sup').forEach(b => b.classList.toggle('active', b.dataset.note === id));
        stage.querySelectorAll('.mg-note').forEach(n => n.classList.toggle('active', n.dataset.noteCard === id));
      });
    });
  }

  // ---- 3. PHOSPHOR & PUTTY ----
  function renderPhosphor() {
    const s = STYLES[2];
    const tabContent = {
      engine: '01. Sub-millisecond local-first sync engine written in Rust. Zero spinners, instant offline edits.',
      api: '02. Typed REST + GraphQL endpoints with deterministic pagination and copy-paste cURL snippets.',
      security: '03. Hardware-key SSO, SOC2 Type II continuous monitoring, and immutable audit logs.'
    };
    stage.innerHTML = `
      <div class="theme-phosphor" id="ph-root">
        <div class="ph-menubar">
          <div style="display:flex;gap:16px;align-items:center;"><strong>▣ HYPERWORK.SYS</strong><span>Product</span><span>Docs</span><span>Pricing</span></div>
          <div style="display:flex;gap:10px;align-items:center;">
            <button type="button" class="ph-btn sec" style="padding:4px 10px;font-size:0.74rem;" id="ph-cmd-open">⌘K Command</button>
            <button type="button" class="ph-btn" style="padding:4px 12px;font-size:0.74rem;">Install</button>
          </div>
        </div>

        <div class="ph-wrap">
          <div class="ph-win" id="ph-hero-win">
            <div class="ph-titlebar">
              <span>● ○ ○ &nbsp; welcome.app — v4.2</span>
              <button type="button" class="ph-shade-btn" data-shade="ph-hero-win" title="Collapse/Expand window">—</button>
            </div>
            <div class="ph-win-body" style="display:grid;grid-template-columns:1.1fr 0.9fr;gap:24px;align-items:center;">
              <div>
                <h1 class="ph-h1">Software that feels instant again.</h1>
                <p style="color:#5A5954;margin:0 0 20px;">Built with crisp 1px geometry, tactile controls, and keyboard-first speed. Click the <code>—</code> button on any titlebar to shade a window, or press <strong>⌘K</strong>.</p>
                <div style="display:flex;gap:10px;flex-wrap:wrap;">
                  <button type="button" class="ph-btn">Launch Workspace</button>
                  <button type="button" class="ph-btn sec" id="ph-crt-btn">Toggle CRT Mode</button>
                </div>
              </div>
              <div class="ph-console">
                <div>$ hyperwork init --fast</div>
                <div>> Connecting to edge_lon_01 ... OK (9ms)</div>
                <div>> Syncing 14,200 records ...... DONE</div>
                <div>> Status: <span style="color:#FFE600;">ALL SYSTEMS NOMINAL</span></div>
              </div>
            </div>
          </div>

          <div class="ph-tabs">
            <button type="button" class="ph-tab active" data-ptab="engine">01. Engine</button>
            <button type="button" class="ph-tab" data-ptab="api">02. API</button>
            <button type="button" class="ph-tab" data-ptab="security">03. Security</button>
          </div>
          <div class="ph-win" style="border-top-left-radius:0;">
            <div class="ph-win-body" id="ph-tab-body" style="padding:20px;font-size:0.94rem;">${tabContent.engine}</div>
          </div>
        </div>

        ${renderSpecSheet(s, `
          <div class="ph-win" style="margin:0;">
            <div class="ph-titlebar"><span>controls.ui</span></div>
            <div class="ph-win-body" style="padding:18px;display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="ph-btn">Press Me</button>
              <button type="button" class="ph-btn sec">Cancel</button>
            </div>
          </div>
          <div class="ph-win" style="margin:0;">
            <div class="ph-titlebar"><span>input.sys</span></div>
            <div class="ph-win-body" style="padding:18px;">
              <input type="text" class="ph-input" placeholder="> enter workspace_id..." />
            </div>
          </div>
        `)}

        <!-- Working ⌘K Command Palette -->
        <div class="ph-cmd-backdrop" id="ph-cmd-modal">
          <div class="ph-win" style="width:100%;max-width:460px;margin:0;">
            <div class="ph-titlebar"><span>⌘K command_palette.sys</span><button type="button" class="ph-shade-btn" id="ph-cmd-close">×</button></div>
            <div class="ph-win-body" style="padding:18px;">
              <input type="text" class="ph-input" placeholder="Type a command..." style="margin-bottom:12px;" />
              <div style="display:flex;flex-direction:column;gap:8px;">
                <button type="button" class="ph-btn sec" style="text-align:left;" id="ph-cmd-crt">▶ Toggle CRT Phosphor Dark Mode</button>
                <button type="button" class="ph-btn sec" style="text-align:left;" id="ph-cmd-shade">▶ Shade / Unshade Hero Window</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    const root = document.getElementById('ph-root');
    const modal = document.getElementById('ph-cmd-modal');
    stage.querySelectorAll('[data-shade]').forEach(b => {
      b.addEventListener('click', () => document.getElementById(b.dataset.shade).classList.toggle('shaded'));
    });
    stage.querySelectorAll('.ph-tab').forEach(t => {
      t.addEventListener('click', () => {
        stage.querySelectorAll('.ph-tab').forEach(x => x.classList.toggle('active', x === t));
        document.getElementById('ph-tab-body').textContent = tabContent[t.dataset.ptab];
      });
    });
    document.getElementById('ph-crt-btn').addEventListener('click', () => root.classList.toggle('crt-mode'));
    document.getElementById('ph-cmd-open').addEventListener('click', () => modal.classList.add('open'));
    document.getElementById('ph-cmd-close').addEventListener('click', () => modal.classList.remove('open'));
    document.getElementById('ph-cmd-crt').addEventListener('click', () => { root.classList.toggle('crt-mode'); modal.classList.remove('open'); });
    document.getElementById('ph-cmd-shade').addEventListener('click', () => { document.getElementById('ph-hero-win').classList.toggle('shaded'); modal.classList.remove('open'); });
    window._activeKeyHandler = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); modal.classList.toggle('open'); }
      if (e.key === 'Escape') modal.classList.remove('open');
    };
  }

  // ---- 4. TRAVERTINE & MOSS ----
  function renderTravertine() {
    const s = STYLES[3];
    stage.innerHTML = `
      <div class="theme-travertine" id="tr-root" data-sun="midday">
        <div class="tr-wrap">
          <nav class="tr-nav">
            <div class="tr-logo">Solstice</div>
            <div class="tr-sun-dial" role="group" aria-label="Time of day sunlight shift">
              <button type="button" class="tr-sun-btn" data-sun="dawn">🌅 Dawn</button>
              <button type="button" class="tr-sun-btn active" data-sun="midday">☀️ Midday</button>
              <button type="button" class="tr-sun-btn" data-sun="dusk">🌇 Dusk</button>
            </div>
            <button type="button" class="tr-btn" style="padding:8px 18px;font-size:0.82rem;">Begin</button>
          </nav>

          <section class="tr-hero">
            <div>
              <div style="font-family:'IBM Plex Mono',monospace;font-size:0.74rem;letter-spacing:0.12em;color:#4A6657;text-transform:uppercase;">NO. 01 — CALM TREASURY PLATFORM</div>
              <h1 class="tr-h1">Financial <em>calm</em> for companies built to last.</h1>
              <p style="color:#5C574F;font-size:1.05rem;line-height:1.68;max-width:480px;margin:0 0 26px;">
                Switch the sunlight dial in the header to experience how warm ambient daylight subtly shifts across honed travertine stone.
              </p>
              <div style="display:flex;gap:12px;flex-wrap:wrap;">
                <button type="button" class="tr-btn">Schedule a Consultation</button>
                <button type="button" class="tr-btn sec">Explore Craft</button>
              </div>
            </div>
            <div class="tr-arch">
              <div style="font-family:'IBM Plex Mono',monospace;font-size:0.7rem;letter-spacing:0.1em;color:#4A6657;margin-bottom:8px;">PORTFOLIO HARMONY</div>
              <div style="font-family:'Instrument Serif',serif;font-size:2.4rem;line-height:1.05;">£4.82M</div>
              <div style="font-size:0.84rem;color:#5C574F;margin-top:6px;">+6.4% yield · Zero idle liquidity</div>
            </div>
          </section>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:18px;">
            <div class="tr-card"><div style="font-family:'IBM Plex Mono',monospace;font-size:0.7rem;color:#C4633E;margin-bottom:6px;">01 · MATERIALITY</div><h3 style="font-family:'Instrument Serif',serif;font-size:1.5rem;margin:0 0 6px;font-weight:400;">Unhurried clarity</h3><p style="margin:0;font-size:0.88rem;color:#5C574F;">40%+ open negative space turns dense treasury data into serene daily rituals.</p></div>
            <div class="tr-card"><div style="font-family:'IBM Plex Mono',monospace;font-size:0.7rem;color:#C4633E;margin-bottom:6px;">02 · STEWARDSHIP</div><h3 style="font-family:'Instrument Serif',serif;font-size:1.5rem;margin:0 0 6px;font-weight:400;">Built for decades</h3><p style="margin:0;font-size:0.88rem;color:#5C574F;">Timeless serif hierarchy paired with sunlit limestone surfaces and organic curves.</p></div>
          </div>
        </div>

        ${renderSpecSheet(s, `
          <div class="tr-card">
            <div style="font-size:0.74rem;font-weight:700;color:#4A6657;margin-bottom:10px;text-transform:uppercase;">Pill Buttons</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="tr-btn">Primary</button>
              <button type="button" class="tr-btn terra">Terracotta</button>
              <button type="button" class="tr-btn sec">Outline</button>
            </div>
          </div>
          <div class="tr-card">
            <div style="font-size:0.74rem;font-weight:700;color:#4A6657;margin-bottom:8px;text-transform:uppercase;">Soft Limestone Input</div>
            <input type="email" class="tr-input" placeholder="hello@solstice-studio.co" />
          </div>
        `)}
      </div>
    `;

    const root = document.getElementById('tr-root');
    stage.querySelectorAll('.tr-sun-btn').forEach(b => {
      b.addEventListener('click', () => {
        root.dataset.sun = b.dataset.sun;
        stage.querySelectorAll('.tr-sun-btn').forEach(x => x.classList.toggle('active', x === b));
      });
    });
  }

  // ---- 5. SPECIMEN LAB 04 ----
  function renderSpecimen() {
    const s = STYLES[4];
    stage.innerHTML = `
      <div class="theme-specimen" id="sp-root" style="--chaos:0.65;">
        <div class="sp-wrap">
          <nav class="sp-nav">
            <div class="sp-logo">SPECIMEN // 04</div>
            <div class="sp-chaos-box">
              <label for="sp-chaos-slider">CHAOS:</label>
              <input type="range" id="sp-chaos-slider" min="0" max="100" value="65" style="width:90px;accent-color:#121318;" />
              <span id="sp-chaos-val">65%</span>
            </div>
            <button type="button" class="sp-btn" style="padding:8px 18px;font-size:0.8rem;">Enter Lab →</button>
          </nav>

          <section style="margin-bottom:28px;">
            <div class="sp-sticker">EXP 04 · PUBLIC BETA · SEED #8492</div>
            <h1 class="sp-h1">Build interfaces that think.</h1>
            <p style="max-width:560px;color:#454959;font-size:1.02rem;margin:0 0 22px;">
              Slide the <strong>CHAOS</strong> knob in the header from <code>0%</code> (Boardroom calm) to <code>100%</code> (Full Risograph Lab) to watch stickers tilt and cyan/magenta ink layers separate live!
            </p>
            <div style="display:flex;gap:10px;flex-wrap:wrap;">
              <button type="button" class="sp-btn">Launch Prototype</button>
              <button type="button" class="sp-btn sec" id="sp-mode-btn">View: [VISUAL] / [JSON]</button>
            </div>
          </section>

          <section class="sp-chamber">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;font-family:'Space Mono',monospace;font-size:0.74rem;">
              <span style="color:#00A3FF;">● PARTICLE_CHAMBER // LIVE SANDBOX</span>
              <span style="color:#FF2E88;">TEMP: 0.72 · TOKENS/S: 184</span>
            </div>
            <div id="sp-chamber-body" style="font-family:'Space Mono',monospace;font-size:0.84rem;line-height:1.7;">
              <div>[NODE_A: Cyan] ──▶ [SYNTHESIS_CORE] ──▶ [NODE_B: Magenta]</div>
              <div style="color:#FFE600;margin-top:6px;">Output: Adaptive UI schema synthesized in 42ms.</div>
            </div>
          </section>

          <section class="sp-cards">
            <div class="sp-card" style="--tilt:-2deg;"><div class="sp-sticker" style="background:#00A3FF;margin-bottom:10px;">FIG 01</div><h3 style="font-family:'Syne',sans-serif;margin:0 0 6px;">Generative Layouts</h3><p style="margin:0;font-size:0.86rem;color:#454959;">Components that adapt grid density to live user intent.</p></div>
            <div class="sp-card" style="--tilt:1.8deg;"><div class="sp-sticker" style="background:#FF2E88;color:#fff;margin-bottom:10px;">FIG 02</div><h3 style="font-family:'Syne',sans-serif;margin:0 0 6px;">Riso Overprints</h3><p style="margin:0;font-size:0.86rem;color:#454959;">Controlled color collision grounded in crisp 1.5px graphite borders.</p></div>
            <div class="sp-card" style="--tilt:-1.5deg;"><div class="sp-sticker" style="background:#FFE600;margin-bottom:10px;">FIG 03</div><h3 style="font-family:'Syne',sans-serif;margin:0 0 6px;">Boardroom Toggle</h3><p style="margin:0;font-size:0.86rem;color:#454959;">Dial Chaos to 0% whenever enterprise procurement visits.</p></div>
          </section>
        </div>

        ${renderSpecSheet(s, `
          <div class="sp-card" style="--tilt:0deg;">
            <div style="font-family:'Space Mono',monospace;font-size:0.72rem;font-weight:700;margin-bottom:10px;">SPRING BUTTONS</div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="sp-btn">Primary</button>
              <button type="button" class="sp-btn sec">Secondary</button>
            </div>
          </div>
          <div class="sp-card" style="--tilt:0deg;">
            <div style="font-family:'Space Mono',monospace;font-size:0.72rem;font-weight:700;margin-bottom:8px;">PARAMETER INPUT</div>
            <input type="text" class="sp-input" placeholder="λ enter hypothesis..." />
          </div>
        `)}
      </div>
    `;

    const root = document.getElementById('sp-root');
    const slider = document.getElementById('sp-chaos-slider');
    const valEl = document.getElementById('sp-chaos-val');
    slider.addEventListener('input', () => {
      valEl.textContent = slider.value + '%';
      root.style.setProperty('--chaos', (slider.value / 100).toFixed(2));
    });
    let jsonMode = false;
    document.getElementById('sp-mode-btn').addEventListener('click', () => {
      jsonMode = !jsonMode;
      document.getElementById('sp-chamber-body').innerHTML = jsonMode
        ? `<pre style="margin:0;color:#00A3FF;">{\n  "experiment": "SPECIMEN_04",\n  "chaos": ${(slider.value / 100).toFixed(2)},\n  "latency_ms": 42,\n  "status": "HYPOTHESIS_ACCEPTED"\n}</pre>`
        : `<div>[NODE_A: Cyan] ──▶ [SYNTHESIS_CORE] ──▶ [NODE_B: Magenta]</div><div style="color:#FFE600;margin-top:6px;">Output: Adaptive UI schema synthesized in 42ms.</div>`;
    });
  }

  // ---- Router ----
  function route() {
    window._activeKeyHandler = null;
    const r = (location.hash || '#overview').replace(/^#/, '') || 'overview';
    document.querySelectorAll('.sw-tab').forEach(a => a.classList.toggle('active', a.dataset.route === r));

    if (r === 'chrono') renderChrono();
    else if (r === 'marginalia') renderMarginalia();
    else if (r === 'phosphor') renderPhosphor();
    else if (r === 'travertine') renderTravertine();
    else if (r === 'specimen') renderSpecimen();
    else renderOverview();

    stage.querySelectorAll('[data-copy]').forEach(btn => {
      btn.addEventListener('click', () => copyHex(btn.dataset.copy));
    });
    window.scrollTo(0, 0);
  }

  document.addEventListener('keydown', (e) => {
    if (window._activeKeyHandler) window._activeKeyHandler(e);
  });

  document.querySelectorAll('.vp-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.vp-btn').forEach(b => b.classList.toggle('active', b === btn));
      stageOuter.classList.toggle('mobile-preview', btn.dataset.vp === 'mobile');
    });
  });

  window.addEventListener('hashchange', route);
  route();
})();

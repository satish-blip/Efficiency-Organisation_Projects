import { useEffect, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';

interface WalkthroughStep {
  num: number;
  shortTitle: string;
  caption: string;
  cursor: { x: number; y: number };
}

const STEPS: WalkthroughStep[] = [
  {
    num: 1,
    shortTitle: 'Swimlane',
    caption: '1. Drag a Swimlane from the left Palette onto the blank canvas to organize stages.',
    cursor: { x: 250, y: 74 },
  },
  {
    num: 2,
    shortTitle: 'Add Blocks',
    caption: '2. Drag or click actuarial blocks (Base Rate, Factor Table, Formula Calc) into the lane.',
    cursor: { x: 432, y: 152 },
  },
  {
    num: 3,
    shortTitle: 'Connect',
    caption: '3. Drag from a blue handle (●) to connect blocks, then click any arrow to add a branch label.',
    cursor: { x: 358, y: 146 },
  },
  {
    num: 4,
    shortTitle: 'Edit Formula',
    caption: '4. Click any node to edit its Formula, Data Grain, Factor Rows, or Treaty Terms in the Inspector.',
    cursor: { x: 604, y: 142 },
  },
  {
    num: 5,
    shortTitle: 'Group Subflow',
    caption: '5. Shift+Drag to select 2+ nodes and press Ctrl/Cmd+G to wrap them in a collapsible Subflow.',
    cursor: { x: 382, y: 94 },
  },
  {
    num: 6,
    shortTitle: 'Export Excel',
    caption: '6. Click Export Excel to download native editable DrawingML shapes + a Logic Table sheet.',
    cursor: { x: 564, y: 20 },
  },
];

export function ScratchWalkthroughSvg() {
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(true);

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setStepIndex((prev) => (prev + 1) % STEPS.length);
    }, 3200);
    return () => clearInterval(id);
  }, [playing]);

  const active = STEPS[stepIndex];
  const s = active.num; // 1..6

  return (
    <div className="overflow-hidden rounded-xl border border-border bg-background shadow-xs">
      {/* SVG Stage */}
      <div className="relative w-full bg-card">
        <svg
          viewBox="0 0 680 265"
          className="block h-auto w-full select-none"
          role="img"
          aria-label={`Animated walkthrough: ${active.caption}`}
        >
          <defs>
            <pattern id="afs-help-dots" width="14" height="14" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="var(--border)" />
            </pattern>
            <marker
              id="afs-help-arrow"
              viewBox="0 0 10 10"
              refX="8.5"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill="#2563eb" />
            </marker>
          </defs>

          {/* Mini Studio Chrome */}
          <rect x="0" y="0" width="680" height="265" fill="var(--background)" />
          {/* Top Bar */}
          <rect x="0" y="0" width="680" height="36" fill="var(--card)" />
          <line x1="0" y1="36" x2="680" y2="36" stroke="var(--border)" strokeWidth="1" />
          <rect x="12" y="9" width="18" height="18" rx="4" fill="#1d4ed8" />
          <text x="21" y="21.5" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#ffffff" fontFamily="Inter,system-ui,sans-serif">
            AF
          </text>
          <text x="38" y="21.5" fontSize="10.5" fontWeight="700" fill="var(--foreground)" fontFamily="Inter,system-ui,sans-serif">
            Personal Auto Rating (Blank Slate)
          </text>

          {/* Export Excel Button in Mini Top Bar */}
          <g>
            <rect
              x="522"
              y="7"
              width="86"
              height="22"
              rx="6"
              fill={s === 6 ? '#059669' : '#1d4ed8'}
              style={{ transition: 'fill 300ms ease' }}
            />
            <text x="565" y="21" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#ffffff" fontFamily="Inter,system-ui,sans-serif">
              Export Excel
            </text>
            {s === 6 && (
              <rect x="519" y="4" width="92" height="28" rx="8" fill="none" stroke="#10b981" strokeWidth="2" opacity="0.85">
                <animate attributeName="opacity" values="0.9;0.2;0.9" dur="1.2s" repeatCount="indefinite" />
              </rect>
            )}
          </g>
          <rect x="616" y="7" width="52" height="22" rx="6" fill="var(--background)" stroke="var(--border)" />
          <text x="642" y="21" textAnchor="middle" fontSize="9" fontWeight="600" fill="var(--muted-foreground)" fontFamily="Inter,system-ui,sans-serif">
            Layout
          </text>

          {/* Left Mini Node Palette */}
          <rect x="0" y="36" width="112" height="229" fill="var(--sidebar)" />
          <line x1="112" y1="36" x2="112" y2="265" stroke="var(--border)" strokeWidth="1" />
          <text x="10" y="54" fontSize="8" fontWeight="700" fill="var(--muted-foreground)" fontFamily="Inter,system-ui,sans-serif">
            NODE PALETTE
          </text>
          {[
            { y: 64, label: 'Swimlane', dot: '#475569', hi: s === 1 },
            { y: 94, label: 'Base Rate', dot: '#2563eb', hi: s === 2 },
            { y: 124, label: 'Factor Table', dot: '#2563eb', hi: s === 2 },
            { y: 154, label: 'Formula Calc', dot: '#2563eb', hi: s === 2 },
            { y: 184, label: 'Subflow', dot: '#0891b2', hi: s === 5 },
          ].map((item) => (
            <g key={item.label}>
              <rect
                x="8"
                y={item.y}
                width="96"
                height="24"
                rx="6"
                fill="var(--card)"
                stroke={item.hi ? '#2563eb' : 'var(--border)'}
                strokeWidth={item.hi ? 1.8 : 1}
              />
              <circle cx="19" cy={item.y + 12} r="3.2" fill={item.dot} />
              <text x="27" y={item.y + 15} fontSize="9.5" fontWeight="600" fill="var(--foreground)" fontFamily="Inter,system-ui,sans-serif">
                {item.label}
              </text>
            </g>
          ))}

          {/* Right Mini Inspector */}
          <rect x="536" y="36" width="144" height="229" fill="var(--sidebar)" />
          <line x1="536" y1="36" x2="536" y2="265" stroke="var(--border)" strokeWidth="1" />
          <text x="546" y="54" fontSize="8" fontWeight="700" fill="var(--muted-foreground)" fontFamily="Inter,system-ui,sans-serif">
            INSPECTOR
          </text>
          <rect x="546" y="64" width="124" height="24" rx="5" fill="var(--card)" stroke="var(--border)" />
          <text x="553" y="79" fontSize="9" fontWeight="600" fill="var(--foreground)" fontFamily="Inter,system-ui,sans-serif">
            {s >= 4 ? 'R-30 · Pure Prem' : s >= 2 ? 'Select a node…' : 'Blank Diagram'}
          </text>

          <text x="546" y="106" fontSize="8" fontWeight="600" fill="var(--muted-foreground)" fontFamily="Inter,system-ui,sans-serif">
            FORMULA / GRAIN
          </text>
          <rect
            x="546"
            y="112"
            width="124"
            height="34"
            rx="5"
            fill="var(--card)"
            stroke={s === 4 ? '#2563eb' : 'var(--border)'}
            strokeWidth={s === 4 ? 2 : 1}
          />
          <text x="553" y="128" fontSize="8.5" fontWeight="600" fill={s >= 4 ? '#1d4ed8' : 'var(--muted-foreground)'} fontFamily="ui-monospace,Consolas,monospace">
            {s >= 4 ? 'base × rel_factor' : '—'}
          </text>
          <text x="553" y="140" fontSize="7.5" fill="var(--muted-foreground)" fontFamily="Inter,system-ui,sans-serif">
            {s >= 4 ? 'Round: Nearest $0.01' : ''}
          </text>

          {s >= 5 && (
            <g>
              <rect x="546" y="158" width="124" height="24" rx="6" fill="#eff6ff" stroke="#2563eb" strokeWidth="1.2" />
              <text x="608" y="173" textAnchor="middle" fontSize="8.5" fontWeight="700" fill="#1d4ed8" fontFamily="Inter,system-ui,sans-serif">
                MOD-1 · 2 steps grouped
              </text>
            </g>
          )}

          {/* Center Dot-Grid Canvas */}
          <rect x="112" y="36" width="424" height="229" fill="url(#afs-help-dots)" />

          {/* STEP 1+: Swimlane Container */}
          <g style={{ opacity: s >= 1 ? 1 : 0, transition: 'opacity 350ms ease' }}>
            <rect
              x="128"
              y="56"
              width="392"
              height="184"
              rx="10"
              fill="#eff6ff"
              fillOpacity="0.55"
              stroke="#2563eb"
              strokeWidth="1.6"
            />
            <rect x="128" y="56" width="392" height="24" rx="10" fill="#dbeafe" fillOpacity="0.85" />
            <text x="140" y="71.5" fontSize="9.5" fontWeight="700" fill="#1e3a8a" fontFamily="Inter,system-ui,sans-serif">
              L-1 · Personal Auto Rating Engine
            </text>
          </g>

          {/* STEP 5+: Collapsible Subflow Container around RT-20 & R-30 */}
          <g style={{ opacity: s >= 5 ? 1 : 0, transition: 'opacity 350ms ease' }}>
            <rect
              x="252"
              y="88"
              width="256"
              height="136"
              rx="10"
              fill="#ffffff"
              fillOpacity="0.72"
              stroke="#0891b2"
              strokeWidth="1.8"
              strokeDasharray="5 3"
            />
            <text x="264" y="103" fontSize="8.5" fontWeight="700" fill="#164e63" fontFamily="Inter,system-ui,sans-serif">
              ▾ MOD-1 · Peril Sub-Model (Ctrl+G)
            </text>
            <rect x="454" y="92" width="46" height="15" rx="7" fill="#cffafe" />
            <text x="477" y="102.5" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#0e7490" fontFamily="ui-monospace,Consolas,monospace">
              2 steps
            </text>
          </g>

          {/* STEP 2+: Actuarial Nodes */}
          <g style={{ opacity: s >= 2 ? 1 : 0, transition: 'opacity 350ms ease' }}>
            {/* Node 1: Base Rate */}
            <rect x="140" y="122" width="94" height="58" rx="22" fill="#ffffff" stroke="#2563eb" strokeWidth="1.8" />
            <text x="187" y="138" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1d4ed8" fontFamily="ui-monospace,Consolas,monospace">
              R-10 · BASE
            </text>
            <text x="187" y="153" textAnchor="middle" fontSize="10" fontWeight="700" fill="#0f172a" fontFamily="Inter,system-ui,sans-serif">
              Base Rate
            </text>
            <text x="187" y="167" textAnchor="middle" fontSize="8" fill="#475569" fontFamily="ui-monospace,Consolas,monospace">
              $420.00
            </text>
            <circle cx="234" cy="151" r="3.5" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />

            {/* Node 2: Factor Table */}
            <rect x="266" y="118" width="102" height="66" rx="8" fill="#ffffff" stroke="#2563eb" strokeWidth="1.8" />
            <line x1="272" y1="118" x2="272" y2="184" stroke="#2563eb" strokeWidth="1" opacity="0.55" />
            <line x1="362" y1="118" x2="362" y2="184" stroke="#2563eb" strokeWidth="1" opacity="0.55" />
            <text x="317" y="134" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1d4ed8" fontFamily="ui-monospace,Consolas,monospace">
              RT-20 · TABLE
            </text>
            <text x="317" y="149" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f172a" fontFamily="Inter,system-ui,sans-serif">
              Age × Territory
            </text>
            <text x="317" y="164" textAnchor="middle" fontSize="7.5" fill="#475569" fontFamily="ui-monospace,Consolas,monospace">
              Urban=1.85 · Base=1.0
            </text>
            <circle cx="266" cy="151" r="3.5" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
            <circle cx="368" cy="151" r="3.5" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />

            {/* Node 3: Formula Calc */}
            <rect
              x="398"
              y="118"
              width="100"
              height="66"
              rx="8"
              fill="#ffffff"
              stroke={s === 4 ? '#1d4ed8' : '#2563eb'}
              strokeWidth={s === 4 ? 2.6 : 1.8}
            />
            <text x="448" y="134" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="#1d4ed8" fontFamily="ui-monospace,Consolas,monospace">
              R-30 · CALC
            </text>
            <text x="448" y="149" textAnchor="middle" fontSize="9.5" fontWeight="700" fill="#0f172a" fontFamily="Inter,system-ui,sans-serif">
              Pure Premium
            </text>
            <rect
              x="406"
              y="157"
              width="84"
              height="18"
              rx="4"
              fill={s >= 4 ? '#dbeafe' : '#f1f5f9'}
              style={{ transition: 'fill 300ms ease' }}
            />
            <text
              x="448"
              y="169"
              textAnchor="middle"
              fontSize="7.5"
              fontWeight="700"
              fill={s >= 4 ? '#1e3a8a' : '#64748b'}
              fontFamily="ui-monospace,Consolas,monospace"
            >
              {s >= 4 ? 'base × rel_factor' : 'formula…'}
            </text>
            <circle cx="398" cy="151" r="3.5" fill="#2563eb" stroke="#ffffff" strokeWidth="1.2" />
          </g>

          {/* STEP 3+: Animated Connectors & Branch Pill */}
          <g style={{ opacity: s >= 3 ? 1 : 0, transition: 'opacity 300ms ease' }}>
            <path
              d="M 236 151 L 262 151"
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              markerEnd="url(#afs-help-arrow)"
            />
            <path
              d="M 370 151 L 394 151"
              fill="none"
              stroke="#2563eb"
              strokeWidth="2"
              markerEnd="url(#afs-help-arrow)"
            />
            <rect x="364" y="129" width="38" height="14" rx="7" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
            <text x="383" y="138.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#1e293b" fontFamily="Inter,system-ui,sans-serif">
              rel_fac
            </text>
          </g>

          {/* STEP 6: Excel .xlsx Deliverable Card Popout */}
          <g style={{ opacity: s === 6 ? 1 : 0, transition: 'opacity 350ms ease' }}>
            <rect x="292" y="196" width="224" height="54" rx="10" fill="#ecfdf5" stroke="#059669" strokeWidth="1.8" />
            <rect x="302" y="206" width="28" height="32" rx="5" fill="#059669" />
            <text x="316" y="226" textAnchor="middle" fontSize="9" fontWeight="800" fill="#ffffff" fontFamily="Inter,system-ui,sans-serif">
              XLS
            </text>
            <text x="338" y="218" fontSize="9.5" fontWeight="700" fill="#064e3b" fontFamily="Inter,system-ui,sans-serif">
              personal_auto_rating.xlsx
            </text>
            <text x="338" y="232" fontSize="8" fill="#047857" fontFamily="Inter,system-ui,sans-serif">
              Sheet 1: Editable Shapes · Sheet 2: Logic Table
            </text>
          </g>

          {/* Animated Pointer Cursor */}
          <g
            style={{
              transform: `translate(${active.cursor.x}px, ${active.cursor.y}px)`,
              transition: 'transform 500ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <circle cx="0" cy="0" r="10" fill="#2563eb" opacity="0.18">
              <animate attributeName="r" values="6;14;6" dur="1.4s" repeatCount="indefinite" />
              <animate attributeName="opacity" values="0.28;0.04;0.28" dur="1.4s" repeatCount="indefinite" />
            </circle>
            <path
              d="M 0 0 L 0 15 L 4 11.5 L 7.5 17.5 L 9.8 16.2 L 6.3 10.2 L 11.5 10.2 Z"
              fill="#0f172a"
              stroke="#ffffff"
              strokeWidth="1.2"
            />
          </g>
        </svg>
      </div>

      {/* Caption & Interactive Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/40 px-3 py-2">
        <div className="min-w-0 flex-1 text-[11.5px] font-semibold text-foreground">{active.caption}</div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="inline-flex items-center gap-1 rounded-md border border-border bg-card px-2 py-1 text-[11px] font-semibold text-foreground hover:bg-muted"
            aria-label={playing ? 'Pause walkthrough' : 'Play walkthrough'}
          >
            {playing ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
            {playing ? 'Pause' : 'Play'}
          </button>
          <button
            type="button"
            onClick={() => {
              setStepIndex(0);
              setPlaying(true);
            }}
            className="rounded-md border border-border bg-card p-1 text-foreground hover:bg-muted"
            title="Replay from Step 1"
            aria-label="Replay walkthrough"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <div className="ml-1 flex items-center gap-1">
            {STEPS.map((st, idx) => (
              <button
                key={st.num}
                type="button"
                onClick={() => {
                  setStepIndex(idx);
                  setPlaying(false);
                }}
                className={`h-5 w-5 rounded-full font-mono text-[10px] font-bold transition-colors ${
                  idx === stepIndex
                    ? 'bg-primary text-primary-foreground'
                    : 'border border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
                title={`Step ${st.num}: ${st.shortTitle}`}
                aria-label={`Jump to step ${st.num}: ${st.shortTitle}`}
              >
                {st.num}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

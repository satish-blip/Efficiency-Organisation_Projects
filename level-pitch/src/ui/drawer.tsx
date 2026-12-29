import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { DEFAULTS } from '../core/config.ts';
import { D, levelsFor, set, setCfg, useStore } from './store.ts';
import { Info, Seg } from './kit.tsx';
import { INFO, describe } from './words.ts';

const Row = ({ t, info, children, note }: { t: string; info?: string; children: ComponentChildren; note?: string }) => <div class="row"><h3>{t}{info && <Info title={t}>{info}</Info>}</h3>{children}{note && <p>{note}</p>}</div>;
export function Drawer() {
  const { drawer, cfg, kind, view } = useStore(), ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (drawer && !d.open) d.showModal(); if (!drawer && d.open) d.close(); }, [drawer]);
  const yn = (on: string, off: string) => [[true, on], [false, off]] as const, pool = drawer ? levelsFor(cfg).pool[cfg.level - 1877].map((t) => D.teams[t]) : [];
  return (
    <dialog class="drawer" ref={ref} aria-label="Assumptions" onClose={() => set({ drawer: false })} onClick={(e) => { if (e.target === ref.current) set({ drawer: false }); }}>
      {drawer && <div class="in">
        <header><h2>Assumptions</h2><button type="button" class="ghost" onClick={() => set({ drawer: false })}>Done</button></header>
        <p class="lede">Every judgement in the model. The defaults were argued over by ten AI analysts and tested by five more. Change any of them and the page recalculates.</p>
        <Row t="Teams that set the par" info={INFO.pool} note={cfg.pool === 'all' ? `${pool.length} teams in ${cfg.level}.` : `In ${cfg.level}: ${pool.join(', ')}.`}><Seg label="Pool" value={cfg.pool} options={[[8, 'Top 8'], [10, 'Top 10'], ['all', 'Every team']] as const} onPick={(pool) => setCfg({ pool })} /></Row>
        <Row t="Smoothing" info={INFO.smooth}><Seg label="Smoothing" value={cfg.smooth} options={[['wide', '7 years'], ['near', '3 years'], ['raw', 'Single year']] as const} onPick={(smooth) => setCfg({ smooth })} /></Row>
        {view !== 'eras' && <>
          <Row t="Opposition" info={INFO.opposition}><Seg label="Opposition" value={cfg.opposition} options={yn('Adjust', 'Ignore')} onPick={(opposition) => setCfg({ opposition })} /></Row>
          <Row t="Innings that count"><Seg label="Innings that count" value={cfg.onlyPool} options={[[false, 'All'], [true, 'Against pool teams']] as const} onPick={(onlyPool) => setCfg({ onlyPool })} /></Row>
          <Row t="Own record in the par" info={INFO.own}><Seg label="Own record" value={cfg.own} options={[['out', 'Removed'], ['in', 'Left in']] as const} onPick={(own) => setCfg({ own })} /></Row>
        </>}
        {view === 'compare' && <Row t="Career length" info="A finished career includes its decline. This compares the first innings of each career, up to the length of the shorter one."><Seg label="Career length" value={cfg.sameLength} options={[[false, 'Whole careers'], [true, 'Same number of innings']] as const} onPick={(sameLength) => setCfg({ sameLength })} /></Row>}
        {view !== 'eras' && <Row t="Par for as-played figures" info={INFO.parYears}><Seg label="Par years" value={cfg.parYears} options={[['theirs', 'Years they played'], ['all', 'All years']] as const} onPick={(parYears) => setCfg({ parYears })} /></Row>}
        {(kind === 'bat' || view === 'eras') && <>
          <Row t="Batters who set the par" info="Tail-enders say little about how hard it was to bat, and their share of innings changes over time. So par uses positions one to seven."><Seg label="Peers" value={cfg.peers} options={[['top7', 'Top seven'], ['all', 'All eleven']] as const} onPick={(peers) => setCfg({ peers })} /></Row>
        </>}
        {view !== 'eras' && kind === 'bat' && <Row t="Strike rate moves by" info="By ratio, a batter 20% quicker than par stays 20% quicker. By points, a batter 15 runs per 100 balls quicker stays 15 quicker. The panel split six to four for the ratio."><Seg label="Strike rate rule" value={cfg.strikeRate} options={[['ratio', 'Ratio'], ['points', 'Points']] as const} onPick={(strikeRate) => setCfg({ strikeRate })} /></Row>}
        {view !== 'eras' && kind === 'bowl' && <>
          <Row t="Rate of taking wickets" info="Wickets come faster now, so older bowlers gain on level. The reviewers could not show that a bowler’s own strike rate moves with par. Leaving wickets as bowled is the strictest reading, and it often changes the order."><Seg label="Wickets" value={cfg.wickets} options={[['level', 'On level'], ['asBowled', 'As bowled']] as const} onPick={(wickets) => setCfg({ wickets })} /></Row>
          <Row t="Economy moves by" info="By ratio, a bowler 20% cheaper than par stays 20% cheaper. The compressed rule lets that edge grow more slowly than par, which is what the spread between bowlers suggests."><Seg label="Economy rule" value={cfg.economy} options={[['ratio', 'Ratio'], ['compressed', 'Compressed']] as const} onPick={(economy) => setCfg({ economy })} /></Row>
          <Row t="Pace and spin" info="Pace and spin have moved differently: since 1985 ODI economy has risen about 46% for pace and 30% for spin. Keep them apart to judge a spinner against spinners."><Seg label="Pace and spin" value={cfg.byType} options={[[false, 'Together'], [true, 'Apart']] as const} onPick={(byType) => setCfg({ byType })} /></Row>
          <Row t="Overs per match" info="Test sides bowled far more overs in the 1950s than now. This scales a bowler’s overs to the level year, so expected wickets stay possible. Averages barely move."><Seg label="Workload" value={cfg.workload} options={[[true, 'Level year'], [false, 'As bowled']] as const} onPick={(workload) => setCfg({ workload })} /></Row>
        </>}
        {describe(cfg).length > 0 && <button type="button" class="ghost" onClick={() => setCfg({ ...DEFAULTS, fmt: cfg.fmt, level: cfg.level })}>Back to the defaults</button>}
      </div>}
    </dialog>
  );
}

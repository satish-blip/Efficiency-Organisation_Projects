import { useMemo, useState } from 'preact/hooks';
import { credits, drawn } from './art.ts';
import type { ComponentChildren } from 'preact';
import { WorkedExample } from './example.tsx';
import { FMT_NAMES } from '../core/data.ts';
import { innings, listed, LISTED, OUTS, QUALIFY } from '../core/board.ts';
import { D, once, set, still } from './store.ts';
import { EVIDENCE, type Metric } from '../core/compare.ts';
import { EVID, INFO, METRIC, int } from './words.ts';
import { metricsOf, type Kind } from './store.ts';

const VOTES: [string, number, string, string][] = [
  ['Smooth each par over seven years, nearest years counting most', 5, '5 of 10 preferred a faster decay', 'A tie. It was settled this way because the author of the rival rule changed sides after a harder test that held out whole tours.'],
  ['Leave opposition strength off by default, and offer a switch', 7, '3 wanted it on', 'It improves predictions a little, but it moves careers by less than their own luck does, and it can swap the order of two players who are really tied.'],
  ['Move strike rate by ratio', 6, '4 preferred points', 'The points rule was withdrawn by its own author, who found his test ran only from old to new.'],
  ['Move economy by ratio, with a compressed option', 10, 'unanimous', 'The spread between bowlers grows more slowly than par, so the ratio may flatter the most economical bowlers of the past.'],
  ['Take the players’ own records out of the par', 7, '3 wanted it in some cases only', 'Bradman raised the par of his own time by about 4%. The site does this for the years played. The par of the level year keeps everyone, so that all players share it.'],
  ['Let the eight strongest teams set the par', 9, '1 would also drop other opponents', 'In 2024 the T20I batting average was 20.1 across a hundred teams and 25.1 among the top eight.'],
  ['Count hundreds by rarity', 10, 'unanimous', 'Multiplying old scores gives only 75% to 88% of the ODI hundreds that are really made now.'],
  ['Bring a bowler’s overs per match to the level year', 10, 'unanimous', 'Modern strike rates on 1955 workloads would give a Test side 23 wickets a match. The maximum is 20.'],
  ['Treat the latest full year as today', 10, 'unanimous', 'The panel’s data stopped in March 2026, so it chose 2025. Results now run to 21 December, so the same rule gives 2026.'],
];
const FOUND: [string, string][] = [
  ['Afghanistan held a top-eight place in 2025 with no matches on file, pushing England out.', 'A team now needs a match on file that year to help set par. Tendulkar’s Test average on level fell from 51.5 to about 51.'],
  ['Each player was measured against a slightly different target.', 'Every player is now brought to one par, the same for all. The gap between two players does not depend on the level year, and a player’s figure is the same on every page and card.'],
  ['A batter with one good match could be called “clearly” better than Tendulkar.', 'Below ten matches, or ten dismissals or wickets, the site says there is too little cricket.'],
  ['Test strike rates before 1985 read 2.8% high, because few balls were recorded.', 'The stand-in, taken from bowling figures, was re-measured and corrected.'],
  ['For wickets, nobody could show that a bowler’s own strike rate moves with par.', 'Every statistic now carries a label for how strong its evidence is, and bowlers have a “wickets as bowled” switch.'],
  ['The error bars resampled matches, but matches in one series share conditions.', 'They now resample whole series. The bars grew.'],
];
/** How many players pass, for each format and discipline. */
const count = () => { const people = D.players.filter((p) => p.name && p.name !== 'Name not recorded'), of = (k: Kind) => { const n = [0, 0, 0]; for (const p of people) innings(D, p.id, k).forEach((x, f) => { if (x >= LISTED[f]) n[f]++; }); return n; }; return { bat: of('bat'), bowl: of('bowl'), any: people.filter((p) => listed(D, p.id)).length, all: people.length }; };
const slug = (k: string) => k.toLowerCase().replaceAll(' ', '-');
const TOC = ['The example', 'The par', 'The list', 'The limit', 'The evidence', 'The debate', 'The review', 'The data', 'The pictures', 'The words'];
const jump = (k: string) => { const e = document.getElementById(slug(k))!; e.scrollIntoView({ behavior: still() ? 'auto' : 'smooth' }); e.focus({ preventScroll: true }); };
const H = ({ k, t, children }: { k: string; t: string; children: ComponentChildren }) => <section class="mh" id={slug(k)} tabIndex={-1}><div><p class="k">{k}</p><h2>{t}</h2></div><div>{children}</div></section>;
function Credits() {
  const [q, setQ] = useState(''), all = useMemo(() => credits(), []), w = q.trim().toLowerCase(), hits = w ? all.filter((c) => `${c.slug.replaceAll('-', ' ')} ${c.by} ${c.file}`.toLowerCase().includes(w)) : all;
  return <details class="credits"><summary>All {int(all.length)} photo credits</summary>
    <label class="find"><span>Find a player or photographer</span><input type="text" value={q} spellcheck={false} onInput={(e) => setQ((e.target as HTMLInputElement).value)} /></label>
    <div class="scrolls"><table class="yrs"><thead><tr><th scope="col">Player</th><th scope="col">Photo by</th><th scope="col">Licence</th><th scope="col">File</th></tr></thead>
      <tbody>{hits.map((c) => <tr><th scope="row">{c.name}</th><td>{c.by}</td><td>{c.lic}</td><td><a href={`https://commons.wikimedia.org/wiki/File:${encodeURIComponent(c.file.replaceAll(' ', '_'))}`} rel="noreferrer" target="_blank">on Commons</a></td></tr>)}</tbody></table></div></details>;
}
export function Method() {
  const tally = once('listed', count);
  const cell = (k: Kind, m: Metric, f: number) => { const e = EVIDENCE[k][m][f]; return <td><span class={`evid ${e}`}>{EVID[e][0]}</span></td>; };
  return (
    <main class="page method" id="main">
      <div class="lead"><p class="k">Method</p><h1>On-levelling, <em>borrowed from pricing</em></h1><p>An actuary cannot price next year with last decade’s premiums until both sit on today’s rates. Cricket has the same problem. A strike rate of 85 in 1995 and in 2026 are different things with the same name.</p></div>
      <nav class="toc" aria-label="On this page">{TOC.map((k) => <button type="button" class="ghost" onClick={() => jump(k)}>{k.slice(4, 5).toUpperCase() + k.slice(5)}</button>)}</nav>
      <ol class="flow">
        <li><b>1</b><h3>Set a par</h3><p>For every year and format, pool the runs, dismissals, balls and wickets of matches between the strongest teams.</p></li>
        <li><b>2</b><h3>Find the factor</h3><p>Par in the level year over par in the year played.</p><code>factor = par(level) ÷ par(year)</code></li>
        <li><b>3</b><h3>Move every innings</h3><p>Runs and wickets are multiplied by their own year’s factor. Dismissals and balls stay as they were.</p><code>average = Σ runs × factor ÷ Σ outs</code></li>
        <li><b>4</b><h3>Ask how sure</h3><p>Redraw each career 1,000 times, add the error in par, and only then name a leader.</p></li>
      </ol>
      <H k="The example" t="One innings, followed all the way"><WorkedExample /></H>
      <H k="The par" t="Which average a player is measured against">
        <p>There are two questions here, and they need two different pars.</p>
        <ul class="plain">
          <li><b>To level a figure, each year uses its own par.</b> An innings of 1998 is multiplied by par in the level year over par in 1998. This is the calculation in the example above. No setting for the par line changes it.</li>
          <li><b>To judge a figure as it was played, par is the average of the years these players played.</b> Take the first year either of them played to the last, leave out any gap when neither career was open, and pool every run and dismissal in between. One innings counts once, so busy years weigh more. Their own records are taken out, as they are everywhere else.</li>
          <li><b>“All years” uses the whole history of the format instead.</b> The switch sits beside the chart. It moves the hollow rings, which show the record books. The solid dots, the levelled figures and the verdict stay where they are.</li>
          <li><b>Even an innings of the level year can move a little.</b> A player’s own runs are left out of the par they are judged against, but not out of the par everyone is brought to. For Kohli in 2026 that is worth about one and a half per cent. For most players it is nothing you would notice.</li>
          <li><b>On level there is one par.</b> Every year has already been moved to the level year, so the solid dot is read against par in that year. That is why the label shows two numbers, such as “par 36.9 → 35.2”.</li>
          <li><b>All-time follows the same rule.</b> Choose a period there and par becomes the average of that period.</li>
        </ul></H>
      <H k="The list" t="Who you can choose, and who is ranked">
        <p>Two or three innings can produce a strike rate of 400 and mean nothing. So a player is listed only after enough cricket in at least one format.</p>
        <table class="yrs"><thead><tr><th scope="col">Format</th><th scope="col">To be listed</th><th scope="col">Batters</th><th scope="col">Bowlers</th><th scope="col">Batters ranked</th><th scope="col">Bowlers ranked</th></tr></thead>
          <tbody>{FMT_NAMES.map((f, i) => <tr><th scope="row">{f}</th><td>{LISTED[i]} innings</td><td>{int(tally.bat[i])}</td><td>{int(tally.bowl[i])}</td><td>{int(QUALIFY.bat[i])} runs</td><td>{QUALIFY.bowl[i]} wickets</td></tr>)}</tbody></table>
        <ul class="plain">
          <li><b>One format is enough.</b> That leaves {int(tally.any)} of {int(tally.all)} players. Asking for all three would lose Tendulkar, McGrath, Bradman and Warne.</li>
          <li><b>Innings, not matches.</b> A batter’s count is innings batted and a bowler’s is innings bowled. A match spent waiting in the pavilion does not count.</li>
          <li><b>The all-time tables ask for more.</b> A good hundred wickets can sit above a great eight hundred, so a ranking also needs a minimum of runs or wickets. Batters need {OUTS.join(', ')} dismissals too, because an average divides by them. You can change the minimum on the page.</li>
          <li><b>The minimum counts what the ranking counts.</b> With “v pool teams” on, runs and wickets against weaker sides are left out. Muralidaran took 800 Test wickets, of which 628 count there. The table shows both numbers.</li>
          <li><b>A shorter period needs less.</b> Choose a period on All-time and only the innings inside it count. The {LISTED[0]}, {LISTED[1]} or {LISTED[2]} innings must all fall in those years. Twenty years or more ask for the full minimum, ten years for half of it, and so on. One country alone asks for half of that. The page always shows the minimum in use.</li>
          <li><b>A country’s line uses all its players.</b> The country chart pools every innings by its top seven batters, or by all its bowlers, whether or not they are ranked. A player counts for one country, but a country’s line counts whoever wore its colours that day.</li>
          <li><b>Par still uses everyone.</b> The limits decide who is listed. They never change a par, a factor or a result. “Show everyone” in the player search brings the rest back.</li>
        </ul></H>
      <H k="The limit" t="What this cannot tell you"><p class="lede">{INFO.limit}</p><p>The panel tried to measure whether the average player has improved, by following the same players from year to year. It gave a rise of 52% a decade. A simulated world with no improvement at all gave 45% to 57%, so the method was measuring form and selection, not progress. We left the question open, because the data cannot close it.</p></H>
      <H k="The evidence" t="Which numbers have earned their factor">
        <p>For each statistic the reviewers asked whether a player’s own figures move with par during one career. If they do, levelling is describing something real. If not, the levelled figure is only a fair way to express standing within an era.</p>
        <div class="rows"><table class="evt"><thead><tr><th scope="col">Statistic</th><th scope="col">Test</th><th scope="col">ODI</th><th scope="col">T20I</th></tr></thead><tbody>{(['bat', 'bowl'] as const).flatMap((k) => metricsOf(k).map((m) => <tr><th scope="row">{k === 'bat' ? 'Batting' : 'Bowling'} {METRIC[k][m].toLowerCase()}</th>{[0, 1, 2].map((f) => cell(k, m, f))}</tr>))}</tbody></table></div>
      </H>
      <H k="The debate" t="Nine rules, ten votes each"><p>Five analysts worked on batting and five on bowling, each with one assumption to test. They then read one another’s work and voted. The analysts and reviewers were AI agents, working from the same scorecards you see here.</p>
        <ul class="votes">{VOTES.map(([t, n, other, why]) => <li><div class="pips" role="img" aria-label={`${n} of 10 in favour`}>{Array.from({ length: 10 }, (_, i) => <i class={i < n ? 'y' : ''} />)}</div><h3>{t}</h3><p><b>{n === 10 ? 'Unanimous' : `${n} of 10`}</b>{n < 10 && `; ${other}`}. {why}</p></li>)}</ul></H>
      <H k="The review" t="What five reviewers broke, and the repair"><p>Five more agents who had built nothing were told to break it. One rebuilt the engine from the written rules alone. Once both used the same pool, the largest gap across 16 players was 0.036%, outside two optional settings.</p>
        <ol class="found">{FOUND.map(([a, b]) => <li><p>{a}</p><p class="fix">{b}</p></li>)}</ol></H>
      <H k="The data" t="What it is built on">
        <p>{int(D.nM)} men’s internationals, {int(D.nB)} batting innings and {int(D.nW)} bowling innings, from the first Test in March 1877 to 21 December 2026. Nothing is fetched while you use the site.</p>
        <ul class="plain">
          <li>Scorecards to early 2024 come from a public Hugging Face dataset compiled by Bhuvanesh Prasad (with a later ODI copy by Faizan Ali), whose identifiers show it was gathered from ESPNcricinfo. No licence is stated there.</li>
          <li>Matches after that come from <b>Cricsheet</b>, used under the Open Data Commons Attribution License (opendatacommons.org/licenses/by/1.0).</li>
          <li>Where the two overlap, 99.97% of 101,230 batting innings have identical runs, and all 66,623 bowling spells have identical wickets.</li>
          <li>Cricsheet does not carry Afghanistan’s matches, so 81 of them, from January 2024 to November 2026, were added from the published scorecards on ESPN, Sky Sports and Business Standard and from a ball-by-ball set on Hugging Face (AKVanugrah). Every innings was checked by adding it up. In 30 of the T20Is a bowler’s runs may be one or two short, because extra runs off wides are not split out.</li>
          <li><b>Matches means matches played,</b> as in the record books. It includes the games where a player was picked but neither batted nor bowled. Tendulkar played 463 ODIs and batted in 452. Career totals of 62 well-known records were compared with the official ones, and all 62 agree.</li>
          <li>Still missing: four of Afghanistan’s T20Is, one against Qatar in November 2025 and three at the 2026 Asian Games.</li>
          <li>Balls faced were often not written down in Tests before 1985. Where under half are known, no strike rate is shown.</li>
          <li>Bowlers were not charged for wides and no-balls until 1983. Because player and par follow the same rule, this moves levelled averages by at most a quarter of one percent.</li>
          <li>Women’s internationals are not included yet. They need pars of their own.</li>
        </ul></H>
      <H k="The pictures" t="How the portraits were drawn, and from whose photos">
        <p>{int(drawn)} players have a drawn portrait. Each began as a photo on Wikimedia Commons that its author released for reuse. A program traced the main lines, cut the light into four flat tones, and pushed the features that differ most from an average face a little further, as a caricaturist would. Every drawing was looked at, and poor or doubtful ones were thrown away. Players without a usable free photo carry their initials instead.</p>
        <p>Each drawing keeps the licence of its photo. If you share a card, the credits at its foot should stay on it. A few old photos have no known author. The players had no part in this site and do not endorse it.</p>
        <Credits /></H>
      <H k="The words" t="What “leans” and “clearly” are worth"><p>In simulated careers where the better player was known, a call of “leans” was right 86% of the time and “clearly” 97%. Between two great players the gaps are smaller, and those fall to 75% and 91%. A tie means the record cannot separate them. It does not mean they were equal.</p><p><button type="button" class="solid" onClick={() => set({ view: 'compare' }, 'push')}>Try it on two players</button></p></H>
    </main>
  );
}

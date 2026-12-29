# Level Pitch

**Moved.** The site is at https://wayofstats.github.io/level-pitch/ and its source at https://github.com/WayOfStats/level-pitch. The old address forwards there, saved links included. This folder is the copy as of 30 December 2026 and is no longer updated.

Put two cricketers from different eras on the same pitch. The site works out what was normal in every year of men's international cricket, then brings each innings to a year you choose, the way an actuary brings old premiums to current rates.

Use it online at https://wayofstats.github.io/level-pitch/, or open `download/level-pitch-standalone.html`. That is one file, works offline and sends nothing anywhere. To host the site, upload `dist/`.

## What is in it

| Screen | What it does |
| --- | --- |
| Front page | Five featured match-ups, starting with Tendulkar v Kohli and McGrath v Bumrah |
| Compare | Any two of about 8,170 players, as played and on level, with error bars, a stress test of every assumption and the working year by year. Excel (live formulas) and CSV downloads. "Both" puts bat and ball on one page |
| Cards | One to four players, any formats, batting, bowling or both, as a 2160 x 2700 picture to save, copy or share, or as one slide for each format. Any player's name opens one, and one closes every comparison. Ready-made cards for the Fab Four and for every decade |
| Eras | Par by year for each statistic, and a converter for any figure |
| All-time | The rankings before and after levelling, by country and period, for those with enough runs or wickets (3,000 / 2,000 / 1,000 and 200 / 150 / 50 in Test, ODI, T20I; less for a shorter period) |
| Method | Every rule, how the vote went, what reviewers broke, and the limits |

The player search lists the 2,907 men with at least 15 Test, 20 ODI or 20 T20I innings batted or bowled, and can show everyone. Method follows one real innings through every sum. The address bar holds the full comparison, so a copied link reproduces it. The site opens in Day and in full on every device, and remembers a different choice. The Summary button (Alt+M) hides the deep-dive panels and all motion.

## The method in four lines

1. Par for a year = total runs ÷ total dismissals (or balls, or wickets) in matches between the eight strongest teams, blended over seven years with weights 1, 2, 3, 4, 3, 2, 1.
2. Factor = par in the level year ÷ par in the year of the innings. A player's own record is taken out of the par of the years he played. The par of the level year is one number for everyone, so his figure is the same on every page and card.
3. Runs are multiplied by the factor. Dismissals and balls stay as they were. Bowling average always equals economy × strike rate ÷ 6.
4. Each career is redrawn 1,000 times by series, with error in par added. Under 84% one way is called a tie; 97.5% or more is "clearly".

It shows standing against contemporaries. It cannot say whether those contemporaries were better or worse than today's.

## Data

11,950 men's internationals, 15 March 1877 to 21 December 2026: 252,214 batting innings, 161,873 bowling innings.

- To early 2024: Hugging Face datasets `bhuvaneshprasad/test-cricket-dataset-1877-2014`, its ODI and T20I companions, and `Faizan93Ali/cricket-odi-data`. Their identifiers show they were gathered from ESPNcricinfo. **They state no licence**, so the MIT licence of this repository covers the code here and not those scorecards.
- Later matches: Cricsheet (cricsheet.org), downloaded 29 December 2026. Licence: Open Data Commons Attribution 1.0 (opendatacommons.org/licenses/by/1.0), so keep the credit when you publish.
- Afghanistan, January 2024 to November 2026: Cricsheet does not carry these matches, so 81 were added, 51 typed from published scorecards (`scripts/extra/afghanistan.txt`) and 30 T20Is from the ball-by-ball set `AKVanugrah/Cricketers_dataset` on Hugging Face (`scripts/extra/afghanistan-t20i.txt`). In those 30 a bowler's runs may be one or two short.
- Matches played counts every match a player was picked for, from the team lists, so it agrees with the record books.
- Thin spots: four Afghanistan T20Is are still missing (Qatar, 11 November 2025, and the 2026 Asian Games). Balls faced are often unrecorded in Tests before 1985. No women's internationals yet.

## Pictures

Players are drawn from photographs on Wikimedia Commons. `src/data/art.json` names the photographer, licence and file for each, and Method lists them. A drawing carries the licence of its photograph, so those made from CC BY-SA photographs stay CC BY-SA; the MIT licence covers the code only. Players without a freely licensed photograph show their initials.

## Working on it

```
npm install
npm run check                       # types, tests, build
npm run qa                          # real-browser sweep, needs Playwright (QA_CHROME=/path/to/chrome to use your own)
node scripts/cli.ts '{"fmt":0}' bowl "Glenn McGrath" "Jasprit Bumrah"
```

Any change in `src/` needs `npm run build`. All defaults sit in `src/core/config.ts`. To refresh the data, run `python3 -I scripts/build_base.py <raw folder> <tidy folder>`, then `python3 -I scripts/add_missing.py <raw folder> <tidy folder>`, then `python3 -I scripts/pack_data.py <tidy folder> src/data`.

`docs/DECISIONS.md` has the rules and votes, `docs/REVIEW.md` what the reviewers found. The ten analysts and five reviewers were AI agents.

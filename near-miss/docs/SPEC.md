# Specification

## Screens

| Screen | The question it answers |
|---|---|
| Storm | What would this storm have cost had it gone elsewhere? |
| Nearest misses | Which storms needed the least help to reach the layer? |
| Record | Has this layer been safe, or lucky? |
| Exhibit | What goes in the file? One page. |
| Book | What is insured, and where does the layer sit? |
| Method | Do two methods agree, does rewinding work, and where is the model wrong? |

## Siblings

A sibling is the recorded storm with three changes: cross-track shift, strength, and log size. All are zero at the rewind and grow linearly to the reference hour, which is the strongest US landfall, or the closest approach if there was none. Before the rewind the sibling is the recorded storm exactly.

| Rewind | NHC mean track error, n mi | One-direction spread, n mi | NHC mean wind error, kt | Spread, kt | Size spread, log |
|---:|---:|---:|---:|---:|---:|
| 24 h | 36.5 | 29.1 | 7.3 | 9.1 | 0.41 |
| 48 h | 63.4 | 50.6 | 9.7 | 12.2 | 0.49 |
| 72 h | 93.4 | 74.5 | 10.9 | 13.7 | 0.52 |
| 120 h | 190.4 | 151.9 | 15.5 | 19.4 | 0.56 |

- A published error is a mean, not a standard deviation. Track: spread = mean ÷ √(π/2). Wind: spread = mean × √(π/2).
- Size spreads come from recorded wind radii since 2004. Earlier storms have no recorded size and use 0.55.
- Expectations use a grid of siblings: even steps in shift to three spreads, five Gauss-Hermite points in strength, three in size.
- Siblings centre on the storm that happened. The forecast error sets the width of the kernel. It is not a claim about the forecast made at the time.

## Wind

- Willoughby, Darling and Rahn (2006) profile, with half the forward speed added on the right-hand side.
- Recorded radii scale the profile where they exist. A correction to the 50 and 64 kt radii was fitted on even seasons since 2004. On odd seasons the median observed-to-modelled ratios are 1.02, 1.10 and 1.08.
- Overland decay after Kaplan and DeMaria (1995), towards 26.7 kt at 0.095 an hour. Their constants are quoted from memory of the paper and were not re-checked against it.
- Over water a strengthened sibling is capped by the strongest storms recorded at that latitude.

## Damage

`x = (V − 50) ÷ (145 − 50)`, `damage = x³ ÷ (1 + x³)`, after Emanuel (2011), with V in knots. Milder (170) and harsher (120) curves give the range. Loss at a location is value × max(0, damage × factor − deductible).

The whole-coast example scales each curve to 2018 economic losses from Weinkle and others (2018), on wind-driven storms only. Leaving each storm out in turn, the typical error is a factor of 3 and the rank correlation is 0.55. Published losses cannot tell the three curves apart.

## Results

- **Burn as it happened:** average annual layer loss from the recorded storms on today's schedule.
- **Rewound burn:** the same, with each storm replaced by the weighted average of its siblings.
- **Range:** 10th to 90th percentile over 1,000 redraws of whole seasons. It does not include model error.
- **Career blindness:** `(1 − annual chance)^years`.
- **Nearest version that pays:** the smallest distance, in standard units, at which the loss exceeds the attachment. Outward grid search, then a local walk from several starts, to a limit of 3.5.

## Checks

Seven two-method checks run live and in the tests, including the sibling grid against random draws, the career formula against simulated careers, and the nearest version against random tries around it. The split test in `SPLIT_TEST.md` is reproduced by `scripts/split-test.ts`.

## Data

| File | Source |
|---|---|
| `storms.json` | NOAA NHC HURDAT2, seasons 1900 to 2025, release of 27 February 2026 |
| `published.json` | Weinkle and others (2018), Table 1 |
| `cells.json` | CDC PLACES census tract population, 2010 housing units and median values by county |
| `map.json`, `mask.json` | Natural Earth and US Census Bureau outlines |

Everything a person enters stays in the browser. There is no server, account, tracker or external request.

## Verification of version 1.0.0

- 49 automated tests pass. Two of them recalculate the workbook in LibreOffice with no stored results, once at the example layer and once at a layer typed in afterwards.
- 144 screens were rendered and measured: six screens in five themes and Minimalistic Mode, light and dark, at 1440×900 and 390×844, plus the printed exhibit. No console errors, outside requests, overflow, clipped labels or contrast faults remained.
- 12 user journeys, with 72 assertions, pass both hosted and as the single file.
- Screenshots and other test output were deleted afterwards. `npm run qa` makes them again.

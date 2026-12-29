# Near Miss

**Near Miss tells you whether a layer that has never paid was safe or lucky.**

It takes every Atlantic hurricane since 1900 that threatened the US, rewinds it by 24 to 120 hours, and lets it drift by as much as forecasts at that range are typically wrong. Each version is run through your schedule and layer.

## Open it

Use it online at https://satish-blip.github.io/Efficiency-Organisation_Projects/near-miss/dist/, or double-click `download/near-miss-standalone.html`. It is one file. It needs no install, account or connection.

To host it, copy the contents of `dist/` to any static site. It works from a subfolder.

It opens on an invented schedule of Carolina and Virginia condominiums. The storms are real.

## Where things are

| Screen | What it answers |
|---|---|
| Storm | Drag a storm. What does it cost now? |
| Nearest misses | Which storms needed the least help to reach the layer? |
| Record | What did the layer pay, and what does it pay when history is rewound? |
| Exhibit | One page for the file. Print, workbook, Markdown, audit trail. |
| Book | Your schedule, layer, period and rewind. |
| Method | Checks, evidence, misses, limits and sources. |

## Use your own schedule

1. **Manage cases**, then **New case from a schedule**.
2. Paste one line for each location: name, latitude, longitude, value in $m, wind deductible in %. Up to 5,000.
3. Set the layer, then open **Nearest misses**.

Your schedule stays in your browser. Save a backup from **Settings** before you clear browsing data.

## How far to trust it

- **Wind only. Not a technical price.** Surge and flood are left out, so Katrina and Ike are understated.
- **Losses are rough.** Against published losses it was not fitted to, the model is typically out by a factor of three. Compare the two burns with each other.
- **Rewinding passed its test.** In 200 random splits of the seasons since 1900 it predicted where hurricane winds would strike better than raw history every time, with 34% less error. The pass mark was fixed first.
- **120 hours is the weakest setting.** It won 81.5% of splits.
- Seven results are worked out twice, by different methods, on the Method screen.

## Themes and Minimalistic Mode

**Settings** holds five themes, each light and dark. **Minimal**, or `Alt+M`, switches to one calm column with large controls and no motion. `?minimal=1` in the address turns it on, and `?minimal=0` turns it off.

## Work on it

```
npm install
npm run check    # types, tests, build
npm run qa       # browser sweep; needs Playwright
```

Node 22 or later. Without LibreOffice, the workbook recalculation tests are skipped. The model is in `docs/SPEC.md`. The processed data is in `src/data/`; the scripts that made it are in `scripts/`.

# Plumbline

**Plumbline tells you how much of a high-excess price is data, how much is judgement, and whether the people supplying the judgement have earned it.**

Above a certain attachment point there are few losses, so the price rests on what people believe about the tail. Plumbline scores those people on questions with known answers, pools their views on that record, blends the result with your loss experience, and prices the layer.

## Open it

Use it online at https://satish-blip.github.io/Efficiency-Organisation_Projects/plumbline/dist/, or double-click `download/plumbline-standalone.html`. It is one file. It needs no install, account or connection.

To host it, copy the contents of `dist/` to any static site. It works from a subfolder, and opening `dist/index.html` directly also works.

It opens on a worked Gulf Coast property case. All accounts, people and answers in the examples are invented. The seed questions use public facts, with sources.

## Where things are

| Screen | What it answers |
|---|---|
| Brief | What is the loss cost, and how much of it is judgement? Sign off here. |
| Panel | Who said what, whose ranges hold up, and did the room follow its lead? |
| Tail | What do experience, the panel, and both together say? |
| Method | Do two independent calculations agree? What was changed, and why? |
| Practise | Are your own ranges honest? 40 questions, five minutes at a time. |
| Ledger | Did your past calls hold up? |

## Run your own panel

1. Choose **Manage cases**, then **New blank case**.
2. Add ten or more seed questions: facts from your own book that you know and your panel has not memorised.
3. Choose **Make the answer sheet** and send that one HTML file to each person. It shows no known answers.
4. Load the files they send back. After you have talked, repeat it as round two.
5. Paste your losses under **Tail**, set the layer, and read the **Brief**.

Losses go in already developed and on-levelled. Plumbline stops at expected loss to the layer. It does not load for expenses, reinstatements or profit.

## Take it out

- **Workbook** (`.xlsx`): pooling, curve fitting and layer cost as live formulas.
- **Brief**: print to PDF, or Markdown.
- **`AUDIT_TRAIL.md`**: every input, check, override and reason.
- **Case file** and **backup** (`.json`).

Everything is stored in your browser and nowhere else. Save a backup before you clear browsing data.

## Themes and Minimalistic Mode

**Settings** holds five themes, each light and dark. **Minimal**, or `Alt+M`, switches to one calm column with large controls and no motion. `?minimal=1` in the address turns it on, and `?minimal=0` turns it off.

## How far to trust it

- The scoring engine is tested against [Anduryl](https://github.com/grongen/Anduryl), an independent implementation of Cooke's classical model.
- The blended price is computed by grid integration and again by Markov chain simulation. The two are compared live on the Method screen.
- The tests recalculate the workbook in LibreOffice from its formulas alone.
- With few seed questions, scores are noisy. Plumbline holds back each question in turn to test whether weighting beats a plain average, and tells you when it does not. It does not in the trucking example.
- The two tail questions are treated as independent apart from their order. If your panel sees them as moving together, the blended range is a little too narrow.

## Work on it

```
npm install
npm run check    # types, tests, build
npm run qa       # browser sweep; needs Playwright
```

Node 22 or later. Without LibreOffice, the workbook recalculation tests are skipped. The model is described in `docs/SPEC.md`.

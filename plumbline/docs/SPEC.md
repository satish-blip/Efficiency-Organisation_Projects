# Specification

## Screens

| Screen | The question it answers |
|---|---|
| Brief | What should we charge for the loss, and how much of that is judgement? |
| Panel | Who said what, how good is their record, and how are they combined? |
| Tail | What does the experience say, what does the panel say, and what do they say together? |
| Practise | Are my own ranges honest? |
| Ledger | Did my past calls hold up? |
| Method | How was every number produced, and do two methods agree? |

## Judgement model

- Every quantity is given as three numbers: 5%, 50% and 95%.
- **Seed** questions have known answers and are used for scoring. **Target** questions do not.
- Calibration: `C = P(chi2_3 > 2 N I(s, p))`, with `p = (.05, .45, .45, .05)`.
- Information: mean relative information against a uniform or log-uniform background over the intrinsic range, with 10% overshoot.
- Pooling: linear pool of minimum-information densities. Rules: equal, performance (global weights, optimised cut-off), item, own (reason required).
- Honesty test: leave one seed out, rebuild the weights, compare pinball loss with the equal-weight pool.

## Tail model

- Losses above threshold `u`: Poisson frequency, generalised Pareto severity with `0 <= xi <= 1.5`.
- The panel states the 1-in-10 and 1-in-100 loss among losses above `u`, and optionally the annual frequency.
- With excesses `d1`, `d2`: `xi = log10(d2/d1 - 1)` and `sigma = xi d1 / (10^xi - 1)`. This is exact, not a fit.
- The prior goes on `(d1, d2)`, following the idea in Coles and Tawn (1996) of eliciting extreme quantiles rather than parameters.
- Three posteriors: experience only, panel only, blended.
- Share of precision from judgement at an attachment: `1 - Var_blend(ln cost) / Var_data(ln cost)`.

## Verification

Each core number is computed twice by different routes and compared against a stated tolerance, live in the app and again in the tests. The Cooke engine is also tested against Anduryl, an independent open-source implementation.

## Data

Everything stays in the browser's local storage. There is no server, account, tracker or external request. Exports: `.xlsx` with live formulas, brief `.md` and print, `AUDIT_TRAIL.md`, case `.json`. Imports: case `.json`, answer-sheet `.json`, answers `.csv`, losses by paste or `.csv`.

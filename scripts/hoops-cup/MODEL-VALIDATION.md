# Basketball simulator: December 2026 check
The Sports Simulator is a fictional exhibition with real college teams. No simulated outcome enters the NCAA records, regular-season ledger, RETRO or the original Replay Lab. The scheduled Summer Cup is not armed.

## What was tested
Both engines were replayed 192 times per game against 1,587 independently sourced, identity-checked Dec. 9–16 finals. Scores, box inputs and roster profiles dated on or after Dec. 9 were excluded from the fit. The same-division margin multipliers in the updated engine were chosen on a separate Dec. 2–8 tuning block from a model fitted before Dec. 2 (909 men's and 938 women's games). No cross-division margin multiplier was selected from the December holdout.

| Same-division cohort | Games | Original margin MAE | Updated margin MAE | Original total MAE | Updated total MAE |
| --- | ---: | ---: | ---: | ---: | ---: |
| Men's | 775 | 10.41 | 10.11 | 14.80 | 14.81 |
| Women's | 782 | 12.26 | 11.33 | 12.72 | 12.72 |

MAE is average absolute error in points. Margins use median simulated score differences; totals use mean simulated totals. The updated version's winner probabilities also improved on this split (Brier, lower is better: men 0.1869 → 0.1821, women 0.1603 → 0.1518). That is a retrospective result for this week, not a guarantee of future accuracy. Estimated pace was tested only against the matched DII team-box sample (202 men's and 230 women's games); the new engine's average error was about 4.4 possessions in both. Simulated overtime rules work and are tested, but enough actual period data was not available here to validate its frequency.

## Mechanics and limits
The updated engine aligns the expected points per possession with the modeled efficiency, then varies game pace and shooting rather than using a fixed spread. A scoring-event distribution is not simulated shot charts, officiating, or a full play-by-play feed. Men's halves, women's quarters and overtime reconcile to the score. Named players and other team points reconcile to the final when detail is available. Named scoring depends on verified inputs; DIII rehearsal games currently use team data. The scheduled edition additionally requires complete source-backed school roster files before publishing. Cross-division matchups use shrunk gap estimates and defaults; the holdout contained only 14 men's and 16 women's crossover games, with nonrandom matchups, so these remain exploratory.

The current release and new rehearsals use the updated scoring engine. Existing seeded rehearsals can keep the original engine; changing the engine changes simulated outcomes and therefore may change the national qualifiers, but the seeded opening regional pairings are the same.

## Reproduce
Stage the existing trusted source inputs at a known repository revision as described in the calibration and roster guides. From the repository root:

    python scripts/hoops-cup/calibrate.py --staged STAGED --cutoff 2026-12-02 --end 2026-12-08 --output tuning.json --summary tuning-summary.json
    node scripts/hoops-cup/fit-scales.mjs tuning.json
    python scripts/hoops-cup/calibrate.py --staged STAGED --output holdout.json --summary holdout-summary.json
    node scripts/hoops-cup/compare-engines.mjs holdout.json assets/cbb-hoops-cup/simulation.mjs assets/cbb-hoops-cup/simulation-v2.mjs
    python scripts/hoops-cup/test-calibrate.py STAGED
    node assets/cbb-hoops-cup/test-realism.mjs

Keep development datasets out of the public result feed. Fit future changes on earlier games and reserve a subsequent validation window, with cross-division and roster provenance audits kept separate.

# RETRO Live on the Daily Ledger

Both Division I editions run the same versioned browser model from `cbb-retro-live.js`. It reads the archived or pinned pre-tip win chance supplied by the Ledger, an identity-checked score and competition clock, and verified possession when available. The pregame value stays frozen. With no saved prior the live model uses 50% as a neutral starting point, not as a reported pregame pick. The live model never writes season ratings or betting odds.

## What moved the number?

For a verified play, the Game Summary compares the model immediately before and after the event. It first substitutes the new clock with the old score and no assumed possession, then substitutes the updated score, then accounts for any change in confirmed possession. The signed components sum to the displayed change in percentage points. Loss of possession evidence is explicitly distinguished from a new possession. The win probabilities use the same model and rounding as the scorebug. Regulated halftime, four-quarter, and overtime clocks are interpreted using the game's verified configuration.

The play-by-play chart uses only score/clock inputs known at that play and any possession the event independently verifies. A later result or later period cannot rewrite earlier values. The official final is separate from the last model estimate. If event scores are corrected or history is missing, the chart labels the remaining verified segment. Stale/unmatched feeds do not produce an analysis. Recent scoring runs, foul trouble, bonus, and peak leads are displayed as evidence, not additional forecast weights.

A visible expanded live Game Summary shares the existing bounded Ledger event poll rather than opening a second continuous feed. The rest of the site retains the slower scoreboard fallback. The source can be late; RETRO Live responds to verified events that arrive, not the wall clock.

## Timeouts

The top line shows TIMEOUT between the clock/period and RETRO Live only for a typed team or official media timeout at the current verified clock and score. A real subsequent play or an advancing clock clears it. Untimed events require seeing the explicit new event after a recent ordered snapshot; a stalled clock alone, old timeout or substitution does not trigger the marker. The badge expires if no verified progress arrives.

## Regression checks

```sh
node --test tests/cbb-retro-live-attribution.test.cjs tests/cbb-retro-live-audit.test.cjs tests/cbb-retro-play-update.test.cjs tests/cbb-inline-retro-game-audit.test.cjs
```

The reproducible men’s and women’s replay tests use fixture data with a deliberately illustrative, not historical, pregame probability. New factors should first beat the current model out of sample on chronological games, not merely make the current game explanation sound plausible.

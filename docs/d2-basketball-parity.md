# Division II basketball parity with Division I

Both editions stay on the Division II data pipeline. Game, team, conference, player and postseason identifiers must never fall back to a Division I dataset. A feature can share presentation or a formula without sharing input ratings or assuming equivalent coverage.

| DI experience | DII today / this change | What still has to be built or verified |
| --- | --- | --- |
| Hardwood Chronicle, team directory, Latest Stories | Separate published editions, directory and common navigation are already present | Audit school and conference reporting coverage; use DII publishers instead of blindly mirroring a DI-only publication feed. |
| Daily Ledger, status, venue and Gamefile | Existing date, search, status and Gamefile use DII fixtures and shared scorebugs | Confirm completeness and per-game freshness; bring marquee, upsets, and live game metadata and verified archived RETRO detail to parity. |
| Team Desk, Form Book and schedule | This change brings full-game result pills, conference labels and section shortcuts to the DII schedule | Bring over team-season form graphics, verified rosters, player production, links, and photos. Require school-season roster identity. |
| Conference standings, fixtures and projections | This change includes deep links, sortable standing pills and exact-source league fixtures | Expand exact league fixture classification, then add conference-specific projected records and actual tiebreakers; do not infer from shared membership. |
| RETRO rankings, Offense/Defense, polls | DII has its own calibrated Elo and national table | Match DI pill layout; DII offense/defense use matched NCAA team box scores, with coverage gates and separate men’s and women’s fits. Add dated [NABC](https://www.ncaa.com/rankings/basketball-men/d2/nabc-coaches) and [WBCA](https://wbca.org/polls-ncaa-division-ii-coaches/) releases; use official DII products, not DI AP/NET data. |
| Player leaders, player pages, RETRO Game Impact | Gamefile supports verified NCAA box scores for matched finals | Build a season register with stable namespaced player IDs, school links and documented coverage; show Game Impact per player plus team and opponent comparisons. |
| Forecast Ledger, Matchup Lab, RETRO Intelligence | The men’s Daily Ledger, Team Desk, Conference Desk and Gamefile show the same DII RETRO game pick. Scheduled picks have win probabilities and a half-point margin when it clears the walk-forward check. Matchup Lab separately compares current ratings at home or neutral. | Extend pre-tip capture to women, verify remaining tipoffs and venues, and audit calibration over multiple seasons. Replayed Elo is not a saved pick. |
| Bracket Watch, conference titles | No DII equivalent yet | Use DII men's and women's [NCAA championship](https://www.ncaa.org/championship/division-ii/mens-basketball/) [rules](https://www.ncaa.org/championship/division-ii/womens-basketball/) and [NPI](https://www.ncaa.org/championships/general-championship-resources/ncaa-power-index/) where applicable, with division/region eligibility and exact auto-qualifying rules. |
| Rivalries and head-to-head | This season's verified DII fixtures exist | Start with exact current-season results, then add older verified histories. Do not advertise all-time results while coverage is partial. |

## Baseline measured December 4, 2026

- Men: 3,787 published fixtures or finals, 529 with named venues, 764 verified Elo-eligible finals (743 with NCAA IDs). The snapshot classified 2,235 same-league fixtures, including 119 verified finals.
- Women: 3,827 fixtures or finals, 228 with named venues, 768 verified Elo-eligible finals (755 with NCAA IDs). The snapshot classified 887 same-league fixtures, including 18 verified finals.
- These describe publication coverage, not the number of actual games played or a certification that the fixture list is complete.

## Release gates

Validate links and interactions in both editions at 320px and desktop, verify division and season on every new data route, compare confirmed fixture counts against primary schedules, and verify uploaded assets on public Pages after approval. A missing record is labeled unavailable rather than treated as zero. Verify conference league rows from an exact source-backed designation, excluding exhibitions, neutral-site tournaments and ineligible membership records.

## DII men’s game forecasts

The independent DII 1500-start Elo uses the published home/neutral designation and verified DII finals from earlier Eastern calendar dates. There is no intraday rating change in this forecast model. The point margin is a separate fit from the Elo edge and real DII score margins. Each day in the walk-forward check is evaluated using only earlier training dates; the margin is not published unless at least 100 earlier finals can be used for fitting and 100 or more walk-forward predictions improve on an even-game baseline. Projected totals, sportsbook lines and live win odds are not part of this release.

A sourced fixture needs a known tipoff to receive a pick. The collector carries forward its last pre-tip estimate when the game goes live or final, only if the participants, tipoff and home/neutral designation still match. No historical picks are created retroactively. This does not certify the arena or fill source-schedule gaps.


## DII team offense and defense

Team box totals must match the final score, exact NCAA school identity and DII edition before use. Neutral games match by school rather than source display order. A game’s estimated possessions average both teams’ FGA + 0.475 × FTA − offensive rebounds + turnovers. RETRO fits opponent-adjusted points scored (offense) and allowed (defense) per 100 possessions in a separate, regressed model for each edition. Lower defensive ratings are better. Only a documented home court contributes to the venue adjustment; Elo is untouched.

A team needs at least three matched boxes and at least 65% of its verified DII finals to show ratings. National rank numbers are withheld until at least 75% of published, verified DII finals are matched and at least 75% of teams with three verified DII finals are qualified (at least 30 such teams). Coverage is relative to the verified results on this site, not a certification that every official game or box score has been collected. The regular DII refresh progressively collects NCAA box scores, caches verified possession counts, and retries unavailable boxes. It publishes offense/defense on dedicated ranking tabs, team desks, conference standings and game pills without using any DI results.

## Verified game box score archive

The two DII editions publish date-sharded box scores under `data/d2-boxscores/{men|women}/YYYY-MM-DD.json`. Each record identifies the same canonical game, teams, final score and date as the results ledger. The Gamefile, Daily Ledger disclosure and Team Desk game disclosure share these records. They fetch a day on demand and reject records whose edition, date, teams or score no longer match. Team totals can be shown when the player lines are missing or do not reconcile to the final. Dashes mean unavailable, not zero.

The automated scan attempts every known verified DII final with an NCAA contest ID, validates exact edition and school identity, and verifies team scoring arithmetic. A curated exception list links exact school athletics box scores for otherwise unresolvable games. New unavailable records are retried; transport failures are not proof that a box does not exist. Two ESPN entries had matched the DI College of Charleston to the DII University of Charleston in West Virginia; official College of Charleston box scores are recorded as quarantine evidence and neither game counts toward DII ratings. The archive and ratings publish measured coverage; they do not certify that the underlying national schedule is complete.

RETRO Offense and Defense use the exact team totals in this archive, not a different downstream feed. Only eligible DII-vs-DII finals with plausible possession totals enter that model. Previous Elo picks are preserved as originally recorded. Any future historical efficiency replay must use only box scores available before each date and be labeled retrospective, never presented as an archived pregame pick.

## DII Player Desk

Men and women have separate season indexes and school-level player shards. Each player profile links directly from the Team Desk and from a verified player box-score line. The directory includes school roster entries whose identities were verified even if no verified stat line has appeared yet. Unknown or ambiguous identities are never assigned an unrelated photograph or merged across schools or editions.

Game logs are accepted only from the same verified official box archive that drives the Gamefile. Opponents, venue designation, results, player totals, shooting percentages and box-score RETRO Impact are calculated from recorded stat lines. Games means verified box-score appearances, not certified season appearances; counts per statistic are retained so incomplete coverage is visible. Historical pages never reconstruct a frozen pregame pick. The season roster/portrait files retain official school URLs, and the site leaves images unavailable when an exact match is not verified.

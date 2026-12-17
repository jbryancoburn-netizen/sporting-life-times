# 2026–27 Summer Cup roster evidence audit

This is a read-only check. It does not alter rankings, simulate a player who is not in the evidence, or certify a full roster. Counts are of teams or team-player records evidenced, **not** a claim that an athlete is eligible, healthy, active for a game, or still on a roster. Rotation depth from game boxes is a separate measure. The simulator presently uses a team-only model when no named box-fed rotation is available.

## Reproduce the exact-ID run

Pin the GitHub `main` SHA before downloading; use the December Cup snapshot or a later tested replacement. Under a work directory stage the following **Sporting Life & Times** paths; obtain them from the same recorded commit where possible:

| GitHub path | Local destination / purpose |
| --- | --- |
| `assets/cbb-hoops-cup/{field,model-men,model-women}.json` | model directory root, Cup identity set and box-derived model |
| `data/ncaam-2026-27-espn-team-crosswalk.json` | model directory root, exact NCAA-origin↔ESPN IDs for men |
| `data/ncaaw-rosters-2026-27.json` | model directory `inputs/`, third-party school-sourced rows keyed by women's ESPN ID |
| `data/ncaaw-rosters-official-supplement-2026-27.json` | model directory `inputs/`, official school roster table snapshots keyed by women's ESPN ID |
| `data/d2-players/{men,women}/index.json` | model directory `inputs/d2-player-{men,women}.json`; includes explicit `roster_verified` player/source rows keyed by DII ledger team ID |
| `data/d3-{men,women}-2026-27.json` | model directory `inputs/`; NCAA organization ID and official school athletics homepage only |
| `data/mbb-rosters-2026-27/<ESPN ID>.json` | evidence directory `mbb-rosters-2026-27/`; Indiana has an official-school snapshot; the other 364 current files list ESPN as fallback, not first-party rosters |
| `data/d2-player-roster-sources-2026-27.json` | evidence root, exact DII team-to-source listings; a URL alone never counts as roster rows |
| `roster-identity-bridge.json` beside this guide | reviewed Cup DI ID→ESPN ID assignments captured from the versioned DI crest identity bridge; school name or logo URL alone is not an accepted join |

```sh
node audit-rosters.mjs /path/to/model-dir /path/to/evidence-dir ./roster-identity-bridge.json --summary
node test-audit-rosters.mjs
```

Omit `--summary` to list exact IDs with unmet categories. Do not mark a team nonexistent for a failed file read: if the count of staged men's roster files is below the count in the pinned repository manifest, retry the fetch and label any remaining difference **not checked**. The audit's no-evidence category describes only the files provided. The women's third-party mapping is the existing ID-keyed repository import, not a claim that we individually checked the original schools. Different competition campuses or men's/women's programs may share a UI name; retain exact IDs and separate genders.

## June 28 readiness pass

1. Freeze the final **2026–27** team list and stage the full season results and box profiles. Do not take names from an unversioned homepage or a 2027–28 preseason roster. For each official campus identified by exact school ID, locate the school's archived 2026–27 men's or women's basketball roster. Validate both the season and team/gender in the returned page title/roster options and store the official URL, retrieval UTC, response SHA-256, roster size, and exact school identifier. Resolve transfers/duplicate player rows from season-specific IDs and links; don't infer season or campus from a matching display name.
2. For final counting, retain source tiers: (a) independently retrieved first-party rows with validated season/school/gender; (b) ESPN or third-party school-sourced rows; (c) source-link/discovery only; (d) no evidence. Count (a) as a roster **snapshot**, not proof of game availability or complete rotations. DII index's first-party player flags may cover part of the team, so record them as player evidence and obtain missing lists from actual campus roster pages. NCAA DIII athletics landing URLs are discovery leads only; use archived season rosters and separate game-box collection.
3. Build scoring rotations from repeat scored box rows within the frozen season and keep an explicit team-only fallback where the sample isn't sufficient. Never turn a roster listing into assumed minute allocations. Preserve the model sample date and compare DI/DII/DIII coverage and cross-division calibration before turning on the official run. Hold any potentially missing publication as a readiness blocker; do not silently rewrite the public sandbox.

## December provisional baseline

All 728 DI teams have named box-derived model rotations. The men's DI roster import at commit `6314a3c6213b4f5773298bf1d471b04622d8c25a` includes Indiana's official athletics snapshot and 364 ESPN fallbacks. DII has 271/297 men and 297/297 women with named model rotations, but only 38 men's and 21 women's schools have at least one official-school player row in the supplied index. The December model has no named player rotations for 406 DIII men's or 415 DIII women's schools. Women's DI files contain 6 official-school team snapshots and 357 third-party school-sourced team snapshots. None of these counts certifies a complete official roster.

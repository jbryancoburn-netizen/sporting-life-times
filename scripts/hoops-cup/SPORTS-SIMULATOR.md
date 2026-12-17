# Sports Simulator / Summer Cup rehearsal
The hub links to three separate reader experiences. The scheduled Cup uses only its unarmed or later published immutable feed. The rehearsal uses a separate seed namespace, loads the corresponding current public field and model, and advances in the browser by dates. A shared link includes edition, draw number, and latest simulated date; it never posts any games. Current models can change before June, so a draw number reproduces scores relative to that snapshot. The Replay Lab and its saved picks are unchanged.

Run:
- `node assets/cbb-hoops-cup/test-rehearsal.mjs`
- `node assets/cbb-hoops-cup/test-rehearsal-ui.mjs`
- `node scripts/hoops-cup/test-audit-rosters.mjs`

## Roster readiness audit
`audit-rosters.mjs` makes no network calls or production writes. Its three input paths are a staged Cup field/model directory, evidence directory, and the checked-in `di-cup-team-identity-bridge.json`. The bridge preserves the historic reviewed field-key to ESPN identity proof; test uniqueness again on a new final field and resolve newly admitted IDs. Do not replace identity proof with a team-name match.

Required staged filenames: `field.json`, `model-men.json`, `model-women.json`, `ncaam-2026-27-espn-team-crosswalk.json`. In the staged `inputs/` folder: copy repo `data/d3-{men,women}-2026-27.json`, `data/ncaaw-rosters-2026-27.json`, `data/ncaaw-rosters-official-supplement-2026-27.json`, and stage the DII player rows from `data/d2-players/{men,women}/index.json` as `d2-player-{men,women}.json`. In evidence: stage `data/mbb-rosters-2026-27/*.json` and `data/d2-player-roster-sources-2026-27.json`. Use one reviewed source revision. Run `node scripts/hoops-cup/audit-rosters.mjs STAGED EVIDENCE scripts/hoops-cup/di-cup-team-identity-bridge.json --summary`. Without `--summary`, it emits the evidence and gaps by exact team key. When evidence is missing or conflicting, return a gap instead of assuming a match.

This tool is an inventory. An athletics homepage, an unaudited provider roster, a player snapshot, and a box-score model player profile are not equivalent to a complete confirmed school roster. Use the official school's exact-season roster for each institution before creating the separate pinned official Cup roster lock. Do not enable the scheduled release solely because the audit runs successfully. DIII currently uses team-level simulations; the audit does not invent a rotation.

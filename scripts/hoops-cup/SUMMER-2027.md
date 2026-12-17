# 2027 Summer Hoops Cup
The Summer Cup is a standalone Sports Simulator series event and an editorial **simulation**, not an NCAA event, a booking, or a ratings input. The ordinary bracket sandbox and its browser picks remain independent.

## Release sequence
Regional windows July 19, 21, 23, 25 and 27. Men and women each send 16 survivors per region. On July 28 at 7 p.m. ET the published bracket reveals a fresh 64-team draw for each edition, with a cross-region Round of 64 and no subsequent draws. At each host city the same eight-team pods play July 29, July 31 and August 2. The Elite Eight is August 4 at four sites; both Final Fours (August 6) and both championships (August 8) finish in Indianapolis. Releases are split into 1, 4 and 7 p.m. Eastern windows, with single-game city slates published at 7 p.m. No team plays on consecutive days. The city slate is fictional; nothing is being booked.

Only due games and their scoring records are emitted. The July 28 draw carries future round slots but no future winners/scores. Separate HMAC-derived draw and matchup randomness makes reruns reproducible without publishing the private seed. The append-only guard rejects changes to any published draw/final or repeated IDs. Never commit the secret or an unreleased rehearsal file.

## June readiness, not armed
The calendar can be served now, but the official release intentionally stays off. Once the completed 2026–27 recalculation and rosters are audited, store a reviewed pinned commit with the full field and men’s/women’s models. Validate admissions, model coverage, logos, exact new team matchups, the geographic draw, and both brackets through August 8. Record the tested version in `config/summer-hoops-cup-2027.json`:
 
    {
      "event": "Summer Hoops Cup 2027",
      "armed": true,
      "snapshotCommit": "<full official frozen data commit>",
      "moduleSha256": {
        "engine.mjs": "<SHA-256>",
        "engine-summer.mjs": "<SHA-256>",
        "simulation-v2.mjs": "<SHA-256>",
        "release-core.mjs": "<SHA-256>",
        "roster-lock.mjs": "<SHA-256>"
      }
    }

The frozen commit must also include `assets/cbb-hoops-cup/summer-rosters-2027.json` with `{season:"2026-27",editions:{men:{[teamId]:{source:"https://official-school-roster",players:["Real Player", "..."]}},women:{...}}}`. Check every school roster source and use exact NCAA identities. Names not confirmed on that edition’s official roster are dropped from scoring, and duplicate/ambiguous names are withheld. Teams with no verified scoring observations still play at team level with the coverage gap visible; no replacement players are invented. Game cards link the official roster and show named scoring only when supported. This is a June readiness dependency, not a claim that complete final rosters exist today.

Use a distinct privately stored high-entropy Actions secret named `SUMMER_CUP_2027_SEED`, not a bracket number readers use. Enable the repo variable `SUMMER_CUP_2027_ARMED` only after confirming the official event date window and final snapshot. No configuration exists in the preview commit. One missed window is recovered at the next release job; use a single manual dispatch to recover a missing job or Pages build, not to re-roll anything. A write failure needs investigation, not a reset of the feed. Do not reuse this 2027 workflow for later seasons without updating the guarded dates and freeze.

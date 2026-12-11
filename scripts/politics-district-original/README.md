# Original local publisher collector: 120th House districts

This collector has its own 120th Congress state-shard namespace and an hourly refresh. It is separate from curated FL-12/IN-03 and the existing national discovery/publisher layers.

## Files and commands

| File | Purpose |
| --- | --- |
| `collect.py` | Production-shaped source scanner; stdlib Python 3.11+ and lxml, no GDAL or Census network needed. |
| `registry.json` | Reviewed starting endpoints, same-publisher secondary endpoints, finite exact published article fallback candidates, official-source link shape and publisher origin checks. |
| `places.json`, `compile_crosswalk.py` | Human-reviewed geography inputs and offline, optional, GIS compilation. |
| `crosswalk.json`, `crosswalk.sha256` | Pinned exact TIGER/Line 2026 Census crosswalk; SHA sidecar verification and 27 input ZIP SHA-256s. Includes 341 place/county proofs in 13 states; thirteen split or otherwise unsettled features never match. |
| `verify_snapshot.py`, `test_collector.py` | Independent runtime-data validation and offline tests. |
| `.github/workflows/politics-district-original.yml` | Hourly native state-shard refresh. Updates only this data namespace after verification. |

Run from the staged folder (the reusable repo relative paths are in the workflow):

```sh
python3 test_collector.py
python3 collect.py --out data/politics-district-original --audit /tmp/native-wire-audit.json
python3 verify_snapshot.py --out data/politics-district-original
# Recheck without touching publisher/Census sites:
python3 collect.py --verify-only --out data/politics-district-original --audit /tmp/native-wire-retention.json
# Optional normal-run restriction, retaining unselected states' previously verified rows:
python3 collect.py --states ND NE SD WY --out data/politics-district-original --audit /tmp/native-wire-audit.json
# Exceptional offline build on a reviewed geography vintage/config change, from the source directory:
# Debian apt install python3-gdal (system Python); also provide lxml for the collector
/usr/bin/python3 compile_crosswalk.py --cache /persistent/tiger-census-cache --out crosswalk.json
```

The 80-MiB national county file and state ZIPs are fetched only by the offline geography compiler if not cached. Check the old/new boundaries, known splits, exact Arc GIS / TIGER state district IDs, signed-off source SHA sidecar and tests before releasing a new geography. A pinned ZIP hash or full-recompile artifact is reviewable; a runtime URL does not establish a different vintage. The public deposit is only `index.json` plus lowercase jurisdiction `xx.json`; keep raw endpoint failures, last-run heartbeat and coverage diagnostics out of this path. `states` enumerates compiled disks, not number of newsrooms with published stories.

## Editorial and operational gates

- County and place names must appear in both visible headline and substantive publisher lead, be unambiguous, and wholly intersect exactly one 120th district. No location centroids or ZIP fitting; no previous-vintage map labels; no ambiguous common name without explicit state in the report. The collector intentionally withholds split or out-of-city subjects, e.g. West Des Moines, instead of guessing. Non-Census-place name subjects, tribal jurisdiction and multi-state markets may need a separately documented editorial proof lane.
- URLs must pass native same-publisher HTTPS path, canonical tag, no off-domain redirects, byline and exact original article timestamps. Native secondary section/index and exact article fallback have the same guards as RSS. An endpoint’s mere success does not verify reporting. Civic-title and author rules are deliberately conservative, and not a proof of all local stories or all communities.
- Canonical URL + normalized title dedupe, cap 30 per district / 12 per canonical hostname, bounded source/article counts and HTTP response timeout. Timezone-aware 21-day freshness; `published_local_date` is local to the verified primary place, not the link's formatted UTC date. Keep unexpired valid rows unchanged during transient outages and don't churn public metadata for unchanged text on a successful recheck. Expiry is relative to actual article date, not attempted refresh. Verify-only and `--seed` exist for audits/one-time initial baseline, not publications. Sever the optional one-time pilot seed from hourly processing.
- Do not show nonmatching politics clips, source index pages, syndicated/wire copy, opinion, homepage feeds, a staff authority press release passed off as journalism, search discovery, or model-generated summarization as native-verified reporting. Keep previous curated national/local rows and pilot front pages independent, deduplicate original links in the renderer and label that source lane; don't call empty state/seat buckets a newsroom finished.
- Verify the site atlas admits every selected 120th district ID even on current district pages. Some legal place 2026 administrative boundaries do not align with older district nomenclature; withhold if vintage mismatches. At-large TIGER IDs ND-00/SD-00/WY-00 match site atlas. This expanded release retains all 23 admitted rows from the previous version and adds 35 proven publisher originals, including all six single-seat states. It leaves all original reporting in the special IN-03 and FL-12 pilots untouched.
- To ship collection hourly, use `:27` UTC, clear of the existing politics `:13/:43` and discovery `:17`, with a non-cancelling concurrency group. GitHub [can delay or drop scheduled runs](https://docs.github.com/en/actions/how-tos/troubleshoot-workflows#scheduled-workflows-running-at-unexpected-times). Record an actual attempt/verification heartbeat and alert on repeated reachability drops rather than claiming a scheduled check ran. The normal scheduled Pages publisher picks up the latest verified main branch without needlessly redeploying on a source heartbeat; [token push does not normally run other workflows](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow). No raw attempts report belongs in the Pages payload.

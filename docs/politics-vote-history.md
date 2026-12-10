# Congressional roll-call archive

Open `politics-vote-history.html?member=G000576&chamber=house` (or use the name picker) and filter by chamber, session, vote position or bill. The dossier's recent-roll excerpt is independent. Each result links the original chamber report and XML. When the chamber identifies a congressional measure, the result also links the bill file and Congress.gov text.

- The House Clerk's annual index and individual electronic roll XML identify representatives by Bioguide directly.
- Senate vote-menu and individual electronic roll XML identify senators by LIS. The official Senate CVC XML supplies the current Bioguide crosswalk; the separate reviewed crosswalk joins historical LIS identities using a dated vote exemplar plus official Senate service listings. Do not map a successor to their predecessor's votes by state, name, party, or House district.
- The archive includes recorded floor votes only, not voice votes, divisions without names, or committee-only proceedings. An official `Not Voting` row is retained; a missing position or an unverified identity is not classified as a vote.
- Dates and counts are taken from the chamber record, not news reports. A chamber report displayed by the official index but not fetched appears in the session's explicit gap count. Historic sessions are incomplete until their verified count reaches the indexed count, and unresolved identity matches are called out separately.
- The Senate's public guidance describes generally available online recorded floor vote coverage beginning with the 101st Congress: first session (1989) for Senate, second session (1990) for House. Availability of per-member IDs and older raw data needs a separate verification before backfilling an older session.

Replay downloaded official sources and validate the site bundle (no network in the check command):

```bash
python scripts/refresh_politics_vote_history.py --cache-dir /path/to/official-xml --offline --congress 119
python scripts/refresh_politics_vote_history.py --check
python -m unittest discover -s tests -p test_politics_vote_history.py
```

Incremental network refresh (the GitHub Actions workflow uses the same command and accepts manual Congress and session overrides):

```bash
python scripts/refresh_politics_vote_history.py --congress 118 --session 2 --max-fetch 180
```

Use `--chamber` to recheck a single chamber or `--full-rebuild` to repack older records after the crosswalk changes. Files are compact, stable JSON, first partitioned by chamber/Congress/session. A position is stored as one character per voter; the session key table decodes the exact source label. Periods mean no identified entry, not an official vote. The manifest records the hash of each shipped shard so releases can validate them and the browser can cache unchanged shards.

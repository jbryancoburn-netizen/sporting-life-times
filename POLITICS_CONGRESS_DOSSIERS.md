# Congressional dossier desk

The current 119th Congress and incoming 120th Congress are separate registers.
An election winner is not promoted into the sitting roster. Only the
published chamber rosters confer active membership. House vacancies do not
automatically become filled because someone won the following general election.

## Rebuild (from the repository root)

```sh
python scripts/build-politics-congress-dossiers.py --refresh --as-of 2026-12-10
python -m unittest discover -s tests -p test_politics_congress_dossiers.py
```

Use `--inputs <captured source directory>` without `--refresh` for offline
reproduction. Use the review date being reproduced, rather than the example date,
when refreshing an edition. The builder writes one atomically replaced static
JSON file. The checked evidence overlay records official territory results,
reviewed identity aliases, portrait attribution and licensing, and exact
official supplemental sources. Refuse a backup source that shrinks a previously
published total of identified incoming seats; verify changes manually. If the
Clerk's published Congress changes or if the AP publishes multiple stages for
the same district, review that change before switching vintages.

## Routes

* `politics-members.html` – currently serving House and Senate members.
* `politics-members.html?chamber=house&congress=120` – incoming House.
* `politics-members.html?chamber=senate&congress=120` – incoming Senate.
* `politics-members.html?member=G000576` – current member by Bioguide ID.
* `politics-members.html?member=elect-s-118184&congress=120` – stable incoming
  record before an exact Bioguide identity exists. The same route can redirect
  after an exact crosswalk is confirmed.

A public official office number is a dial link, not an automatic call. Where
an actual office mailbox is published, email and Gmail compose links are
click-to-open. An office or contact form is linked in every other case with a
verified public office. Unseated members-elect are not assigned a federal
office or fictitious vote record.

## Provenance

* Sitting status: House Clerk and Senate XML, with exact Bioguide validation.
  The Clerk profile confirms AS-00 for R000600 despite the XML's AQ00 seat typo.
* Service chronology: United States Congress Legislators Bioguide crosswalk
  linked to original Biographical Directory records; data attributed in page.
  No prospective time counts as completed service.
* 2026 election results: Associated Press via NPR for the 435 voting House
  districts and 35 Senate races. We distinguish AP calls from certifications
  reported by AP. Five non-voting delegate races use the territory or DC
  official sources. The Puerto Rico resident commissioner is continuing.
* Senate Elect: the U.S. Senate Employment Office directory supplies
  an independent positive identification of 19 named incoming senators.
  This label does not certify votes, prove an oath, or add to the sitting tally.
* Portraits: official chamber/Library of Congress links for sitting officials;
  source-linked, credited Commons or public official material for new members.
* Historical elections: district archive vote totals are attributed; official
  election archives are always linked. No full career election totals are
  implied when only archive links are available.

The output keys `current` and `incoming` are indexed by canonical seat,
`profiles` by stable member ID, and `elections` by canonical seat (access via
a roster row's `election_key`). The separately refreshed voting archive and
campaign commitments pages are linked rather than embedded as full histories.

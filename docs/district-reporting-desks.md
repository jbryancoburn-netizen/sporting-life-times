# District reporting desks

The atlas assigns the public district route to 435 voting seats in 50 states. A
small index and one state data file are loaded on demand. IN-03 retains its
separately edited district profile, including its original local sourcing.

## Source tiers

- **Campus:** NCES IPEDS 2024–25 reporting locations, assigned by address point
  to the Census 120th Congress outline. These are not every facility or branch.
  The institution website is self-reported; NCES is used as a fallback.
  Student-newsroom links marked directory-listed are not certified currently
  active. Dated stories are separate, checked items with their publishers.
- **Local decisions:** a CISA registered domain demonstrates government
  ownership, not host availability or a meeting agenda. Checked agency
  homepages, agenda indexes, and individual public agenda or minutes documents
  are distinct. A mapped jurisdiction reference point is not whole-place
  coverage. Scheduled or elapsed agendas never establish a vote; the original
  minutes or equivalent record is needed for a result.
- **Timelines:** documented federal actions and exact Clerk roll calls are for
  the 119th Congress, not necessarily the 120th district outline. Local
  timelines separately identify documented city/county actions; a federal vote
  alone is not proof of a local outcome. Former members are historical.

The in-page coverage register links to Census, NCES, Get.gov and Clerk source
sites and reports what the current inventory contains. It is not a claim of
full or continuously updated coverage.

## Rebuild

Prepare reviewed input files from the original sources, then use the
assembler from the repository root:

```sh
python scripts/build_politics_district_national.py \
  --checked YYYY-MM-DD \
  --campuses INPUT/campus-states \
  --government INPUT/government.json \
  --curated-government INPUT/local-agendas-reviewed.json \
  --timelines INPUT/clerk-rollcall-timelines.json \
  --local-timelines INPUT/local-chronologies-reviewed.json \
  --campus-news INPUT/campus-publishers-reviewed.json
```

The campus source directory accepts one `{districts:{...}}` JSON per state.
The government inventory uses `sources` plus per-district `sourceIds` and
dated `rows`, with overlap labels. The campus publisher input is keyed by
IPEDS unit ID. Each timeline event has a date, an exact action or position,
and a direct source. Do not add or mark an unverified date, vote, or source as
verified to fill a gap. Do not commit raw source archives or unrelated contact
information; publish only the transformed directory fields and provenance
links. The publication check validates canonical seat membership, source
links, and coverage counts in every state before deployment.

## From a source directory to a district newsroom

A district with a campus link, a registered government domain or repurposed federal
roll calls is not a finished newsroom. Track these separately from articles and exact
public records. The regional reporting front is optional and uses reviewed original
publisher permalinks; its "selected links verified" date is not a claim of live or
complete coverage. This is also why a legacy feed keyed to a pre-redistricting seat
does not automatically append to a newly redrawn geographic edition.

For expansion, prioritize no recent verified reporting and changed boundaries first.
Work in state and publisher-market batches, assign a single evidence record to each
original, and cross-reference it across desks rather than duplicating the link. For each
district, check:

1. Local reporting from two or more independent publishers where available, with exact
   district places (a statewide article or street address in a split city needs an
   explicit district tie).
2. A dated campus or active student newsroom story geolocated to a real campus, not
   merely a directory entry or a publisher-wide release from an out-of-district campus.
3. A dated local agenda and a separately documented outcome if published. Leave
   missing outcomes explicitly unverified.
4. A genuine local event-to-record chronology with at least two primary records.
   Federal roll calls stay useful but do not meet this local requirement.
5. State and national original reporting only where a specific district place, bill,
   vote or delegation connection can be shown.

For future rebuilds, pass an optional `--regional-newsrooms INPUT/reporting-reviewed.json`
to the assembler. The input shape is `{districts:{"FL-12":{label,deck,localLabel,
stateLabel,checked,boundary,publishers,rows,timelineBoundaryNote?}}}`. Use dated
local/state/national original headlines, confirmed source type and explicit place.
Record a direct HTTPS document or a same-page source jump where appropriate. Do not
claim access is free when only a publisher preview is verified.

### Adding reviewed coverage without replacing the current edition

Use `scripts/merge_politics_district_source_wave.py --base EXISTING_SHARDS
--out UPDATED_SHARDS --inputs REVIEWED_INPUT_DIR` for this rollout. It outputs
the exact changed state shards and a rebuilt index, and checks that prior evidence
rows remain in order. The reviewed input directory contains civic, regional, campus,
airport and separate Port Richey source files. Keep raw downloaded archives and
internal review notes out of the repository. Airport projects require the same
facility point on both Congressional geographies; this wave chooses one lead per
district with no prior airport file, prioritizing a directly matched FAA award.
Enacted appropriations, FAA listings, announced awards, county or city actions
and contractor payments remain separate. The first three are federal records,
not a completed district government decision. Website source inventories and
original dated items continue to appear as separate coverage figures.

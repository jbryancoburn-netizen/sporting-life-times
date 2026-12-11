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

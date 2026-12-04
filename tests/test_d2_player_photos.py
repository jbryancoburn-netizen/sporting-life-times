import unittest

from scripts.d2_player_photos import parse_roster, retain_unavailable, roster_sources

SIDEARM = "https://vanguardlions.com/sports/mens-basketball/roster/2026-27"


def sidearm_row(name, slug, image="headshot.jpg", alt=None, photo_profile=None):
    profile = f"/sports/mens-basketball/roster/{slug}/123"
    return f'''<li class="sidearm-roster-player"><div class="sidearm-roster-player-name">
      <h3><a href="{profile}">{name}</a></h3></div>
      <div class="sidearm-roster-player-image"><a href="{photo_profile or profile}">
      <img data-src="/images/{image}?width=80" alt="{alt if alt is not None else name} - View Profile">
      </a></div><div class="sidearm-roster-player-position"><span class="text-bold">G</span>
      <span class="sidearm-roster-player-height">6-4</span></div>
      <span class="sidearm-roster-player-academic-year">Senior</span></li>'''


def roster(*rows, title="2026-27 Men's Basketball Roster - Vanguard University"):
    return f"<html><title>{title}</title><ul>{''.join(rows)}</ul></html>"


class PlayerPhotoEvidence(unittest.TestCase):
    def test_sidearm_binds_current_edition_photo_to_player_bio(self):
        html = roster(sidearm_row("Avery Player", "avery-player"))
        self.assertEqual(parse_roster(html,SIDEARM,"women"),[])
        self.assertEqual(parse_roster(html,SIDEARM,"men",["Chaminade"]),[])
        rows = parse_roster(html,SIDEARM,"men",["Vanguard University"])
        self.assertEqual(rows[0]["height"],"6-4")
        self.assertEqual(rows[0]["class_year"],"Senior")
        self.assertEqual(rows[0]["position"],"G")
        self.assertEqual(rows[0]["photo_url"],"https://vanguardlions.com/images/headshot.jpg?width=80")
        self.assertEqual(rows[0]["photo_source_url"],"https://vanguardlions.com/sports/mens-basketball/roster/avery-player/123")
        self.assertEqual(parse_roster(html.replace("2026-27","2025-26"),SIDEARM,"men"),[])

    def test_ambiguous_or_wrong_photo_is_not_published(self):
        row = sidearm_row("Avery Player","avery-player",alt="Wrong Person")
        self.assertNotIn("photo_url",parse_roster(roster(row),SIDEARM,"men")[0])
        row = sidearm_row("Avery Player","avery-player","placeholder.png")
        self.assertNotIn("photo_url",parse_roster(roster(row),SIDEARM,"men")[0])
        row = sidearm_row("Avery Player","avery-player",photo_profile="/sports/mens-basketball/roster/another/12")
        self.assertNotIn("photo_url",parse_roster(roster(row),SIDEARM,"men")[0])
        rows = parse_roster(roster(sidearm_row("Avery Player","avery-player"),sidearm_row("Alex Player","alex-player")),SIDEARM,"men")
        self.assertEqual(len(rows),2)
        self.assertTrue(all("photo_url" not in row for row in rows))
        self.assertEqual(parse_roster(roster(sidearm_row("Avery Player","avery-player"),sidearm_row("Avery Player","avery-other")),SIDEARM,"men"),[])

    def test_presto_current_season_athlete_row(self):
        src="https://www.tampaspartans.com/sports/wbkb/2026-27/roster"
        html='''<title>2026-27 Tampa Spartans Women's Basketball Roster - University of Tampa Athletics</title>
          <div class="roster-data"><table><tbody><tr><th><div class="player-image">
           <span style="background-image:url('/sports/wbkb/2026-27/photos/Team/Avery.jpg?crop=1')"></span></div>
           <div class="player-name-social-row"><a href="/sports/wbkb/2026-27/bios/player_avery_abcd">Avery Player</a></div>
          </th><td data-field="year"><span class="label">Cl.:</span>So.</td></tr></tbody></table></div>'''
        row = parse_roster(html,src,"women",["University of Tampa"])[0]
        self.assertEqual(row["class_year"],"So.")
        self.assertTrue(row["photo_url"].endswith("Avery.jpg?crop=1"))
        self.assertNotIn("photo_url",parse_roster(html.replace("2026-27/photos","2025-26/photos"),src,"women")[0])
        self.assertEqual(parse_roster(html.replace("2026-27/bios","2025-26/bios"),src,"women"),[])

    def test_grid_discovery_uses_only_existing_official_program_binding(self):
        source = {"season":"2026-27","men":{},"women":{}}
        grids = {"season":"2026-27","schools":[
            {"gender":"men","owner_id":"bound","source_url":"https://school.edu/sports/mens-basketball/schedule/2026-27?grid=true"},
            {"gender":"women","owner_id":"wrong","source_url":"https://school.edu/sports/mens-basketball/schedule/2026-27"},
        ]}
        result = roster_sources(source,grids)
        self.assertEqual(result["men"]["bound"]["url"],"https://school.edu/sports/mens-basketball/roster/2026-27")
        self.assertEqual(result["women"],{})


    def test_unavailable_refresh_retains_only_still_approved_same_season_rosters(self):
        current={"season":"2026-27","men":{"replace":[{"name":"New Player"}]},"women":{}}
        old={"season":"2026-27","men":{"replace":[{"name":"Old Player"}],"keep":[{"name":"Keep Player"}],"remove":[{"name":"Remove Player"}]},"women":{"cross":[{"name":"Wrong Edition"}]}}
        stored=retain_unavailable(current,old,{"men":{"replace":{},"keep":{},"cross":{}},"women":{}})
        self.assertEqual(stored["men"],{"replace":[{"name":"New Player"}],"keep":[{"name":"Keep Player"}]})
        self.assertEqual(stored["women"],{})
        self.assertEqual(retain_unavailable(current,{**old,"season":"2025-26"},{"men":{"keep":{}},"women":{}}),current)


if __name__ == "__main__":
    unittest.main()

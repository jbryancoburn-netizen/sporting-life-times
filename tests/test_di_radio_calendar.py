import sys
from pathlib import Path
import unittest
from lxml import html

sys.path.insert(0,str(Path(__file__).resolve().parents[1]/"scripts"))
from collect_cbb_radio import parse, season_source, schedule_candidates, sound_url

SCHOOL="https://example.edu/sports/womens-basketball/schedule/2026-27"

def page(body, title="2026–27 Women's Basketball Schedule"):
    return html.fromstring("<html><head><title>"+title+"</title></head><body>"+body+"</body></html>")

def card(body, opponent="State University", day="Dec 13", cls="s-game-card"):
    return (f'<div class="{cls}"><time data-test-id="header-game-date">{day}</time>'
            f'<a data-test-id="header-team-opponent-link">{opponent}</a>{body}</div>')

class RadioCalendarTest(unittest.TestCase):
    def test_actual_sound_link_in_combined_tv_and_radio_card(self):
        season=page(card('''<section class="header__tv-and-radio">
          <a aria-label="Watch" href="https://espn.com/watch/game">ESPN+</a> Radio: WXYZ 88.1 FM
          <a aria-label="Listen - State University" href="/listen">Listen</a></section>'''))
        games,_=parse(season,SCHOOL)
        self.assertEqual(games,{"2026-12-13":{"State University":[["WXYZ 88.1 FM","https://example.edu/listen"]]}})

    def test_watch_and_box_score_are_not_audio(self):
        doc=page(card('''<a aria-label="Watch State vs Example" href="/sports/watch">Watch</a>
          <a href="/boxscore">Live Stats</a><a aria-label="Listen" href="https://www.espn.com/watch/game">Listen</a>'''))
        self.assertEqual(parse(doc,SCHOOL),({},True))

    def test_generic_official_route_needs_correct_season_and_gender(self):
        self.assertTrue(season_source(page(""),SCHOOL,"women"))
        self.assertFalse(season_source(page("", "2025–26 Women's Basketball Schedule"),SCHOOL,"women"))
        self.assertFalse(season_source(page("", "2026–27 Men's Basketball Schedule"),SCHOOL,"women"))
        self.assertFalse(season_source(page(""),"https://example.edu/listen","women"))
        self.assertIn("https://example.edu/sports/wbkb/2026-27/schedule", schedule_candidates("https://example.edu/sports/wbkb/2026-27/schedule","women"))

    def test_provider_blocks_use_date_and_opponent_with_audio(self):
        d=page('''<div class="schedule-item-block"><time class="schedule-event-date__day">Jan 13</time>
            <div class="schedule-item-team__opponent">Centerville</div><a aria-label="Listen - Centerville"
            href="https://radio.example.net/official">Listen</a></div>''')
        self.assertEqual(parse(d,SCHOOL)[0],{"2027-01-13":{"Centerville":[["Official game audio","https://radio.example.net/official"]]}})

    def test_do_not_treat_two_different_links_as_one_ambiguous_game(self):
        d=page(card('<a href="/audio1">Listen</a>')+card('<a href="/audio2">Listen</a>'))
        self.assertEqual(parse(d,SCHOOL),({},True))

    def test_skips_canceled_games_and_does_not_upgrade_third_party_http(self):
        d=page(card('<span class="game-status">Canceled</span><a href="/listen">Listen</a>'))
        self.assertEqual(parse(d,SCHOOL),({},True))
        self.assertEqual(sound_url('http://example.edu/listen',SCHOOL),'https://example.edu/listen')
        self.assertEqual(sound_url('http://audio.example.net/listen',SCHOOL),'')
        self.assertEqual(sound_url('https://person@example.edu/listen',SCHOOL),'')

if __name__ == "__main__":
    unittest.main()

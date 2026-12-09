import copy
import unittest

from scripts.d2_verified_schedule_recovery import reconcile_verified_gaps


class ReviewedHostSwaps(unittest.TestCase):
    @staticmethod
    def fixture():
        ident = '6665912'
        return ident, {
            'id': ident, 'ncaa_id': ident,
            'source_url': f'https://www.ncaa.com/game/{ident}',
            'date': '2027-01-07', 'away': 'cal-state-stanislaus',
            'home': 'cal-state-san-bernardino', 'neutral': False,
            'status': 'scheduled', 'start_time': '10:30 PM ET',
            'away_score': None, 'home_score': None,
        }

    def test_exact_reviewed_fixture_swaps_teams_and_preserves_tip_and_id(self):
        ident, game = self.fixture()
        result = reconcile_verified_gaps({ident: game}, {'reviewed_official_home_swap_ids': [ident]})
        self.assertEqual(result['reviewed_official_home_swaps_applied'], 1)
        self.assertEqual((game['id'], game['away'], game['home'], game['start_time']),
                         (ident, 'cal-state-san-bernardino', 'cal-state-stanislaus', '10:30 PM ET'))
        self.assertIn('Fitzpatrick Arena', game['venue'])

    def test_missing_provenance_conflicting_fixture_or_recorded_score_never_swaps(self):
        ident, original = self.fixture()
        for changes in ({'away_score': 56}, {'status': 'final'}, {'neutral': True},
                        {'source_url': 'https://example.com'}, {'venue': 'Known court'},
                        {'date': '2027-01-08'}, {'ncaa_id': '6665913'}):
            with self.subTest(changes=changes):
                game = {**original, **changes}
                frozen = copy.deepcopy(game)
                reconcile_verified_gaps({ident: game}, {'reviewed_official_home_swap_ids': [ident]})
                self.assertEqual(game, frozen)
        games = {ident: original, 'duplicate': {**original, 'id': 'duplicate'}}
        frozen = copy.deepcopy(games)
        reconcile_verified_gaps(games, {'reviewed_official_home_swap_ids': [ident]})
        self.assertEqual(games, frozen)


if __name__ == '__main__':
    unittest.main()

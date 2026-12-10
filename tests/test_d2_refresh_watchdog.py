import io
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import d2_refresh_watchdog as watchdog


DEC10 = datetime(2026, 12, 10, 22, tzinfo=timezone.utc)
GAME = {
    "id": "6657146",
    "date": "2026-12-10",
    "away": "university-of-texas-at-dallas",
    "home": "west-texas-a-m-university",
    "away_score": 46,
    "home_score": 72,
    "status": "final",
    "verified": True,
}
BOX = dict(GAME, away_stats={"points": 46}, home_stats={"points": 72})


def receipt(check, commit, age, *, outcome="success", commit_outcome="success"):
    end = (DEC10 - timedelta(minutes=age)).isoformat()
    return {
        "steps": [
            {"name": check, "conclusion": outcome, "completed_at": end},
            {"name": commit, "conclusion": commit_outcome, "completed_at": end},
        ]
    }


class ActiveFixtureTests(unittest.TestCase):
    def test_known_time_is_eastern_and_not_queried_hours_early(self):
        game = dict(GAME, status="scheduled", start_time="5:19 PM ET")
        self.assertTrue(watchdog.active_fixture(game, DEC10))
        self.assertFalse(watchdog.active_fixture(dict(game, start_time="5:21 PM ET"), DEC10))
        self.assertFalse(watchdog.active_fixture(dict(game, start_time="8:30 PM EST"), DEC10))

    def test_summer_midnight_uses_new_york_not_utc(self):
        now = datetime(2027, 7, 2, 3, 55, tzinfo=timezone.utc)
        game = dict(GAME, status="scheduled", date="2027-07-02", start_time="12:10 AM EDT")
        self.assertTrue(watchdog.active_fixture(game, now))
        self.assertFalse(watchdog.active_fixture(dict(game, start_time="12:30 AM EDT"), now))
        self.assertFalse(watchdog.active_fixture(dict(game, start_time="TBA"), now))

    def test_live_cancelled_disputed_tba_and_old_fixtures(self):
        self.assertTrue(watchdog.active_fixture(dict(GAME, status="live"), DEC10))
        self.assertTrue(watchdog.active_fixture(dict(GAME, status="unverified"), DEC10))
        self.assertTrue(watchdog.active_fixture(dict(GAME, date="2026-12-09", status="scheduled"), DEC10))
        self.assertFalse(watchdog.active_fixture(dict(GAME, date="2026-12-07", status="scheduled"), DEC10))
        self.assertFalse(watchdog.active_fixture(dict(GAME, status="canceled"), DEC10))
        self.assertFalse(watchdog.active_fixture(dict(GAME, status="unverified", status_detail="Score disputed"), DEC10))
        self.assertFalse(watchdog.active_fixture(GAME, DEC10))


class WorkloadTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.data = Path(temp.name)

    def ledger(self, gender, games=(), outside=()):
        (self.data / f"d2-{gender}-{watchdog.SEASON}.json").write_text(json.dumps({
            "season": watchdog.SEASON,
            "division": "II",
            "gender": gender,
            "as_of": "2026-12-01T01:00:00Z",
            "games": list(games),
            "outside_dii": {"games": list(outside)},
        }))

    def boxes(self, gender, boxes):
        path = self.data / "d2-boxscores" / gender / "2026-12-10.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps({
            "schema": 1, "division": "II", "gender": gender, "season": watchdog.SEASON,
            "date": "2026-12-10", "games": boxes,
        }))

    def test_both_editions_active_schedule_and_missing_boxes(self):
        self.ledger("men", [dict(GAME, status="live")], [dict(GAME, id="outside", status="scheduled")])
        self.ledger("women", [GAME, dict(GAME, id="disputed", status_detail="under review")])
        self.assertEqual(watchdog.read_workloads(self.data, DEC10), (2,1))

    def test_count_mismatched_box_but_not_matching_box(self):
        self.ledger("men")
        self.ledger("women", [GAME])
        self.boxes("women", {GAME["id"]: dict(BOX, away_stats={"points": 45})})
        self.assertEqual(watchdog.read_workloads(self.data, DEC10), (0,1))
        self.boxes("women", {GAME["id"]: BOX})
        self.assertEqual(watchdog.read_workloads(self.data, DEC10), (0,0))

    def test_unverified_tied_or_stale_finals_do_not_count(self):
        self.ledger("men", [dict(GAME, id="tie", away_score=72), dict(GAME, id="unverified", verified=False),
                            dict(GAME, id="same", home=GAME["away"]), dict(GAME, id="old", date="2026-12-06")])
        self.ledger("women")
        self.assertEqual(watchdog.read_workloads(self.data, DEC10), (0,0))


class CadenceTests(unittest.TestCase):
    def test_stale_scores_and_boxes_but_only_one_reserve_request(self):
        score = receipt(watchdog.SCORE_CHECK, watchdog.SCORE_COMMIT, 46)
        archive = receipt(watchdog.ARCHIVE_CHECK, watchdog.ARCHIVE_COMMIT, 121)
        self.assertEqual(watchdog.choose(1,1,[score,archive],DEC10), {"scores": True, "archive": True})
        self.assertEqual(watchdog.choose(0,0,[score,archive],DEC10), {"scores": False, "archive": False})

    def test_successful_noop_scores_but_not_archive_commit(self):
        score = receipt(watchdog.SCORE_CHECK, watchdog.SCORE_COMMIT, 10)
        archive = receipt(watchdog.ARCHIVE_CHECK, watchdog.ARCHIVE_COMMIT, 5, commit_outcome="failure")
        self.assertEqual(watchdog.choose(1,1,[score,archive],DEC10), {"scores": False, "archive": True})

    def test_commit_failure_not_fresh_and_busy_run_suppresses_dispatch(self):
        score = receipt(watchdog.SCORE_CHECK, watchdog.SCORE_COMMIT, 10, commit_outcome="failure")
        archive = receipt(watchdog.ARCHIVE_CHECK, watchdog.ARCHIVE_COMMIT, 119)
        self.assertEqual(watchdog.choose(1,1,[score,archive],DEC10), {"scores": True, "archive": False})
        self.assertEqual(watchdog.choose(1,1,[],DEC10,busy=True), {"scores": False, "archive": False})

    def test_workflow_receipt_uses_individual_steps_after_partial_run(self):
        records = [
            {"workflow_runs": [{"id": 256, "status": "completed", "conclusion": "failure"}]},
            {"jobs": [receipt(watchdog.SCORE_CHECK,watchdog.SCORE_COMMIT,1)]},
        ]
        with patch.object(watchdog, "urlopen", side_effect=[io.BytesIO(json.dumps(r).encode()) for r in records]) as request:
            jobs,busy = watchdog.previous_jobs("example/repo",DEC10,"fake-token")
        self.assertFalse(busy)
        self.assertEqual(watchdog.choose(1,1,jobs,DEC10), {"scores": False, "archive": True})
        self.assertIn("branch=main",request.call_args_list[0].args[0].full_url)
        self.assertIn("/actions/runs/256/jobs",request.call_args_list[1].args[0].full_url)

    def test_queued_or_in_progress_job_short_circuits_api_and_dispatch(self):
        for state in ("queued","in_progress"):
            response={"workflow_runs": [{"id": 256, "status": state}]}
            with patch.object(watchdog, "urlopen", return_value=io.BytesIO(json.dumps(response).encode())) as request:
                self.assertEqual(watchdog.previous_jobs("example/repo",DEC10,None),([],True))
                self.assertEqual(request.call_count,1)

    def test_cli_fails_closed_when_ledger_or_github_are_unavailable(self):
        with tempfile.TemporaryDirectory() as temp:
            output=Path(temp)/"output"
            with patch.object(sys,"argv",["watchdog","--data",temp]), patch.dict(watchdog.os.environ,{"GITHUB_OUTPUT":str(output)}):
                watchdog.main()
            self.assertEqual(output.read_text(),"scores=false\narchive=false\nneeded=false\n")


if __name__ == "__main__":
    unittest.main()

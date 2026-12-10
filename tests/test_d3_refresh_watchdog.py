import io
import json
import os
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import d3_refresh_watchdog as reserve

NOW = datetime(2026, 12, 10, 22, tzinfo=timezone.utc)
DAY = "2026-12-10"
GAME = {"id": "men-99", "date": DAY, "status": "scheduled", "away": "school-a", "home": "school-b", "start_time": "5:15 PM ET"}
FIXTURE = {"id": "d3-men-2026-12-10-2-1", "date": DAY, "status": "scheduled", "away_org_id": 2, "home_org_id": 1}


def receipt(age, *, audit="success", commit="success"):
    precise = (NOW - timedelta(minutes=age)).isoformat()
    return {"steps": [
        {"name": reserve.BUILD, "conclusion": "success", "completed_at": precise},
        {"name": reserve.AUDIT, "conclusion": audit},
        {"name": reserve.COMMIT, "conclusion": commit},
    ]}


class WorkloadTest(unittest.TestCase):
    def setUp(self):
        path = tempfile.TemporaryDirectory()
        self.addCleanup(path.cleanup)
        self.path = Path(path.name)

    def docs(self, gender, games=(), fixtures=(), division="d3"):
        common = {"division": division, "gender": gender, "season": reserve.SEASON}
        teams = [{"id": "school-a", "ncaa_org_id": 1}, {"id": "school-b", "ncaa_org_id": 2}]
        (self.path / f"d3-{gender}-{reserve.SEASON}.json").write_text(json.dumps(dict(common, teams=teams, games=list(games))))
        (self.path / f"d3-{gender}-official-fixtures-{reserve.SEASON}.json").write_text(json.dumps(dict(common, fixtures=list(fixtures))))

    def test_final_hides_reciprocal_reverse_home_away_overlay(self):
        self.docs("men", [dict(GAME, status="final")], [FIXTURE])
        self.docs("women", [GAME], [FIXTURE])
        self.assertEqual(reserve.workloads(self.path, NOW), {"men": 0, "women": 1})

    def test_verified_schedule_only_match_and_unresolved_yesterday(self):
        self.docs("men", [], [FIXTURE])
        self.docs("women", [dict(GAME, date="2026-12-09")])
        self.assertEqual(reserve.workloads(self.path, NOW), {"men": 1, "women": 1})
        self.assertEqual(reserve.workloads(self.path, NOW - timedelta(hours=4)), {"men": 0, "women": 1})

    def test_far_future_dispute_postponement_and_ancient_pending_ignored(self):
        self.docs("men", [
            dict(GAME, status="postponed"),
            dict(GAME, status="unverified", result_disputed=True),
            dict(GAME, date="2026-12-05"),
            dict(GAME, start_time="8:00 PM ET"),
        ], [dict(FIXTURE, away_org_id=5, home_org_id=3, neutral_home_designation_unconfirmed=True)])
        self.docs("women", [], [dict(FIXTURE, date="2026-12-11"), dict(FIXTURE, status="canceled")])
        self.assertEqual(reserve.workloads(self.path, NOW), {"men": 0, "women": 0})

    def test_wrong_division_fails_closed(self):
        self.docs("men")
        self.docs("women", division="II")
        with self.assertRaises(ValueError):
            reserve.workloads(self.path, NOW)


class ReceiptsTest(unittest.TestCase):
    def test_stale_failed_busy_and_no_work(self):
        work = {"men": 1, "women": 0}
        self.assertFalse(reserve.needed(work, [receipt(44)], NOW, busy=False))
        self.assertTrue(reserve.needed(work, [receipt(46)], NOW, busy=False))
        self.assertTrue(reserve.needed(work, [receipt(10, audit="failure")], NOW, busy=False))
        self.assertTrue(reserve.needed(work, [receipt(10, commit="failure")], NOW, busy=False))
        self.assertFalse(reserve.needed(work, [], NOW, busy=True))
        self.assertFalse(reserve.needed({"men": 0, "women": 0}, [], NOW, busy=False))

    def test_queued_dispatch_does_not_request_another(self):
        doc = {"workflow_runs": [{"id": 555, "status": "queued"}]}
        with patch.object(reserve, "urlopen", return_value=io.BytesIO(json.dumps(doc).encode())) as req:
            self.assertEqual(reserve.previous_jobs("owner/repo", NOW, None), ([], True))
            self.assertEqual(req.call_count, 1)
            self.assertIn("workflows/d3-basketball.yml/runs?branch=main", req.call_args.args[0].full_url)
            self.assertNotIn("Authorization", req.call_args.args[0].headers)

    def test_failed_run_cannot_hide_new_refresh_and_valid_receipt_suppresses_it(self):
        doc = {"workflow_runs": [
            {"id": 556, "status": "completed", "conclusion": "failure"},
            {"id": 555, "status": "completed", "conclusion": "success"},
        ]}
        with patch.object(reserve, "urlopen", side_effect=[io.BytesIO(json.dumps(x).encode()) for x in (doc, {"jobs": [receipt(10)]})]) as req:
            jobs, busy = reserve.previous_jobs("owner/repo", NOW, "fake-token")
            self.assertFalse(reserve.needed({"men": 1}, jobs, NOW, busy=busy))
            self.assertEqual(req.call_count, 2)
            self.assertIn("/actions/runs/555/jobs", req.call_args.args[0].full_url)

    def test_cli_does_not_dispatch_when_ledger_missing(self):
        with tempfile.TemporaryDirectory() as root:
            output = Path(root) / "actions-output"
            with patch.object(sys, "argv", ["watchdog", "--data", root]), patch.dict(os.environ, {"GITHUB_OUTPUT": str(output)}):
                reserve.main()
            self.assertEqual(output.read_text(), "needed=false\n")


if __name__ == "__main__":
    unittest.main()

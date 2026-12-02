import io
import json
import os
import unittest
from email.message import Message
from urllib.error import HTTPError, URLError
from unittest.mock import Mock, patch

from scripts.wait_for_pages_artifact import main, wait_for_artifact


NAME = "github-pages-123-2"
ARTIFACT_ID = 17


def response(name=NAME, artifact_id=ARTIFACT_ID, size=200, expired=False):
    return {"name": name, "id": artifact_id, "size_in_bytes": size, "expired": expired}


def http_error(code, **headers):
    metadata = Message()
    for key, value in headers.items():
        metadata[key] = value
    return HTTPError(None, code, None, metadata, None)


class PagesBundleReadinessTest(unittest.TestCase):
    def setUp(self):
        self.clock = 0
        self.log = Mock()
        self.fetch = Mock()
        self.request = Mock()

    def sleep(self, seconds):
        self.clock += seconds

    def wait(self, *responses, timeout=95):
        def fetch(*args, **kwargs):
            next_response = next(results)
            if isinstance(next_response, Exception):
                raise next_response
            return io.StringIO(json.dumps({"artifacts": next_response}))

        results = iter(responses)
        self.fetch.side_effect = fetch
        wait_for_artifact(self.request, NAME, ARTIFACT_ID, timeout=timeout, fetch=self.fetch,
                          now=lambda: self.clock, sleep=self.sleep, log=self.log)

    def test_delayed_attempt_bundle_then_two_consecutive_positive_observations(self):
        self.wait([response(name="github-pages-123-1")], [response(size=0)], [response()],
                  [], [response()], [response()])
        self.assertEqual(self.fetch.call_count, 6)
        self.assertEqual(self.clock, 25)
        self.log.assert_called_with("Ready: github-pages-123-2 (artifact ID 17, 200 bytes)")

    def test_never_visible_fails_without_deploy(self):
        with self.assertRaisesRegex(RuntimeError, "was not confirmed.*deployment skipped"):
            self.wait([], [], [], timeout=11)
        self.assertEqual(self.fetch.call_count, 3)

    def test_one_positive_poll_is_not_enough(self):
        with self.assertRaisesRegex(RuntimeError, "was not confirmed"):
            self.wait([response()], timeout=4)

    def test_duplicate_wrong_id_and_expired_artifacts_fail_closed(self):
        for result, error in [
            ([response(), response()], "More than one"),
            ([response(artifact_id=18)], "different ID"),
            ([response(expired=True)], "expired"),
        ]:
            with self.subTest(error=error), self.assertRaisesRegex(RuntimeError, error):
                self.wait(result)

    def test_retry_service_and_network_failures(self):
        self.wait(http_error(503), URLError("network details"), [response()], [response()])
        self.assertEqual(self.clock, 15)

    def test_honor_retry_after(self):
        self.wait(http_error(429, **{"Retry-After": "8"}), [response()], [response()])
        self.assertEqual(self.clock, 13)

    def test_rate_limit_wait_longer_than_budget(self):
        with self.assertRaisesRegex(RuntimeError, "was not confirmed"):
            self.wait(http_error(429, **{"Retry-After": "120"}))
        self.assertEqual(self.fetch.call_count, 1)

    def test_auth_failures_stop_immediately(self):
        for code in (401, 403, 404):
            with self.subTest(code=code), self.assertRaisesRegex(RuntimeError, "verify Actions read access"):
                self.wait(http_error(code))
        self.assertEqual(self.clock, 0)

    @patch.dict(os.environ, {
        "PAGES_ARTIFACT_NAME": NAME, "PAGES_ARTIFACT_ID": "17",
        "GITHUB_API_URL": "https://api.github.com", "GITHUB_REPOSITORY": "owner/repo",
        "GITHUB_RUN_ID": "123", "GH_TOKEN": "test-token",
    })
    @patch("scripts.wait_for_pages_artifact.wait_for_artifact")
    def test_entrypoint_uses_exact_name_same_run_and_upload_id(self, wait):
        self.assertEqual(main(), 0)
        request, name, artifact_id = wait.call_args.args
        self.assertEqual(request.full_url,
                         "https://api.github.com/repos/owner/repo/actions/runs/123/artifacts"
                         "?name=github-pages-123-2&per_page=100")
        self.assertEqual(request.get_header("Authorization"), "Bearer test-token")
        self.assertEqual((name, artifact_id), (NAME, ARTIFACT_ID))


if __name__ == "__main__":
    unittest.main()

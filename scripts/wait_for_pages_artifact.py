#!/usr/bin/env python3
"""Wait for the exact Pages upload to appear in the GitHub Actions artifacts API."""
import json
import os
import sys
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener


class NoRedirect(HTTPRedirectHandler):
    # This endpoint does not redirect for the canonical repo URL. Never forward its token.
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def wait_for_artifact(request, artifact_name, artifact_id, *, timeout=95,
                      fetch=build_opener(NoRedirect).open, sleep=time.sleep,
                      now=time.monotonic, log=print):
    deadline = now() + timeout
    attempt = 0
    observed_ready = False
    while True:
        attempt += 1
        delay = 5
        ready = False
        try:
            with fetch(request, timeout=min(8, max(0.1, deadline - now()))) as response:
                artifacts = json.load(response)["artifacts"]
            candidates = [artifact for artifact in artifacts if artifact["name"] == artifact_name]
            if len(candidates) > 1:
                raise RuntimeError("More than one artifact has the exact Pages bundle name")
            if candidates:
                artifact = candidates[0]
                if artifact["id"] != artifact_id:
                    raise RuntimeError("The exact Pages bundle name has a different ID from this upload")
                if artifact["expired"] is not False:
                    raise RuntimeError("The uploaded Pages bundle has expired or its expiry is unknown")
                size = artifact["size_in_bytes"]
                if type(size) is not int or size < 0:
                    raise ValueError("invalid byte count")
                ready = size > 0
                if ready and observed_ready:
                    log(f"Ready: {artifact_name} (artifact ID {artifact_id}, {size} bytes)")
                    return
                reason = "confirming visibility on the next poll" if ready else "matching bundle is still empty"
            else:
                reason = "exact bundle not yet listed for this run"
        except HTTPError as exc:
            status = exc.code
            retry_after = exc.headers.get("Retry-After", "")
            reset = exc.headers.get("X-RateLimit-Reset", "")
            rate_limited = exc.headers.get("X-RateLimit-Remaining") == "0"
            exc.close()
            if status not in (429, 500, 502, 503, 504) and not (
                status == 403 and (rate_limited or retry_after)
            ):
                raise RuntimeError(
                    f"GitHub artifact listing returned HTTP {status}; verify Actions read access"
                    if status in (401, 403, 404) else f"GitHub artifact listing returned HTTP {status}"
                ) from None
            if retry_after.isdecimal():
                delay = max(delay, int(retry_after))
            elif rate_limited and reset.isdecimal():
                delay = max(delay, int(reset) - time.time())
            elif status in (403, 429):
                delay = 60  # GitHub's fallback for secondary rate limits without Retry-After.
            reason = f"artifact API returned HTTP {status}"
        except (URLError, TimeoutError, ConnectionError):
            reason = "temporary connection error reaching the artifact API"
        except (ValueError, KeyError, TypeError):
            raise RuntimeError("GitHub artifact listing returned unexpected metadata") from None
        # Deploy Pages uses a separate index; give it time to see the new bundle.
        observed_ready = ready
        log(f"Still waiting for {artifact_name} (attempt {attempt}): {reason}")
        if now() + delay >= deadline:
            raise RuntimeError(f"{artifact_name} was not confirmed within the allowed wait; deployment skipped")
        sleep(delay)


def main():
    try:
        name = os.environ["PAGES_ARTIFACT_NAME"]
        artifact_id = int(os.environ["PAGES_ARTIFACT_ID"])
        api = os.environ["GITHUB_API_URL"].rstrip("/")
        repo = os.environ["GITHUB_REPOSITORY"]
        run_id = os.environ["GITHUB_RUN_ID"]
        token = os.environ["GH_TOKEN"]
        if artifact_id < 1 or not token:
            raise ValueError
        query = urlencode({"name": name, "per_page": 100})
        request = Request(f"{api}/repos/{repo}/actions/runs/{run_id}/artifacts?{query}", headers={
            "Accept": "application/vnd.github+json",
            "Authorization": f"Bearer {token}",
            "X-GitHub-Api-Version": "2022-11-28",
            "Cache-Control": "no-cache",
        })
        wait_for_artifact(request, name, artifact_id)
    except (KeyError, ValueError):
        print("::error::Pages upload ID or GitHub Actions configuration is missing or invalid", file=sys.stderr)
        return 1
    except RuntimeError as exc:
        print(f"::error::{exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

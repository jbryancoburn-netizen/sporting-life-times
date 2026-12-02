"""Verify the reader-facing RETRO efficiency snapshots before and after Pages deployment."""
import argparse
import json
import math
import time
from pathlib import Path
from urllib.request import Request, urlopen

SEASON = "2026-27"
FILES = {gender: f"data/cbb-retro-efficiency-{gender}.json" for gender in ("men", "women")}


def valid_ranked_row(row):
    return (
        isinstance(row, dict)
        and type(row.get("games")) is int
        and row["games"] >= 3
        and all(type(row.get(key)) is int and row[key] > 0 for key in ("offense_rank", "defense_rank"))
        and all(type(row.get(key)) in (int, float) and math.isfinite(row[key]) for key in ("adj_o", "adj_d"))
    )


def validate_snapshot(data, gender):
    if not isinstance(data, dict) or data.get("season") != SEASON or data.get("gender") != gender:
        raise ValueError(f"Invalid {gender} RETRO efficiency edition")
    if not isinstance(data.get("teams"), list) or not any(
        valid_ranked_row(row) for row in data["teams"]
    ):
        raise ValueError(f"No verified offensive and defensive ratings in the {gender} snapshot")
    return data


def fetch(root, path, attempt):
    req = Request(
        f"{root.rstrip('/')}/{path}?retro-verify={time.time_ns()}-{attempt}",
        headers={"Cache-Control": "no-cache", "User-Agent": "SLT-RETRO-Publication/1.0"},
    )
    with urlopen(req, timeout=15) as response:
        return json.load(response)


def verify(root, public_url=None, attempts=8, delay=8, read_public=fetch):
    expected = {
        gender: validate_snapshot(json.loads((root / path).read_text(encoding="utf-8")), gender)
        for gender, path in FILES.items()
    }
    if not public_url:
        return
    last = None
    for attempt in range(1, attempts + 1):
        try:
            for gender, path in FILES.items():
                actual = validate_snapshot(read_public(public_url, path, attempt), gender)
                if actual != expected[gender]:
                    raise ValueError(f"Public {gender} RETRO efficiency differs from this deployment")
            return
        except (OSError, ValueError) as exc:
            last = exc
            if attempt < attempts:
                time.sleep(delay)
    raise ValueError(f"Public RETRO efficiency snapshots could not be verified: {last}") from last


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path("."))
    parser.add_argument("--public-url")
    args = parser.parse_args()
    try:
        verify(args.root, args.public_url)
    except (OSError, ValueError) as exc:
        parser.exit(1, f"{exc}\n")
    print("Verified men’s and women’s RETRO efficiency snapshots", "on public Pages." if args.public_url else "in the deployment input.")

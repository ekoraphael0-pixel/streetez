#!/usr/bin/env python3
"""Reads what the StreetEZ robot really did. Changes nothing in the project.

    python3 .claude/skills/check-robot/scripts/check_robot.py [--runs 4]

Uses the published data on origin/main, its git history, and the GitHub run logs (through `gh`).
"""
import argparse
import json
import re
import statistics
import subprocess
from datetime import datetime, timezone

# Starting values, chosen from the first week of data. Change them here if they cry wolf.
MAX_AGE_HOURS = 9      # the robot runs every 6 h, and GitHub often starts it 40 min late
DROP = 0.6             # a count under 60 % of its usual level is suspicious
SNAPSHOTS = 28         # about one week of collections
ENOUGH = 8             # with fewer collections than this (2 days), there is no "usual level"

FRANCE, WORLD = "docs/data/index.json", "docs/data/world/index.json"


def sh(*cmd):
    r = subprocess.run(cmd, capture_output=True, text=True)
    return r.stdout if r.returncode == 0 else None


def show(rev, path):
    out = sh("git", "show", f"{rev}:{path}")
    return json.loads(out) if out else None


def age(iso):
    return (datetime.now(timezone.utc) - datetime.fromisoformat(iso.replace("Z", "+00:00"))).total_seconds() / 3600


def history(path):
    revs = (sh("git", "log", f"-{SNAPSHOTS}", "--format=%H", "origin/main", "--", path) or "").split()
    return [d for d in (show(r, path) for r in revs) if d]


def gh(path):
    return sh("gh", "api", path)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--runs", type=int, default=4, help="how many robot runs to open")
    args = ap.parse_args()
    bad, watch, fine = [], [], []

    if sh("git", "fetch", "-q", "origin", "main") is None:
        watch.append("Could not refresh origin/main: the data below may be old")

    # Cloud sessions often start with a few days of history only: get about a week
    if (sh("git", "rev-parse", "--is-shallow-repository") or "").strip() == "true" and len((sh("git", "log", f"-{SNAPSHOTS}", "--format=%H", "origin/main", "--", WORLD) or "").split()) < SNAPSHOTS:
        sh("git", "fetch", "-q", "--deepen=60", "origin", "main")

    # 1. Published data
    for name, path in (("France", FRANCE), ("World", WORLD)):
        h = history(path)
        if not h:
            bad.append(f"{name}: no published index found at {path}")
            continue
        hours, now, usual = age(h[0]["updated_at"]), h[0]["total"], statistics.median(x["total"] for x in h)
        known = len(h) >= ENOUGH
        line = f"{name}: {now} events, " + (f"usual level {usual:.0f} over {len(h)} collections" if known else f"usual level UNKNOWN (only {len(h)} collections in the history)") + f", updated {hours:.1f} h ago"
        if not known:
            watch.append(f"{name}: too little history to say if the count is normal")
            usual = 0
        (bad if hours > MAX_AGE_HOURS or now < usual * DROP else fine).append(line)
        if now < usual * 0.9 and now >= usual * DROP:
            watch.append(f"{name}: {100 - 100 * now / usual:.0f} % below the usual level")
        if name == "World":
            for s in h[0]["sources"]:
                past = [x for d in h for x in d["sources"] if x["id"] == s["id"]]
                level = statistics.median(x["count"] for x in past)
                broken = next((i for i, x in enumerate(past) if x["ok"]), len(past))
                if broken:
                    (bad if broken > 1 else watch).append(f"Source {s['id']}: failed {broken} collection(s) in a row, old events still shown ({s['count']})")
                elif not s["count"]:
                    bad.append(f"Source {s['id']}: 0 events")
                elif known and s["count"] < level * DROP and level >= 20:
                    watch.append(f"Source {s['id']}: {s['count']} events, usually {level:.0f}")
            fine.append(f"World sources: {sum(s['ok'] for s in h[0]['sources'])} of {len(h[0]['sources'])} answered")

    # 2. Inside the runs: a green run can hide failures
    url = sh("git", "remote", "get-url", "origin") or ""
    slug = "/".join(re.sub(r"\.git$", "", url.strip()).replace(":", "/").split("/")[-2:])
    raw = gh(f"repos/{slug}/actions/workflows/collect.yml/runs?per_page={args.runs}")
    opened = []
    for run in (json.loads(raw)["workflow_runs"] if raw else []):
        when = run["created_at"][:16].replace("T", " ") + " UTC"
        if run["status"] != "completed":
            fine.append(f"Run of {when}: still running")
            continue
        if run["conclusion"] != "success":
            bad.append(f"Run of {when}: {run['conclusion']} {run['html_url']}")
        jobs = gh(f"repos/{slug}/actions/runs/{run['id']}/jobs")
        job = json.loads(jobs)["jobs"][0]["id"] if jobs else None
        log = gh(f"repos/{slug}/actions/jobs/{job}/logs") if job else None
        if log:
            opened.append((when, [re.sub(r"^\S+Z ", "", x) for x in log.splitlines()]))
    if not opened:
        watch.append("Run logs not readable (no `gh` access): failures hidden inside green runs were NOT checked")
    else:
        fine.append(f"Logs opened: {len(opened)} runs, latest {opened[0][0]}")
        found = {}
        for i, (_, lines) in enumerate(opened):
            region = None
            for x in lines:
                m = re.match(r"Téléchargement région (\w+)", x)
                region = m[1] if m else region
                if x.startswith("! ") or (x.startswith("##[error]")):
                    found.setdefault(x, set()).add(i)
                elif region and re.match(r"\s+0 événements à venir", x):
                    found.setdefault(f"Region {region}: downloaded, but 0 events", set()).add(i)
        for x, runs in found.items():
            if 0 in runs:
                bad.append(f"{x.lstrip('! ')}  [{len(runs)} of the last {len(opened)} runs]")
            else:
                fine.append(f"Gone in the latest run: {x.lstrip('! ')}")
        m = next((m for x in opened[0][1] if (m := re.match(r"Images : (\d+) pages à voir, (\d+) lues, (\d+) images trouvées, .*?(\d+) en erreur", x))), None)
        if m:
            todo, read, got, err = map(int, m.groups())
            line = f"Photo and link search: {read} pages read of {todo}, {got} new photos, {err} errors"
            (watch if todo > 200 and read < todo * 0.1 else fine).append(line)

    for title, rows in (("PROBLEMS", bad), ("TO WATCH", watch), ("FINE", fine)):
        print(f"\n{title} ({len(rows)})")
        for r in rows:
            print(" -", r)


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Lists real outings for the coming weekend, from StreetEZ's published data. Writes nothing.

    python3 .claude/skills/weekend-post/scripts/weekend.py --city Dieppe
    python3 .claude/skills/weekend-post/scripts/weekend.py --near 49.92,1.08 [--radius 30] [--from 2027-01-08]

--near finds the closest town that has enough outings. OpenAgenda is not in these files:
the app asks it live, so the app may show more than this list.
"""
import argparse
import glob
import json
import math
import os
import re
import sys
import unicodedata
from collections import defaultdict
from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), *[".."] * 4))
DATA = os.path.join(ROOT, "docs", "data")
ENOUGH = 5  # a town with fewer outings than this is not picked by --near
CANCELLED = re.compile(r"\b(annule|reporte|deprogramme|cancell?ed|postponed)e?s?\b")


def fold(s):
    return "".join(c for c in unicodedata.normalize("NFD", s or "") if not unicodedata.combining(c)).lower()


def km(a, b, c, d):
    r = math.radians
    h = math.sin(r(c - a) / 2) ** 2 + math.cos(r(a)) * math.cos(r(c)) * math.sin(r(d - b) / 2) ** 2
    return 12742 * math.asin(math.sqrt(h))


def read(path):
    try:
        with open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return None


def slots(ev, days):
    """[(day, start, end)] really announced on these days. No hour given stays empty: never guess one."""
    out = set()
    for p in ev["periods"]:
        for d in days:
            if p["start_date"] <= d.isoformat() <= p["end_date"] and (not p.get("days") or (d.weekday() + 1) % 7 in p["days"]):
                out.add((d.isoformat(), p.get("start_time") or "", p.get("end_time") or ""))
    timed = {d for d, s, _ in out if s}
    return sorted(x for x in out if x[1] or x[0] not in timed)


def main():
    ap = argparse.ArgumentParser()
    where = ap.add_mutually_exclusive_group(required=True)
    where.add_argument("--city")
    where.add_argument("--near", help="LAT,LON")
    ap.add_argument("--radius", type=float, default=30)
    ap.add_argument("--from", dest="day", help="any day; the weekend that follows it is used")
    ap.add_argument("--max", type=int, default=40)
    a = ap.parse_args()

    start = date.fromisoformat(a.day) if a.day else date.today()
    friday = start + timedelta((4 - start.weekday()) % 7) if start.weekday() < 5 else start - timedelta(start.weekday() - 4)
    days = [d for d in (friday, friday + timedelta(1), friday + timedelta(2)) if d >= start]

    events, texts = [], {}
    for folder, kind in (("tiles", "fr"), ("world", "world")):
        for f in glob.glob(os.path.join(DATA, folder, "-*.json")) + glob.glob(os.path.join(DATA, folder, "[0-9]*.json")):
            tile = os.path.join(DATA, "texts", kind, os.path.basename(f))
            for e in read(f) or []:
                s = [] if CANCELLED.search(fold(e["title"])) else slots(e, days)
                if not a.day:  # written today: leave out what is already over, on the clock of that place
                    now = datetime.now(ZoneInfo(e.get("tz") or "Europe/Paris")).strftime("%Y-%m-%d %H:%M")
                    s = [x for x in s if not x[1] or f"{x[0]} {x[2] if x[2] > x[1] else x[1]}" >= now]
                if s:
                    events.append({**e, "slots": s, "tile": tile})
    if not events:
        sys.exit(f"No outing found for {days[0]} to {days[-1]}. The data may be old: run check-robot.")

    towns = defaultdict(list)
    for e in events:
        towns[e["commune"]].append(e)
    centre = lambda es: (sorted(e["lat"] for e in es)[len(es) // 2], sorted(e["lon"] for e in es)[len(es) // 2])
    if a.city:
        hit = [t for t in towns if fold(t) == fold(a.city)]
        if not hit:
            sys.exit(f"No outing in {a.city} this weekend. Use --near LAT,LON, or the name of a bigger town close by.")
        town = max(hit, key=lambda t: len(towns[t]))
    else:
        lat, lon = map(float, a.near.split(","))
        big = sorted((km(lat, lon, *centre(es)), t) for t, es in towns.items() if t and len(es) >= ENOUGH)
        if not big or big[0][0] > 100:
            sys.exit("No town with enough outings within 100 km of this point.")
        town = big[0][1]
        print("Closest towns:", ", ".join(f"{t} ({d:.0f} km)" for d, t in big[:3]))
    lat, lon = centre(towns[town])

    near = [(km(lat, lon, e["lat"], e["lon"]), e) for e in events]
    near = [(d, e) for d, e in near if d <= a.radius]
    # What only happens this weekend first, then what has an hour, then the closest
    near.sort(key=lambda x: (bool(x[1].get("long_running")), not any(s for _, s, _ in x[1]["slots"]), x[0]))
    index = read(os.path.join(DATA, "index.json")) or {}
    print(f"\nTown: {town}. {len(near)} outings within {a.radius:.0f} km, {days[0]} to {days[-1]}. Data of {index.get('updated_at', '?')}.")
    for d, e in near[:a.max]:
        full = (read(e["tile"]) or {}).get(e["id"]) or e.get("summary") or ""
        when = "; ".join(f"{date.fromisoformat(x).strftime('%a %d/%m')} {s + ('-' + n if n else '') if s else '(hour not given)'}" for x, s, n in e["slots"])
        price = "free" if e.get("free") else e.get("price") or "price not given"
        link = e["url"] if e.get("v") else "no checked link"
        print(f"\n[{e['id']}] {e['title']}\n  {e['category']} | {e.get('venue') or 'place not given'} | {e['commune']} ({d:.0f} km){' | long-running' if e.get('long_running') else ''}"
              f"\n  {when}\n  {price} | {link}\n  {' '.join(full.split())[:330]}")


if __name__ == "__main__":
    main()

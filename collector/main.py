"""Collecteur de sorties : récupère, nettoie, catégorise et range les
événements à venir des grandes villes françaises.

Usage :
    python -m collector.main                 # collecte réelle (DATAtourisme)
    python -m collector.main --sample f.csv  # test hors ligne sur un CSV local
"""
import argparse
import hashlib
import json
import math
import os
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from . import datatourisme
from .categorize import LLMEnricher, rule_based

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CITIES_FILE = os.path.join(ROOT, "config", "cities.json")
OUT_DIR = os.path.join(ROOT, "docs", "data")
TZ = ZoneInfo("Europe/Paris")
HORIZON_DAYS = int(os.environ.get("HORIZON_DAYS", "45"))
MAX_LLM_CALLS = int(os.environ.get("MAX_LLM_CALLS", "400"))


def distance_km(lat1, lon1, lat2, lon2):
    r = 6371.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def nearest_city(raw, cities):
    best = None
    for c in cities:
        d = distance_km(raw["lat"], raw["lon"], c["lat"], c["lon"])
        if d <= c["radius_km"] and (best is None or d < best[1]):
            best = (c, d)
    return best


def clean(text, limit=None):
    text = re.sub(r"<[^>]+>", " ", text or "")
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit].rsplit(" ", 1)[0] + "…" if limit and len(text) > limit else text


def build_event(raw, city, dist, today, horizon):
    periods = [p for p in raw["periods"] if p["start_date"] <= horizon]
    if not periods:
        return None
    first = periods[0]
    title = clean(raw["name"], 140)
    if not title:
        return None
    uid = hashlib.sha1((raw["uri"] or title).encode()).hexdigest()[:16]
    span_days = (datetime.fromisoformat(periods[-1]["end_date"]) - datetime.fromisoformat(first["start_date"])).days
    return {
        "id": uid,
        "title": title,
        "city": city["slug"],
        "venue": clean(raw["address"], 120),
        "commune": raw["commune"],
        "lat": round(raw["lat"], 5), "lon": round(raw["lon"], 5),
        "distance_km": round(dist, 1),
        "periods": periods[:60],
        "start_date": max(first["start_date"], today),
        "end_date": periods[-1]["end_date"],
        "start_time": first["start_time"],
        "long_running": span_days > 14,
        "types": raw["types"],
        "description": clean(raw["description"], 600),
        "url": raw["url"] if raw["url"].startswith("http") else "",
        "image": raw.get("image", ""),
        "source": "DATAtourisme",
        "source_uri": raw["uri"],
    }


def dedupe(events):
    seen, out = set(), []
    for e in events:
        key = (re.sub(r"\W+", "", e["title"].lower())[:50], e["start_date"], round(e["lat"], 3), round(e["lon"], 3))
        if key not in seen:
            seen.add(key)
            out.append(e)
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--sample", help="CSV local à utiliser à la place du téléchargement")
    ap.add_argument("--today", help="date du jour forcée (AAAA-MM-JJ), pour les tests")
    args = ap.parse_args()

    now = datetime.now(TZ)
    today = args.today or now.date().isoformat()
    horizon = (datetime.fromisoformat(today) + timedelta(days=HORIZON_DAYS)).date().isoformat()
    with open(CITIES_FILE, encoding="utf-8") as f:
        cities = json.load(f)
    os.makedirs(OUT_DIR, exist_ok=True)

    # 1. Collecte des données brutes, région par région
    raws = []
    if args.sample:
        with open(args.sample, encoding="utf-8-sig", newline="") as f:
            raws = list(datatourisme.parse_rows(f, today))
        print(f"Échantillon : {len(raws)} événements à venir")
    else:
        files = datatourisme.list_region_files()
        regions = sorted({c["region"] for c in cities})
        for region in regions:
            if region not in files:
                print(f"! Région {region} introuvable dans DATAtourisme")
                continue
            print(f"Téléchargement région {region}…", flush=True)
            try:
                got = datatourisme.fetch_region(files[region], today)
            except Exception as exc:
                print(f"! Échec région {region} : {exc}")
                continue
            print(f"  {len(got)} événements à venir")
            raws.extend(got)

    # 2. Rattachement à la ville la plus proche, nettoyage, dédoublonnage
    by_city = defaultdict(list)
    for raw in raws:
        match = nearest_city(raw, cities)
        if not match:
            continue
        ev = build_event(raw, match[0], match[1], today, horizon)
        if ev:
            by_city[ev["city"]].append(ev)

    # 3. Catégorisation (règles, puis LLM si une clé est configurée)
    llm = LLMEnricher(os.path.join(OUT_DIR, "llm_cache.json"), MAX_LLM_CALLS)
    index = []
    for city in cities:
        events = dedupe(sorted(by_city.get(city["slug"], []), key=lambda e: (e["start_date"], e["start_time"] or "99")))
        for ev in events:
            ev["category"], ev["free"], ev["family"] = rule_based(ev)
            ev["summary"] = clean(ev["description"], 180)
            extra = llm.enrich(ev)
            if extra:
                if extra["category"] != "Autre":
                    ev["category"] = extra["category"]
                ev["summary"] = extra["summary"] or ev["summary"]
                ev["free"] = ev["free"] or extra["free"]
                ev["family"] = ev["family"] or extra["family"]
            ev.pop("types", None)
            ev["description"] = clean(ev["description"], 400)
        payload = {"city": city, "updated_at": now.isoformat(timespec="minutes"), "count": len(events), "events": events}
        with open(os.path.join(OUT_DIR, f"{city['slug']}.json"), "w", encoding="utf-8") as f:
            json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))
        index.append({"slug": city["slug"], "name": city["name"], "count": len(events)})
        print(f"{city['name']:<12} {len(events):>5} événements")
    llm.save()

    with open(os.path.join(OUT_DIR, "cities.json"), "w", encoding="utf-8") as f:
        json.dump({"updated_at": now.isoformat(timespec="minutes"), "llm": llm.enabled,
                   "llm_calls": llm.calls, "cities": index}, f, ensure_ascii=False, indent=1)

    if not args.sample and sum(c["count"] for c in index) == 0:
        print("Aucun événement collecté : vérifier les journaux ci-dessus.")
        sys.exit(1)


if __name__ == "__main__":
    main()

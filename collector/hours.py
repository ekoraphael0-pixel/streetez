"""Horaires des événements DATAtourisme.

Les exports CSV ne contiennent que des dates. Les heures de début et de fin
se trouvent dans l'export complet (N-Triples, environ 1,7 Go compressé),
publié une fois par jour. On le télécharge, on garde seulement les lignes
utiles, puis on relie chaque événement à ses périodes.

    <événement> core#takesPlaceAt <période>
    <période>   core#startDate / endDate / startTime / endTime / appliesOnDay
"""
import os
import re
import subprocess
import tempfile
import requests

DATASET_API = "https://www.data.gouv.fr/api/1/datasets/datatourisme-la-plateforme-nationale-des-donnees-touristiques/"
CORE = "https://www.datatourisme.fr/ontology/core#"
FIELDS = ("startDate", "endDate", "startTime", "endTime", "appliesOnDay")
DAYS = {"Sunday": 0, "Monday": 1, "Tuesday": 2, "Wednesday": 3, "Thursday": 4, "Friday": 5, "Saturday": 6}

PLACE_RE = re.compile(r"^<([^>]+)> <" + re.escape(CORE) + r"takesPlaceAt> <([^>]+)>")
FIELD_RE = re.compile(r"^<([^>]+)> <" + re.escape(CORE) + r"(" + "|".join(FIELDS) + r")> (?:\"([^\"]*)\"|<([^>]+)>)")


def download(path):
    resources = requests.get(DATASET_API, timeout=60).json()["resources"]
    url = next(r["url"] for r in resources if r.get("title") == "datatourisme.nt.zip")
    with requests.get(url, stream=True, timeout=120) as r:
        r.raise_for_status()
        with open(path, "wb") as f:
            for chunk in r.iter_content(1 << 20):
                f.write(chunk)


def filter_lines(zip_path, out_path):
    """Décompresse à la volée et ne garde que les lignes de dates et d'heures."""
    patterns = [f"<{CORE}{p}>" for p in ("takesPlaceAt",) + FIELDS]
    args = [a for p in patterns for a in ("-e", p)]
    with open(out_path, "wb") as out:
        unzip = subprocess.Popen(["unzip", "-p", zip_path], stdout=subprocess.PIPE)
        grep = subprocess.run(["grep", "-F", *args], stdin=unzip.stdout, stdout=out,
                              env={**os.environ, "LC_ALL": "C"})
        unzip.stdout.close()
        if unzip.wait() != 0 or grep.returncode != 0:
            raise RuntimeError(f"Lecture de l'export complet impossible (unzip {unzip.returncode}, grep {grep.returncode})")


def _hm(values):
    m = re.match(r"(\d{2}:\d{2})", min(values)) if values else None
    return m.group(1) if m else None


def to_period(fields):
    if not fields.get("startDate"):
        return None
    start = min(fields["startDate"])[:10]
    end = max(fields.get("endDate") or [start])[:10]
    t1, t2 = _hm(fields.get("startTime")), _hm(fields.get("endTime"))
    if t1 == "00:00" and t2 in (None, "00:00", "23:59"):
        t1 = t2 = None  # "toute la journée", pas un vrai horaire
    if t2 == t1:
        t2 = None
    period = {"start_date": start, "end_date": max(start, end), "start_time": t1, "end_time": t2}
    days = sorted({DAYS[d.rsplit("/", 1)[-1]] for d in fields.get("appliesOnDay", []) if d.rsplit("/", 1)[-1] in DAYS})
    if days and len(days) < 7:
        period["days"] = days
    return period


def parse(path, wanted):
    """Renvoie {uri_événement: [périodes]} pour les événements demandés."""
    links, needed = {}, set()
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = PLACE_RE.match(line)
            if m and m.group(1) in wanted:
                links.setdefault(m.group(1), []).append(m.group(2))
                needed.add(m.group(2))
    nodes = {}
    with open(path, encoding="utf-8", errors="replace") as f:
        for line in f:
            m = FIELD_RE.match(line)
            if m and m.group(1) in needed:
                nodes.setdefault(m.group(1), {}).setdefault(m.group(2), []).append(m.group(3) or m.group(4))
    out = {}
    for uri, ids in links.items():
        periods = [p for p in (to_period(nodes.get(i, {})) for i in ids) if p]
        if periods:
            out[uri] = periods
    return out


def fetch(wanted):
    with tempfile.TemporaryDirectory() as tmp:
        zip_path, nt_path = os.path.join(tmp, "dt.zip"), os.path.join(tmp, "dt.nt")
        download(zip_path)
        filter_lines(zip_path, nt_path)
        os.remove(zip_path)
        return parse(nt_path, wanted)

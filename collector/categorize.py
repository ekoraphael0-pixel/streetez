"""Catégorisation des événements.

1. Règles par mots-clés (gratuit, instantané).
2. Optionnel : Claude Haiku pour les cas non reconnus + résumé en 2 lignes,
   si la variable ANTHROPIC_API_KEY est définie. Les résultats sont mis en
   cache pour ne jamais retraiter (ni repayer) le même événement.
"""
import json
import os
import re
import unicodedata
import requests

CATEGORIES = ["Concert", "Spectacle", "Expo", "Festival", "Marché", "Sport",
              "Atelier", "Visite", "Soirée", "Cinéma", "Conférence", "Autre"]

# Un mot finissant par "*" est un préfixe (symphon* -> symphonique) ;
# sinon le mot doit apparaître entier (pluriel en "s" ou "x" accepté).
RULES = [
    ("Festival",   ["festival", "fete de la", "fete des", "fetes", "carnaval", "feria"]),
    ("Concert",    ["concert", "musique", "music", "jazz", "rock", "rap", "hip-hop", "orchestre", "chorale", "recital", "symphon*", "dj", "electro"]),
    ("Spectacle",  ["spectacle", "theatre", "theater", "danse", "dance", "cirque", "humour", "humor", "comedie", "opera", "ballet", "one man show", "marionnette", "conte", "stand-up", "cabaret", "acrobatie", "magie", "comedy"]),
    ("Expo",       ["exposition", "exhibition", "expo", "galerie", "vernissage", "musee", "museum", "visual arts"]),
    ("Marché",     ["marche", "market", "brocante", "vide-grenier", "vide grenier", "foire", "braderie", "puces", "artisanat", "bourse aux", "sale event"]),
    ("Sport",      ["sport*", "match", "course a pied", "marathon", "trail", "randonnee", "velo", "football", "rugby", "tournoi", "yoga", "fitness", "natation"]),
    ("Atelier",    ["atelier", "workshop", "stage", "initiation", "cours de", "masterclass", "activite manuelle", "activite enfant", "activite creative", "loisirs creatifs"]),
    ("Visite",     ["visite", "visites guidees", "balade", "decouverte", "patrimoine", "promenade", "circuit", "sortie nature", "escape game", "rambling", "chasse au tresor"]),
    ("Cinéma",     ["cinema", "projection", "film", "court-metrage", "screening"]),
    ("Conférence", ["conference", "rencontre", "debat", "table ronde", "lecture", "dedicace", "talk"]),
    ("Soirée",     ["soiree", "party", "club", "afterwork", "apero", "bal", "guinguette", "karaoke", "reveillon"]),
]


def _pattern(word):
    if word.endswith("*"):
        return r"\b" + re.escape(word[:-1])
    return r"\b" + re.escape(word) + r"[sx]?\b"


RULE_RE = [(cat, re.compile("|".join(_pattern(w) for w in words))) for cat, words in RULES]

FREE_WORDS = ["gratuit", "entree libre", "acces libre", "free entry", "entree gratuite"]
FAMILY_WORDS = ["enfant", "famille", "familial", "jeune public", "kids", "des 3 ans", "des 6 ans", "parent", "bebe", "tout-petit"]


def _norm(text):
    text = unicodedata.normalize("NFKD", text or "").encode("ascii", "ignore").decode()
    return re.sub(r"\s+", " ", text.lower())


def _first_match(source):
    """Catégorie dont un mot-clé apparaît en premier ("[Atelier] Les contes" -> Atelier)."""
    best = None
    for rank, (cat, rx) in enumerate(RULE_RE):
        m = rx.search(source)
        if m and (best is None or (m.start(), rank) < best[:2]):
            best = (m.start(), rank, cat)
    return best[2] if best else None


def rule_based(event):
    """Renvoie (catégorie, gratuit, famille) : d'abord le titre, puis les types officiels, puis la description."""
    title = _norm(event.get("title", ""))
    names = re.findall(r"[#/]([A-Za-z]+)(?=\||$)", event.get("types", "")) or [event.get("types", "")]
    types = _norm(" ".join(re.sub(r"(?<=[a-z])(?=[A-Z])", " ", n) for n in names))
    description = _norm(event.get("description", ""))
    category = _first_match(title) or _first_match(types) or _first_match(description[:200]) or "Autre"
    text = title + " " + description
    paid = re.search(r"\d ?(€|euros?)|payant|tarif (plein|reduit)|gratuit\w* (pour|aux?|jusqu|moins|- ?de|des|sous)", text)
    free = any(w in title for w in FREE_WORDS) or (not paid and any(w in description for w in FREE_WORDS))
    family = any(w in text for w in FAMILY_WORDS)
    return category, free, family


LLM_PROMPT = """Tu classes des événements culturels et de loisirs en France.
Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour :
{{"category": une valeur parmi {cats},
  "summary": "résumé accrocheur en français, 2 phrases courtes maximum, sans inventer d'information",
  "free": true si l'entrée est explicitement gratuite sinon false,
  "family": true si adapté aux enfants/familles sinon false}}

Titre : {name}
Types : {types}
Description : {description}"""


class LLMEnricher:
    def __init__(self, cache_path, max_calls):
        self.key = os.environ.get("ANTHROPIC_API_KEY")
        self.model = os.environ.get("LLM_MODEL", "claude-haiku-5-5")
        self.cache_path = cache_path
        self.max_calls = max_calls
        self.calls = 0
        try:
            with open(cache_path, encoding="utf-8") as f:
                self.cache = json.load(f)
        except (OSError, ValueError):
            self.cache = {}

    @property
    def enabled(self):
        return bool(self.key)

    def enrich(self, event):
        """Renvoie un dict {category, summary, free, family} ou None."""
        uid = event["id"]
        if uid in self.cache:
            return self.cache[uid]
        if not self.enabled or self.calls >= self.max_calls:
            return None
        self.calls += 1
        prompt = LLM_PROMPT.format(cats=CATEGORIES, name=event["title"],
                                   types=event.get("types", "")[:300],
                                   description=event.get("description", "")[:1500])
        try:
            r = requests.post(
                "https://api.anthropic.com/v1/messages",
                headers={"x-api-key": self.key, "anthropic-version": "2023-06-01",
                         "content-type": "application/json"},
                json={"model": self.model, "max_tokens": 300,
                      "messages": [{"role": "user", "content": prompt}]},
                timeout=60,
            )
            r.raise_for_status()
            text = r.json()["content"][0]["text"]
            data = json.loads(text[text.find("{"): text.rfind("}") + 1])
            if data.get("category") not in CATEGORIES:
                data["category"] = "Autre"
            result = {"category": data["category"], "summary": str(data.get("summary", ""))[:300],
                      "free": bool(data.get("free")), "family": bool(data.get("family"))}
        except Exception as exc:  # une erreur LLM ne doit jamais bloquer la collecte
            print(f"  LLM ignoré pour {uid[:60]} : {exc}")
            return None
        self.cache[uid] = result
        return result

    def save(self):
        with open(self.cache_path, "w", encoding="utf-8") as f:
            json.dump(self.cache, f, ensure_ascii=False)

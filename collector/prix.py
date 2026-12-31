"""Prix annoncés par l'organisateur, lus dans le texte complet de la fiche.

Même règle que saidPrice() dans docs/index.html : les lots, cautions, emplacements
et suppléments ne sont pas des prix d'entrée. Rien n'est estimé ici.
"""
import re

NOMBRE = r"\d{1,3}(?:[.,]\d{1,2})?"
FOURCHETTE = re.compile(r"(?<![\dh:.,/])(" + NOMBRE + r")\s?(?:à|a|-|–|>|/|ou|et)\s?(" + NOMBRE + r")\s?(?:€|euros?\b)", re.I)
MONTANT = re.compile(r"(\d{1,3}(?:[ .,]\d{1,2})?)\s?(?:€|euros?\b)(?:\s?(\d{2})(?!\d))?", re.I)
PAS_AVANT = re.compile(r"(gagner|gain|lots?\b|bons? d.achats?|partie|cagnotte|valeur|remporte|caution|exposants?|m[eè]tre|emplacement|suppl[eé]ment|adh[eé]sion|cotisation|kg|dotation|prix de)[^.!?\n€]{0,40}$", re.I)
PAS_APRES = re.compile(r"\s?(/ ?|le |du |par )?\s?(m[eè]tre|m\b|ml\b|kg|de (lots?|gains?|bons?)|en bons?|l.emplacement|reverse)", re.I)


def _f(texte):
    return float(texte.replace(",", "."))


def _euro(v):
    return (f"{v:.2f}".replace(".", ",") if v % 1 else str(int(v)))


def prix_annonce(texte):
    """« 5 € », « 5 à 12 € », ou "" si l'organisateur n'écrit aucun prix d'entrée."""
    texte = FOURCHETTE.sub(lambda m: f"{m[1]} € / {m[2]} €" if _f(m[1]) <= _f(m[2]) else m[0], texte or "")
    vus = []
    for m in MONTANT.finditer(texte):
        v = float(re.sub(r"[ ,]", ".", m[1], count=1) + (f".{m[2]}" if m[2] and not re.search(r"[.,]", m[1]) else ""))
        if 1 <= v <= 250 and not PAS_AVANT.search(texte[max(0, m.start() - 48):m.start()]) and not PAS_APRES.match(texte[m.end():m.end() + 26]):
            vus.append(v)
    if not vus:
        return ""
    a, b = min(vus), max(vus)
    return f"{_euro(a)}\u00a0€" if a == b else f"{_euro(a)} à {_euro(b)}\u00a0€"

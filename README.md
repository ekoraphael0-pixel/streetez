# StreetEZ : prototype

L'app trouve les sorties autour de toi : partout en France, et dans les villes et régions du monde qui publient leur agenda en open data.

## Comment ça marche

1. **Ta position.** L'app demande ta localisation (ou tu tapes une ville) et retrouve le nom de ta commune via la Base Adresse Nationale.
2. **Trois familles de sources réunies :**
   - **OpenAgenda**, la base nationale des agendas de mairies, salles et organisateurs. L'app l'interroge en direct autour de ta position, dans le rayon choisi (3 à 50 km).
   - **DATAtourisme**, l'open data des offices de tourisme. Un robot GitHub la télécharge 2 fois par jour (la source change une fois par jour), avec les heures de début et de fin quand l'office de tourisme les a saisies, pour **toutes les régions** et la range par zones GPS de 0,5° (`docs/data/tiles/`). L'app ne charge que les zones autour de toi.
   - **Monde**, 24 agendas officiels sans clé (`collector/world.mjs`), rangés dans `docs/data/world/`. Si une source tombe en panne, ses événements précédents restent affichés et les autres continuent.
3. Les heures et « Ce soir » suivent le fuseau horaire du lieu cherché. L'app est en français ou en anglais selon le téléphone (réglable dans Profil).
4. Les événements sont dédoublonnés, triés par date et distance, et classés (Concert, Expo, Marché…, Gratuit, Famille). Les événements annulés, reportés ou en ligne sont retirés.

## Fichiers

- `docs/index.html` : l'app (une seule page, à ouvrir sur le téléphone puis « Ajouter à l'écran d'accueil »)
- `collector/main.py` : le robot DATAtourisme (France)
- `collector/world.mjs` : le robot monde. Tester une seule source : `node collector/world.mjs nyc`
- `.github/workflows/collect.yml` : lance le robot 2 fois par jour

## Sources du monde

| Pays | Villes et régions |
|---|---|
| Finlande | Helsinki, Espoo |
| Suède | Stockholm, Göteborg |
| Allemagne | Berlin, Cologne, Neuss |
| Espagne | Madrid, Barcelone, Catalogne, Pays basque et Navarre, Castille-et-León, Saragosse |
| Italie | Bologne, Tyrol du Sud |
| France | Paris (en plus d'OpenAgenda et DATAtourisme) |
| Canada | Toronto, Montréal, Calgary |
| États-Unis | New York (parcs), San Francisco |
| Australie | Brisbane |
| Asie | Hong Kong, Taïwan |

**Ajouter une source** : copier un bloc dans `SOURCES` (`collector/world.mjs`), changer l'adresse et la correspondance des champs.

**Avant de gagner de l'argent avec l'app**, relire les conditions de réutilisation des sources dont la licence n'a pas été vérifiée : Berlin, Cologne, Göteborg, Madrid, Saragosse, Catalogne, Pays basque, Calgary, New York, Hong Kong, Taïwan. Licence vérifiée : Helsinki, Espoo, Stockholm, Neuss, Barcelone, Castille-et-León, Bologne, Montréal, Brisbane (CC BY), Tyrol du Sud (CC0), San Francisco (PDDL), Paris (ODbL), Toronto (Open Government Licence).

## Options
- **IA (facultatif)** : ajoute le secret `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions) pour un meilleur classement et des résumés des événements DATAtourisme.

## Crédits obligatoires
Données OpenAgenda via Opendatasoft, sous licence ODbL ; DATAtourisme sous Licence Ouverte 2.0 ; chaque source du monde est citée automatiquement (champ `credit`). Ces mentions sont affichées dans l'app : il faut les garder.

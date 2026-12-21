# StreetEZ : prototype

L'app trouve toutes les sorties autour de toi, partout en France, sans liste de villes à gérer.

## Comment ça marche

1. **Ta position.** L'app demande ta localisation (ou tu tapes une ville) et retrouve le nom de ta commune via la Base Adresse Nationale.
2. **Deux sources réunies :**
   - **OpenAgenda**, la base nationale des agendas de mairies, salles et organisateurs. L'app l'interroge en direct autour de ta position, dans le rayon choisi (3 à 50 km).
   - **DATAtourisme**, l'open data des offices de tourisme. Un robot GitHub la télécharge 2 fois par jour (la source change une fois par jour), avec les heures de début et de fin quand l'office de tourisme les a saisies, pour **toutes les régions** et la range par zones GPS de 0,5° (`docs/data/tiles/`). L'app ne charge que les zones autour de toi.
3. Les événements sont dédoublonnés, triés par date et distance, et classés (Concert, Expo, Marché…, Gratuit, Famille). Les événements annulés, reportés ou en ligne sont retirés.

## Fichiers

- `docs/index.html` : l'app (une seule page, à ouvrir sur le téléphone puis « Ajouter à l'écran d'accueil »)
- `collector/` : le robot DATAtourisme
- `.github/workflows/collect.yml` : lance le robot 2 fois par jour

## Options
- **IA (facultatif)** : ajoute le secret `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions) pour un meilleur classement et des résumés des événements DATAtourisme.

## Crédits obligatoires
Données OpenAgenda via Opendatasoft, sous licence ODbL ; DATAtourisme sous Licence Ouverte 2.0. Ces mentions sont affichées dans l'app : il faut les garder.

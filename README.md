# StreetEZ : prototype

L'app trouve les sorties autour de toi : partout en France, et dans les villes et régions du monde qui publient leur agenda en open data.

## Comment ça marche

1. **Ta position.** L'app demande ta localisation (ou tu tapes une ville) et retrouve le nom de ta commune via la Base Adresse Nationale.
2. **Trois familles de sources réunies :**
   - **OpenAgenda**, la base nationale des agendas de mairies, salles et organisateurs. L'app l'interroge en direct autour de ta position, dans le rayon choisi (3 à 50 km).
   - **DATAtourisme**, l'open data des offices de tourisme. Un robot GitHub la télécharge 4 fois par jour, avec les heures de début et de fin quand l'office de tourisme les a saisies, pour **toutes les régions** et la range par zones GPS de 0,5° (`docs/data/tiles/`). L'app ne charge que les zones autour de toi.
   - **Monde**, 23 agendas officiels sans clé (`collector/world.mjs`), rangés dans `docs/data/world/`. Si une source tombe en panne, ses événements précédents restent affichés et les autres continuent.
3. Les heures et « Ce soir » suivent le fuseau horaire du lieu cherché. L'app est en français ou en anglais selon le téléphone (réglable dans Profil).
4. Les événements sont dédoublonnés, triés par date et distance, et classés (Concert, Expo, Marché…, Gratuit, Famille). Les événements annulés, reportés ou en ligne sont retirés.

## Fichiers

- `docs/index.html` : l'app (une seule page, à ouvrir sur le téléphone puis « Ajouter à l'écran d'accueil »)
- `collector/main.py` : le robot DATAtourisme (France)
- `collector/world.mjs` : le robot monde. Tester une seule source : `node collector/world.mjs nyc`
- `.github/workflows/collect.yml` : lance les robots 4 fois par jour

## Accueil selon l'heure et questions

- De 4 h à 15 h : « Aujourd'hui ». Ensuite : « Ce soir », ou « Demain » si la personne a répondu qu'elle sort rarement le soir. Réglages : `DAY_START` et `EVENING` dans `docs/index.html`, à l'heure du lieu cherché.
- « Ce soir » : ce qui commence après 17 h ou dure encore après 19 h, le plus tôt et le plus près d'abord (`tonight`).
- Deux questions au premier lancement (`ASK`). Les réponses changent l'ordre (`WITH`, `taste`), elles ne cachent rien. Elles restent sur le téléphone.

## Images officielles

Ordre de priorité : photo fournie par la source ; photo de l'export DATAtourisme, avec son crédit ; image déclarée par la page officielle de l'événement (`collector/images.mjs`). À défaut, l'app montre une photo d'ambiance libre de droits (StockSnap, CC0) choisie selon la catégorie et le titre : `AMBIANCE` et `THEMES` dans `docs/index.html`, copiées par `collector/ambiance.mjs`.

- Les images ne sont pas copiées : elles s'affichent depuis le site d'origine, avec son nom.
- Le robot suit `robots.txt` et le délai demandé par chaque site. Certains imposent 10 s entre deux pages (Barcelone) : leurs images arrivent en plusieurs passages, les événements les plus proches d'abord.
- Logos, visuels répétés sur plus de 12 événements, photos aux droits expirés et images bloquées sont écartés.
- Les photos restent la propriété de leurs auteurs. Si quelqu'un demande un retrait, ajouter son site à `BLOCKED`.

## Contrôle des liens

Des sites d'organisateurs sont parfois piratés ou rachetés alors que les fiches officielles pointent encore vers eux. L'app n'ouvre donc un lien que si le robot l'a vérifié (`v` dans les données) :

- la page doit parler de l'événement, du lieu ou de la commune (`collector/links.mjs`) ;
- casinos en ligne, domaines à vendre, redirections sans rapport et pages disparues sont écartés, et tout le site avec ;
- sans vérification possible, le bouton devient « Chercher sur le web ».

Chaque lien est revérifié tous les 14 jours, et la raison d'un blocage est notée dans le journal et dans `docs/data/images/cache.json` (`w`). Pour bloquer ou autoriser un site à la main : `SPAM` et `TRUSTED` dans `collector/links.mjs`.

## Sources du monde

| Pays | Villes et régions |
|---|---|
| Finlande | Helsinki, Espoo |
| Suède | Stockholm, Göteborg |
| Allemagne | Berlin, Cologne, Neuss |
| Espagne | Madrid, Barcelone, Catalogne, Pays basque et Navarre, Castille-et-León, Saragosse |
| Italie | Bologne, Tyrol du Sud |
| France | Paris (en plus d'OpenAgenda et DATAtourisme) |
| Canada | Montréal, Calgary |
| États-Unis | New York (parcs), San Francisco |
| Australie | Brisbane |
| Asie | Hong Kong, Taïwan |

**Ajouter une source** : copier un bloc dans `SOURCES` (`collector/world.mjs`), changer l'adresse et la correspondance des champs.

**Avant de gagner de l'argent avec l'app**, relire les conditions de réutilisation des sources dont la licence n'a pas été vérifiée : Berlin, Cologne, Göteborg, Madrid, Saragosse, Catalogne, Pays basque, Calgary, New York, Hong Kong, Taïwan. Licence vérifiée : Helsinki, Espoo, Stockholm, Neuss, Barcelone, Castille-et-León, Bologne, Montréal, Brisbane (CC BY), Tyrol du Sud (CC0), San Francisco (PDDL), Paris (ODbL).

## Options
- **IA (facultatif)** : ajoute le secret `ANTHROPIC_API_KEY` (Settings → Secrets and variables → Actions) pour un meilleur classement et des résumés des événements DATAtourisme.

## Crédits obligatoires
Données OpenAgenda via Opendatasoft, sous licence ODbL ; DATAtourisme sous Licence Ouverte 2.0 ; chaque source du monde est citée automatiquement (champ `credit`). Ces mentions sont affichées dans l'app : il faut les garder.

## Fiche d'un événement

Appuyer sur un événement ouvre une fiche plein écran par-dessus la page : photo, date, lieu, prix, description, prochaines dates, puis des événements semblables. Le geste « retour » du téléphone la ferme.

La description complète est chargée seulement à l'ouverture : en direct pour OpenAgenda, et depuis `docs/data/texts/fr/` ou `docs/data/texts/world/` pour les autres sources (un fichier par zone GPS, écrit par les robots).

## Compteur de visites

`COUNT`, dans `docs/index.html`, est le code du compte GoatCounter (vide = rien n'est compté). L'app envoie seulement des nombres : visites, nouvelles personnes, personnes qui reviennent, fiches ouvertes, clics sur « billets » et « itinéraire », favoris, partages. Aucun nom, aucune position exacte (au mieux le pays ou la région, déduit par GoatCounter), aucun cookie. Chacun peut le désactiver dans Profil.

## « Tu connais ? » : un lieu à découvrir par jour

L'app demande à OpenStreetMap (serveur Overpass, sans clé) les boutiques et lieux singuliers autour de la ville : collection, jeux, brocante, thé, galeries, points de vue, etc. Les grandes enseignes sont écartées. La position envoyée est arrondie à 1 km, et la réponse est gardée 14 jours sur le téléphone.

Le choix dépend des goûts cochés (`LIKES`), qui servent aussi à classer les sorties. Les phrases (`PLACES`) ne disent que ce que la carte sait : le type du lieu, son nom, sa distance. Ne jamais y ajouter d'affirmation non vérifiée. Si l'app grandit beaucoup, il faudra préparer ces lieux avec le robot plutôt que d'interroger Overpass depuis chaque téléphone.

Chaque goût a son univers (police, couleurs, forme des boutons) : bloc `[data-t=…]` dans les styles de `docs/index.html`, polices libres dans `docs/fonts/` (licences dans `LICENCES.txt`).

## Gav et « Mon planning » (StreetEZ+)

Dès que l'agenda et les lieux sont chargés, la page Planning propose un week-end prêt (`makeWeekend`, dans `docs/index.html`). Des règles simples, sans IA :

- seulement des sorties dont l'horaire est donné ; un lieu seulement si ses horaires se lisent sans ambiguïté (`openOn`) ;
- jamais deux sorties en même temps, avec le temps du trajet entre les deux ; deux par jour au maximum avec des enfants ;
- rien le soir pour qui sort rarement le soir ; rien le 25 décembre ni le 1er janvier.

« Mon planning » reste sur le téléphone. La page porte la mention StreetEZ+ mais rien n'est encore bloqué ni payant. Si une sortie prévue disparaît de l'agenda officiel ou change d'heure, l'app le signale (`news`). Le calendrier passe par un lien Google Agenda ou un fichier `.ics` fabriqué sur place (rappels la veille et 1 h avant) : aucun serveur.

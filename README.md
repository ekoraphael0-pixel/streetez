# Sorties : prototype du collecteur

Ce robot tourne tout seul dans le cloud (GitHub, gratuit). **4 fois par jour**, il :

1. télécharge les événements à venir de DATAtourisme, l'open data national des offices de tourisme (Licence Ouverte 2.0) ;
2. garde ceux qui se trouvent dans les **10 plus grandes villes** (`config/cities.json`) ;
3. nettoie et dédoublonne les événements, puis les catégorise (Concert, Expo, Marché, etc.) et détecte les mentions « Gratuit » et « Famille » ;
4. *(optionnel)* passe les événements dans Claude Haiku pour un meilleur classement et un résumé en 2 phrases ;
5. publie un fichier par ville (`docs/data/<ville>.json`) et une page mobile pour consulter le tout.

## Mise en ligne (environ 10 minutes, sans coder)

1. Crée un compte sur **github.com**, puis un dépôt **public** (bouton « New repository »), par exemple `sorties`.
2. Dans le dépôt : **Add file → Upload files**, puis glisse **tout le contenu** du dossier (y compris le dossier `.github`). Valide avec « Commit changes ».
   > Si le dossier `.github` n'apparaît pas (il est masqué sur Mac et Windows), crée le fichier à la main : **Add file → Create new file**, nomme-le `.github/workflows/collect.yml` et colles-y le contenu du fichier.
3. **Settings → Actions → General → Workflow permissions** : coche « Read and write permissions », puis Save.
4. **Settings → Pages** : Source « Deploy from a branch », Branch `main`, dossier `/docs`, puis Save.
5. Onglet **Actions** → « Collecte des sorties » → **Run workflow**. La première collecte prend quelques minutes.
6. Ta page est en ligne à l'adresse `https://<ton-pseudo>.github.io/sorties/`.

Ensuite, tout se fait automatiquement, 4 fois par jour.

### Activer l'IA (optionnel)
**Settings → Secrets and variables → Actions → New repository secret** : nom `ANTHROPIC_API_KEY`, valeur = ta clé API Anthropic.
Les résultats sont mis en cache : chaque événement n'est analysé qu'une seule fois. `MAX_LLM_CALLS` (dans `.github/workflows/collect.yml`) limite le nombre d'appels par passage, et donc la dépense.

## Ajouter des villes
Ajoute une ligne dans `config/cities.json` avec le nom, le code région (`idf`, `ara`, `pac`, `occ`, `naq`, `hdf`, `ges`, `pdl`, `bre`, `nor`, `cvl`, `bfc`, `cor`), les coordonnées GPS du centre et le rayon en km. Rien d'autre à changer.

## Si la première collecte échoue
Ouvre l'onglet Actions et clique sur la collecte en échec. Si le message indique « Colonnes non reconnues », c'est que le format de l'export DATAtourisme a changé. Le journal liste les nouvelles colonnes : copie-le pour que l'on ajuste `collector/datatourisme.py`.

## Tester sur un ordinateur
```
pip install -r requirements.txt
python -m collector.main --sample tests/sample_datatourisme.csv --today 2026-12-16
```
(`tests/sample_datatourisme.csv` contient uniquement des événements fictifs marqués [TEST].)

#!/usr/bin/env bash
# Publie docs/data et docs/ambiance, même si quelqu'un a publié entre-temps :
# on part toujours de la dernière version en ligne (code compris), et on y pose les données fraîches.
publier() {
  set -e
  local branche="${GITHUB_REF_NAME:-main}"
  git config user.name "collecteur-bot"
  git config user.email "collecteur-bot@users.noreply.github.com"
  mkdir -p docs/data docs/ambiance
  for essai in 1 2 3 4 5; do
    git fetch -q --depth=1 origin "$branche"
    git reset -q --mixed FETCH_HEAD
    git checkout -q FETCH_HEAD -- . ':(exclude)docs/data' ':(exclude)docs/ambiance'
    git add -A docs/data docs/ambiance
    if git diff --cached --quiet; then echo "Rien de nouveau à publier"; return 0; fi
    git commit -q -m "Collecte $(date -u +'%Y-%m-%d %H:%M')"
    if git push -q origin "HEAD:$branche"; then echo "Données publiées"; return 0; fi
    echo "Quelqu'un vient de publier, nouvel essai ($essai)"; sleep $((essai * 3))
  done
  echo "Publication impossible après 5 essais"; return 1
}
publier; exit $?

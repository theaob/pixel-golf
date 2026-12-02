#!/usr/bin/env bash
# Assemble the GitHub Pages site in _site/:
#   /            landing page (site/)
#   /play/       the game (dist/ from `npm run build`)
#   /privacy.html, /terms.html  legal pages, kept at the root so existing links still work
set -euo pipefail
cd "$(dirname "$0")/.."

[ -f dist/index.html ] || { echo "dist/ is missing: run npm run build first" >&2; exit 1; }

rm -rf _site
mkdir -p _site/play
cp -R site/. _site/
cp -R dist/. _site/play/
for f in privacy.html terms.html legal.css; do
  if [ -f "dist/$f" ]; then cp "dist/$f" _site/; fi
done
echo "Built _site/:"
find _site -maxdepth 2 -not -path '_site/play/assets/*' | sort

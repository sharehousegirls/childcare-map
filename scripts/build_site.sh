#!/usr/bin/env bash
# Builds the public site into dist/ for Cloudflare Pages.
# Only the files the browser needs are copied: backend code, scripts, tests and docs stay out.
set -euo pipefail
cd "$(dirname "$0")/.."
rm -rf dist
mkdir -p dist/data
cp index.html etc.html guide.html releases.html app.js styles.css sitemap.xml robots.txt dist/
cp ./*.mjs dist/
cp -r assets content dist/
# Search engine ownership files (Google/Naver) must stay at the site root.
for f in google*.html naver*.html; do [ -f "$f" ] && cp "$f" dist/; done
# One static page per 시·군·구 plus the full sitemap, for search engines.
V=$(grep -o 'styles.css?v=[^"]*' index.html | head -1 | cut -d= -f2)
node scripts/build_region_pages.mjs . dist "${V:-1}"
cp data/index.json data/facilities.json dist/data/
cp -r data/sido dist/data/
cat > dist/_headers <<'H'
/data/*
  Cache-Control: public, max-age=300
/content/*
  Cache-Control: public, max-age=300
H
echo "built dist: $(find dist -type f | wc -l) files, $(du -sh dist | cut -f1)"

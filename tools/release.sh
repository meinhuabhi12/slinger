#!/bin/bash
# Build dist/, the single-file slinger.html and the source zip, then publish to /mnt/project-files/main/
set -e
cd "$(dirname "$0")/.."
npx esbuild src/main.js --bundle --format=iife --minify --outfile=dist/game.js && cp index.html dist/index.html
python3 -I - <<'PY'
js = open('dist/game.js').read().replace('</script', '<\\/script').replace('<!--', '<\\!--')
html = open('dist/index.html').read()
tag = '<script src="game.js"></script>'
assert tag in html
open('dist/slinger.html', 'w').write(html.replace(tag, '<script>' + js + '</script>'))
PY
rm -f /tmp/slinger-source.zip && zip -qr /tmp/slinger-source.zip . -x 'node_modules/*' 'server/node_modules/*' 'server/public/*' 'dist/*' '*.orig' 'server/mmr.json' 'server/matches.csv'
mkdir -p /mnt/project-files/main
cp /tmp/slinger-source.zip /mnt/project-files/main/slinger-source.zip
cp dist/slinger.html /mnt/project-files/main/slinger.html
cp CHANGELOG.md /mnt/project-files/main/CHANGELOG.md
# co-op server package: server/ + public/slinger.html (run: npm install && npm start)
rm -rf /tmp/slinger-server && mkdir -p /tmp/slinger-server/public
cp server/index.js server/pvp.js server/mm.js server/telemetry.js server/pvp-tuning.json server/package.json server/package-lock.json server/README.md /tmp/slinger-server/
cp tools/release-kit/README-SERVER.md /tmp/slinger-server/START-HERE.md
cp -r server/maps /tmp/slinger-server/
cp dist/slinger.html /tmp/slinger-server/public/
(cd /tmp && rm -f slinger-server.zip && zip -qr slinger-server.zip slinger-server)
cp /tmp/slinger-server.zip /mnt/project-files/main/slinger-server.zip
echo published

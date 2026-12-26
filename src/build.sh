# Inlines the engine and the photo reader into the app: writes build/app-full.html (the same page as the in-Claude version).
cd "$(dirname "$0")/.." && mkdir -p build && python3 -c "
s=open('src/app.html').read(); e=open('src/engine.js').read().replace(\"if (typeof module !== 'undefined') module.exports = ENGINE;\",'')
n=open('src/scan-local.js').read().replace('/*__NET__*/null',open('src/digit-net.json').read())
assert '/*__ENGINE__*/' in s and '/*__SCAN__*/' in s and '__NET__' not in n
open('build/app-full.html','w').write(s.replace('/*__ENGINE__*/',e).replace('/*__SCAN__*/',n))"

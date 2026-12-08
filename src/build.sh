# Inlines the engine into the app: writes build/app-full.html (the same page as the in-Claude version).
cd "$(dirname "$0")/.." && mkdir -p build && python3 -c "
s=open('src/app.html').read(); e=open('src/engine.js').read().replace(\"if (typeof module !== 'undefined') module.exports = ENGINE;\",'')
open('build/app-full.html','w').write(s.replace('/*__ENGINE__*/',e))"

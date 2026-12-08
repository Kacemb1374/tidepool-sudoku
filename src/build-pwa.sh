# Builds the offline (installable) version: index.html and sw.js at the repo root.
cd "$(dirname "$0")/.." && bash src/build.sh && python3 - <<'PY'
import time
s = open('build/app-full.html').read()
v = time.strftime('tp-%Y%m%d-%H%M%S')
head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png">'
        '<meta name="apple-mobile-web-app-status-bar-style" content="default">'
        '<style>html,body{margin:0;height:100%}body{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);box-sizing:border-box}</style>')
s = s.replace('<button class="pill" data-go="settings">Settings</button>\n    </div>', '<button class="pill" data-go="settings">Settings</button>\n    </div>\n    <div style="text-align:center;font-size:11px;opacity:.55;padding-bottom:6px">version ' + v[3:] + '</div>', 1)
# Scanning reads the photo on the phone (scan-local.js) instead of asking Claude.
scan = open('src/scan-local.js').read()
tail = ('<script>' + scan + '</script>'
        '<script>if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));</script>'
        '</body></html>')
i = s.index('</style>') + len('</style>')
out = head + s[:i] + '</head><body>' + s[i:] + tail
open('index.html', 'w').write(out)
open('sw.js', 'w').write(open('src/sw.template.js').read().replace('__VERSION__', v))
print('built', v, len(out))
PY

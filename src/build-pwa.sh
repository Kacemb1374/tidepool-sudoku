# Builds the offline (installable) version into pwa/site from index.html.
cd /home/user/tidepool && bash build.sh && mkdir -p pwa/site && python3 - <<'PY'
import time, re
s = open('index.html').read()
v = time.strftime('tp-%Y%m%d-%H%M%S')
head = ('<!doctype html><html lang="en"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">'
        '<link rel="manifest" href="manifest.webmanifest"><link rel="apple-touch-icon" href="icon-180.png">'
        '<meta name="apple-mobile-web-app-status-bar-style" content="default">'
        '<style>html,body{margin:0;height:100%}body{padding-top:env(safe-area-inset-top,0px);padding-bottom:env(safe-area-inset-bottom,0px);box-sizing:border-box}</style>')
# scanning needs Claude to read the photo, so the offline build hides it
s = s.replace("""  h += '<button class="mbtn" id="mScan">Scan a puzzle <small>camera or photo</small></button>';\n""", "")
s = s.replace("  $('#mScan').onclick = startScan;\n", "")
s = s.replace('<button id="eScan">Scan photo</button>', '')
s = s.replace("$('#eScan').onclick = startScan;", "")
s = s.replace(' Or tap Scan photo to read it from a picture.', '')
s = s.replace('<button class="pill" data-go="settings">Settings</button>\n    </div>', '<button class="pill" data-go="settings">Settings</button>\n    </div>\n    <div style="text-align:center;font-size:11px;opacity:.55;padding-bottom:6px">version ' + v[3:] + '</div>', 1)
tail = ('<script>if("serviceWorker" in navigator)window.addEventListener("load",()=>navigator.serviceWorker.register("sw.js").catch(()=>{}));</script>'
        '</body></html>')
# split: title/meta/link/style go in head; everything else in body
i = s.index('</style>') + len('</style>')
out = head + s[:i] + '</head><body>' + s[i:] + tail
open('pwa/site/index.html', 'w').write(out)
open('pwa/site/sw.js', 'w').write(open('pwa/sw.template.js').read().replace('__VERSION__', v))
print('built', v, len(out))
PY
cp pwa/manifest.webmanifest pwa/icon-180.png pwa/icon-192.png pwa/icon-512.png pwa/site/

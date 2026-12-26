import glob,os,json
from fontTools.ttLib import TTFont
os.makedirs('/tmp/w/ttf',exist_ok=True)
HOLD={'figtree','merriweather','barlow','pt-serif','lora','heebo','domine','overpass'}
out={'train':[],'test':[]}
for d in sorted(glob.glob('/tmp/w/fonts/node_modules/@fontsource/*')):
    n=os.path.basename(d); got=0
    for w in (300,400,500,600,700,800):
        f=f'{d}/files/{n}-latin-{w}-normal.woff2'
        if not os.path.exists(f): continue
        o=f'/tmp/w/ttf/{n}-{w}.ttf'
        try:
            t=TTFont(f); cm=t.getBestCmap()
            if not all(ord(c) in cm for c in '123456789'): continue
            t.flavor=None; t.save(o); got+=1
            out['test' if n in HOLD else 'train'].append(o)
        except Exception as e: print(n,w,e)
import subprocess
for l in subprocess.check_output(['fc-list',':','file','family','style']).decode().splitlines():
    f=l.split(':')[0]
    if not f.lower().endswith(('.ttf','.otf')) or any(k in l for k in('Emoji','Symbol','Unifont','IPA','Italic','Oblique')): continue
    if any(k in l for k in ('Liberation','DejaVu','FreeSans','FreeSerif','Carlito','Caladea')): out['train'].append(f)
json.dump(out,open('/tmp/w/fonts.json','w')); print(len(out['train']),len(out['test']))

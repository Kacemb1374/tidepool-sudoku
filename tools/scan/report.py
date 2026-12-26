import json,glob,sys,collections
for w in sys.argv[1:]:
    R=[x for f in glob.glob(f'/tmp/w/res_{w}_*.json') for x in json.load(open(f))]
    S=collections.OrderedDict((s,[]) for s in sorted({r['set'] for r in R})); [S[r['set']].append(r) for r in R]; S['ALL']=R
    print(f'== {w}: set | n | corners ok | AUTO perfect, wrong squares, wrong&unflagged | DOTS PLACED perfect, wrong, unflagged | ms')
    for s,L in S.items():
        def st(k):
            p=e=u=0
            for r in L:
                bad=[i for i in range(81) if int(r['pz'][i])!=r[k]['digits'][i]]; p+=not bad; e+=len(bad); u+=len(set(bad)-set(r[k]['unsure']))
            return f'{p:3}/{len(L):<3} {e:4} {u:4}'
        print(f"{s:24} {sum((r['a'].get('err') or 0)<.25 for r in L):3} | {st('a')} | {st('m')} | {sum(r['ms'] for r in L)/len(L):.0f}")

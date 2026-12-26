import json,cv2,numpy as np
M=json.load(open('/tmp/w/meta.json'));out=[]
def shoot(im,r,rng,lvl):
    """photograph a page: page curl, tilt, uneven light, shadow, blur, noise, jpeg. lvl 1 = careful, 2 = sloppy"""
    H,W=im.shape[:2]; im=im.astype('f4')
    amp=rng.uniform(0,5)*(lvl-0.6); ph=rng.uniform(0,3)
    yy,xx=np.mgrid[0:H,0:W].astype('f4'); im=cv2.remap(im,xx,yy+amp*np.sin(xx/W*3.1+ph),cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
    c=np.float32([[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]]); c[:,1]-=amp*np.sin(c[:,0]/W*3.1+ph)
    j=.035*lvl; S=1.9; ow,oh=int(W*S),int(H*S)
    src=np.float32([[0,0],[W,0],[W,H],[0,H]]); m=70
    dst=np.float32([[m,m],[ow-m,m],[ow-m,oh-m],[m,oh-m]])+rng.uniform(-1,1,(4,2)).astype('f4')*np.float32([ow,oh])*j
    a=np.deg2rad(rng.uniform(-3,3)*lvl); R=np.float32([[np.cos(a),-np.sin(a)],[np.sin(a),np.cos(a)]]); ce=np.float32([ow/2,oh/2]); dst=(dst-ce)@R.T+ce
    T=cv2.getPerspectiveTransform(src,dst.astype('f4')); o=cv2.warpPerspective(im,T,(ow,oh),borderValue=(60,75,95))
    q=cv2.perspectiveTransform(c[None],T)[0]
    y,x=np.mgrid[0:oh,0:ow].astype('f4'); g=1+rng.uniform(-.25,.25)*lvl*(x/ow-.5)+rng.uniform(-.25,.25)*lvl*(y/oh-.5)
    t=rng.uniform(0,6.28); e=(x/ow-.5)*np.cos(t)+(y/oh-.5)*np.sin(t)-rng.uniform(-.2,.3); g*=1-rng.uniform(.1,.25)*lvl/(1+np.exp(-e*rng.uniform(15,60)))
    o=o*(g*rng.uniform(.62,1))[...,None]; o=cv2.GaussianBlur(o,(0,0),rng.uniform(.6,1.6)*lvl)
    o+=rng.normal(0,rng.uniform(2,6)*lvl,o.shape); return np.clip(o,0,255).astype('u1'),q.tolist()
for k,m in enumerate(M):
    im=cv2.imread(f"/tmp/w/pages/{m['n']}.png"); r=m['r']
    if m['photo'] or m['k']=='nyt':
        for l in (1,2):
            if m['k']=='nyt' and l==2: continue
            o,q=shoot(im,r,np.random.default_rng(k*10+l),l); n=f"{m['n']}_p{l}"
            cv2.imwrite(f'/tmp/w/photos/{n}.jpg',o,[1,82]); out.append(dict(n=n,set=m['k']+(' photo, careful' if l==1 else ' photo, sloppy'),pz=m['pz'],q=q,f=f'photos/{n}.jpg'))
    if not m['photo']: out.append(dict(n=m['n'],set=m['k']+' screenshot',pz=m['pz'],q=[[r[0],r[1]],[r[2],r[1]],[r[2],r[3]],[r[0],r[3]]],f=f"pages/{m['n']}.png"))
json.dump(out,open('/tmp/w/tests.json','w')); print(len(out))
ims=[cv2.resize(cv2.imread('/tmp/w/'+next(t['f'] for t in out if t['set']==s)),(390,550)) for s in dict.fromkeys(t['set'] for t in out)]
cv2.imwrite('/tmp/w/ex.png',np.hstack(ims))

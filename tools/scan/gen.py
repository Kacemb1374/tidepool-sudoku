import sys,json,numpy as np
from PIL import Image,ImageDraw,ImageFont,ImageFilter
from multiprocessing import Pool
C=84
F=json.load(open('/tmp/w/fonts.json'))
cache={}
def font(p,s):
    k=(p,s)
    if k not in cache: cache[k]=ImageFont.truetype(p,s)
    return cache[k]
def cell(r,fonts):
    d=int(r.integers(0,10)) if r.random()>.12 else 0
    P=C+40; big=Image.new('L',(P,P),0); dr=ImageDraw.Draw(big); o=20
    fp=fonts[r.integers(len(fonts))]
    if d:
        h=r.uniform(.40,.80)*C
        # size the font so that digit '8' is h tall
        f0=font(fp,100); b=f0.getbbox('8'); s=max(10,int(100*h/(b[3]-b[1])))
        f=font(fp,s); b=f.getbbox(str(d))
        dx,dy=r.normal(0,.045,2)*C
        x=P/2-(b[0]+b[2])/2+dx; y=P/2-(b[1]+b[3])/2+dy
        sw=int(r.choice([0,0,0,0,1,2]))
        dr.text((x,y),str(d),font=f,fill=255,stroke_width=sw)
    # pencil marks / small corner notes: on empty cells often, beside a digit rarely
    if r.random()<(.45 if d==0 else .06):
        s=int(r.uniform(.16,.34)*C); f=font(fp,s); ink=int(r.uniform(90,255)); style=r.random()
        if style<.7 or d:
            for k in range(1,10):
                if r.random()<(.45 if not d else .12):
                    cx=o+C*(((k-1)%3)+.5)/3; cy=o+C*(((k-1)//3)+.5)/3
                    if d and abs(cx-P/2)<C*.2: continue
                    dr.text((cx,cy),str(k),font=f,fill=ink,anchor='mm')
        else:
            n=''.join(str(q) for q in sorted(r.choice(np.arange(1,10),r.integers(1,4),replace=False)))
            dr.text((P/2+r.normal(0,8),o+C*r.choice([.2,.5,.8])),n,font=f,fill=ink,anchor='mm')
    # grid lines at the edges, imperfectly aligned
    for side in range(4):
        w=int(r.choice([0,1,2,2,3,4,6,8])); 
        if not w: continue
        ink=int(r.uniform(60,255)); p=o+r.normal(0,3.2)+(0 if side<2 else C); p0=p-w/2
        box=(p0,0,p0+w,P) if side%2==0 else (0,p0,P,p0+w)
        dr.rectangle(box,fill=ink)
    # smudges, stray strokes, dots
    if r.random()<(.18 if d==0 else .05):
        for _ in range(r.integers(1,4)):
            x,y=r.uniform(o,o+C,2); a=r.uniform(2,16); b2=r.uniform(2,16); dr.ellipse((x-a,y-b2,x+a,y+b2),fill=int(r.uniform(30,170)))
    if r.random()<(.08 if d==0 else .03):
        x,y=r.uniform(0,P,2);x2,y2=r.uniform(0,P,2); dr.line((x,y,x2,y2),fill=int(r.uniform(60,220)),width=int(r.integers(1,4)))
    # small rotation, shear, stretch
    an=r.normal(0,.045); sh=r.normal(0,.05); sx,sy=1+r.normal(0,.05),1+r.normal(0,.05)
    ca,sa=np.cos(an),np.sin(an); M=np.array([[ca*sx,(-sa+sh)],[sa,ca*sy]]); c0=P/2; t=np.array([c0,c0])-M@np.array([C/2,C/2])
    im=big.transform((C,C),Image.AFFINE,(M[0,0],M[0,1],t[0],M[1,0],M[1,1],t[1]),Image.BILINEAR)
    if r.random()<.75: im=im.filter(ImageFilter.GaussianBlur(r.uniform(.3,4.2)))
    if r.random()<.5:
        n=int(r.uniform(16,60)); im=im.resize((n,n),Image.BOX).resize((C,C),Image.BILINEAR)
    a=np.asarray(im.resize((28,28),Image.BOX),np.float32)/255
    # photometry: paper, ink, light gradient, noise
    paper=r.uniform(90,255); ct=r.uniform(.25,1)*paper
    yy,xx=np.mgrid[0:28,0:28]/27-.5
    lum=1+(r.normal(0,.09)*xx+r.normal(0,.09)*yy)
    g=(paper-ct*a)*lum+r.normal(0,r.choice([.3,1.5,4,8])*ct/100*3,(28,28))
    if r.random()<.05: g=g-ct*r.uniform(.1,.5)*(xx*np.cos(an*70)+yy*np.sin(an*70)>r.uniform(-.4,.4))  # hard shadow edge
    g=np.clip(g,0,255)
    return norm(g,ct*r.uniform(.75,1.15)),d
def norm(g,G):
    """same as JS: ink = (paper - g)/contrast; paper = 70th percentile; contrast from the cell's middle, floored by the grid's"""
    s=np.sort(g.ravel()); paper=s[548]
    m=np.sort(g[5:23,5:23].ravel()); con=max(paper-m[9],.45*G,8)
    return np.clip((paper-g)/con,-.3,1.2)
def job(a):
    seed,n,key=a; r=np.random.default_rng(seed); X=np.empty((n,28,28),np.float16);Y=np.empty(n,np.uint8)
    for i in range(n): X[i],Y[i]=cell(r,F[key])
    return X,Y
if __name__=='__main__':
    with Pool(4) as p:
        for key,n in(('train',int(sys.argv[1])),('test',10000)):
            R=p.map(job,[(s+(0 if key=='train' else 9**6),2500,key) for s in range(n//2500)])
            np.savez('/tmp/w/'+key+'.npz',X=np.concatenate([q[0] for q in R]),Y=np.concatenate([q[1] for q in R]))

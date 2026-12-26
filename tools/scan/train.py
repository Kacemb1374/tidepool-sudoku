import jax,jax.numpy as jnp,numpy as np,optax,time,sys
from jax import lax
a=np.load('/tmp/w/train.npz');b=np.load('/tmp/w/test.npz')
X,Y=a['X'].astype('f4')[...,None],a['Y'].astype('i4');Xt,Yt=b['X'].astype('f4')[...,None],b['Y'].astype('i4')
r=np.random.default_rng(1); ch=(16,32,48)
def he(s,f): return jnp.array(r.normal(0,np.sqrt(2/f),s),jnp.float32)
P={'c1':he((3,3,1,ch[0]),9),'b1':jnp.zeros(ch[0]),'c2':he((3,3,ch[0],ch[1]),9*ch[0]),'b2':jnp.zeros(ch[1]),'c3':he((3,3,ch[1],ch[2]),9*ch[1]),'b3':jnp.zeros(ch[2]),
 'd1':he((9*ch[2],64),9*ch[2]),'e1':jnp.zeros(64),'d2':he((64,10),64),'e2':jnp.zeros(10)}
def fwd(p,x,k=None):
    for i in '123':
        x=jax.nn.relu(lax.conv_general_dilated(x,p['c'+i],(1,1),'SAME',dimension_numbers=('NHWC','HWIO','NHWC'))+p['b'+i])
        x=lax.reduce_window(x,-jnp.inf,lax.max,(1,2,2,1),(1,2,2,1),'VALID')
    x=x.reshape(x.shape[0],-1)
    if k is not None: x=x*jax.random.bernoulli(k,.8,x.shape)/.8
    return jax.nn.relu(x@p['d1']+p['e1'])@p['d2']+p['e2']
EP=int(sys.argv[1]);B=250;N=len(X)//B*EP
opt=optax.adamw(optax.warmup_cosine_decay_schedule(3e-4,3e-3,500,N,1e-5),weight_decay=1e-4);s=opt.init(P)
def loss(p,x,y,k): return optax.softmax_cross_entropy(fwd(p,x,k),optax.smooth_labels(jax.nn.one_hot(y,10),.02)).mean()
@jax.jit
def step(p,s,x,y,k):
    l,g=jax.value_and_grad(loss)(p,x,y,k);u,s=opt.update(g,s,p);return optax.apply_updates(p,u),s,l
ev=jax.jit(lambda p,x:fwd(p,x).argmax(-1));k=jax.random.PRNGKey(0);t=time.time()
for e in range(EP):
    o=r.permutation(len(X))
    for i in range(0,len(X),B):
        k,q=jax.random.split(k);P,s,l=step(P,s,X[o[i:i+B]],Y[o[i:i+B]],q)
    pr=np.concatenate([ev(P,Xt[i:i+2500]) for i in range(0,len(Xt),2500)])
    print(e,round(time.time()-t),float(l),'digits',(pr==Yt)[Yt>0].mean(),'empty',(pr==Yt)[Yt==0].mean(),flush=True)
    np.savez('/tmp/w/net.npz',**{k2:np.asarray(v) for k2,v in P.items()})

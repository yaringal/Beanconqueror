import sys,json; sys.path.insert(0,'/tmp/fit')
from model2 import *
from scipy.optimize import minimize
G=['Vfill','Vair','wet_g','dryR','n']
def pre_drop_err(s,o):
    t=np.array(s['t']); P=np.array(s['P']); W=np.array(s['W'])
    d=next(i for i in range(len(t)) if W[i]>=0.3)
    Pm=np.interp(t[:d+3],o[:,0],o[:,1]); Pr=P[:d+3]
    # the ~1 bar the screen shows while the headspace fills is not puck pressure
    Pr=np.where(Pr<1.3,0,Pr)
    Pm=np.where(Pm<1.3,0,Pm)
    return np.sqrt(np.mean((Pm-Pr)**2))
def unpack(x): return dict(zip(G,x[:5])), x[5:]
def loss(x):
    g,Rs=unpack(x)
    if min(x)<=0.01: return 1e9
    L=0
    for s,R in zip(shots,Rs):
        o,dr=run(s,R=R,dt=0.05,**g); ep,ew,ed,_,_=errors(s,o,dr)
        L+=ep**2+(ew/4)**2+(ed/1.5)**2+2*pre_drop_err(s,o)**2
    return L
best=None
for x0 in ([20,10,0.8,0.3,1.5]+[1.5]*5,[20,20,0.6,0.5,2]+[1.5]*5,[18,30,0.9,0.2,1]+[1.5]*5):
    r=minimize(loss,x0,method='Nelder-Mead',options=dict(maxiter=6000,xatol=1e-3,fatol=1e-4,adaptive=True))
    print('start',x0[:5],'loss',round(r.fun,3),[round(v,2) for v in r.x[:5]])
    if best is None or r.fun<best.fun: best=r
g,Rs=unpack(best.x); print('BEST',round(best.fun,3),{k:round(float(v),2) for k,v in g.items()})
for s,R in zip(shots,Rs):
    o,dr=run(s,R=R,**g); ep,ew,ed,a,b=errors(s,o,dr)
    print(f"{s['name'][:34]:34} R {R:5.2f}  P rmse {ep:4.2f} pre-drop {pre_drop_err(s,o):4.2f}  W rmse {ew:4.1f}  2g model {b and round(b,1)} real {a}")
json.dump({'g':{k:float(v) for k,v in g.items()},'Rs':[float(r) for r in Rs]},open('/tmp/fit/fit3.json','w'))

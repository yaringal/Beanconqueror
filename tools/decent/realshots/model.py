import json, numpy as np
shots=json.load(open('/tmp/fit/de1.json'))
def run(s, Vfill, Vair, wet_g, dryR, R, n=3.0, ero=0.006, minf=0.4, dt=0.02, Q=None):
    t=np.array(s['t']); Qs=np.array(s['Q']) if Q is None else Q; T=t[-1]
    V=0.0; absorbed=0.0; drip=None; W=0.0; out=[]; wet=wet_g*s['dose']; k=0; tt=0.0
    while tt<=T:
        while k+1<len(t) and t[k+1]<=tt: k+=1
        x=max(0.0,V-Vfill); x=min(x,Vair*0.995)
        P=x/(Vair-x)            # Boyle: air pocket Vair at 1 atm
        sat=min(1,absorbed/wet) if wet>0 else 1
        Re=R*max(minf,1-ero*((tt-drip) if drip is not None else 0))
        r=Re if sat>=1 else dryR+(Re-dryR)*sat**n
        q=P/r
        V+=(Qs[k]-q)*dt
        if drip is None:
            absorbed+=q*dt
            if absorbed>=wet: drip=tt
        else: W+=q*dt
        out.append((tt,P,W)); tt+=dt
    return np.array(out), drip
def t2(t,W):
    return next((t[i] for i in range(len(t)) if W[i]>=2.0),None)
def errors(s,o,drip):
    t=np.array(s['t']); P=np.array(s['P']); W=np.array(s['W'])
    Pm=np.interp(t,o[:,0],o[:,1]); Wm=np.interp(t,o[:,0],o[:,2])
    a=t2(t,W); b=t2(o[:,0],o[:,2])
    return np.sqrt(np.mean((Pm-P)**2)), np.sqrt(np.mean((Wm-W)**2)), (b or 99)-(a or 99), a, b

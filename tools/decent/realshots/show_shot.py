import json,sys
for f in sys.argv[1:]:
    j=json.load(open(f)); d={s['name']:dict((round(t/1000,2),v) for t,v in s['data']) for s in j['series']}
    P=d['Pressure']; W=d.get('Weight',{}); Wf=d.get('Weight Flow',{}); F=d.get('Flow',{}); Fg=d.get('Flow Goal',{}); WD=d.get('Water Dispensed',{})
    ts=sorted(P)
    first=lambda c: next((t for t in ts if c(t)),None)
    print('==',f, j['summary'])
    print('   P>0.5@',first(lambda t:(P[t] or 0)>0.5),' P>4@',first(lambda t:(P[t] or 0)>4),' W>0.3@',first(lambda t:(W.get(t) or 0)>0.3),' end',ts[-1])
    nx=0;row=[]
    for t in ts:
        if t>=nx:
            row.append(f"{t:4.0f}s P{(P[t] or 0):4.1f} F{(F.get(t) or 0):4.1f}{'/'+format(Fg.get(t) or 0,'.1f') if Fg else ''} Wf{(Wf.get(t) or 0):4.1f} W{(W.get(t) or 0):5.1f}{' WD'+format(WD.get(t) or 0,'.0f') if WD else ''}"); nx+=2
    print('\n'.join('   '+r for r in row))

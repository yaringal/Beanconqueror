import json, sys, time

D = '/tmp/v9/'
part = sys.argv[1]
V = sys.argv[2] if len(sys.argv) > 2 else str(int(time.time()))


def rect(css, text=None, name=''):
    t = json.dumps(text)
    return {'eval': "(()=>{let els=[...document.querySelectorAll(%s)].filter(e=>{const r=e.getBoundingClientRect();return r.width>0&&r.height>0});const t=%s;if(t)els=els.filter(e=>(e.innerText||'').includes(t));const e=els[els.length-1];if(!e)return 'RECT %s none';const r=e.getBoundingClientRect();return 'RECT %s '+JSON.stringify([r.left,r.top,r.width,r.height])})()" % (json.dumps(css), t, name, name)}


icon = lambda n: {'eval': "(()=>{const i=[...document.querySelectorAll('ion-icon[name=%s]')].filter(e=>e.offsetParent).pop();i&&i.closest('ion-button').click();return !!i})()" % n}
ls = lambda k, v: {'eval': "(()=>{%s;return 1})()" % ("localStorage.removeItem(%s)" % json.dumps(k) if v is None else "localStorage.setItem(%s,%s)" % (json.dumps(k), json.dumps(v)))}
pick = lambda name: {'eval': "(async()=>{const sc=[...document.querySelectorAll('ion-modal ag-virtual-scroll')].filter(e=>e.offsetParent)[0];for(let i=0;i<60;i++){const hit=[...document.querySelectorAll('ion-modal h2')].find(h=>h.offsetParent&&h.innerText.trim().startsWith(%s));if(hit){hit.scrollIntoView({block:'center'});await new Promise(r=>setTimeout(r,300));const r=hit.closest('ion-radio')||hit.closest('ion-card')?.querySelector('ion-radio');r&&r.click();return !!r}sc.scrollTop+=300;sc.dispatchEvent(new Event('scroll'));await new Promise(r=>setTimeout(r,250));}return false})()" % json.dumps(name)}
top = {'eval': "(()=>{const e=document.querySelector('.follow-profile-button');e.scrollIntoView({block:'start'});return 1})()"}
panelTop = lambda off: {'eval': "(()=>{const p=document.querySelector('decent-profile-live-panel');p.scrollIntoView({block:'start'});const c=[...document.querySelectorAll('ion-content')].pop();return c.getScrollElement().then(s=>{s.scrollTop-=%d;return 1})})()" % off}
waitAdvice = {'eval': "(async()=>{const t0=Date.now();while(Date.now()-t0<170000){const a=document.querySelector('decent-profile-live-panel .advice');if(a)return (Date.now()-t0)+'ms '+a.innerText;await new Promise(r=>setTimeout(r,250));}return 'timeout'})()"}

a = [{'go': 'http://localhost:8100/?v=' + V, 'viewport': {'w': 390, 'h': 844}}, {'wait': 1500},
     ls('decentSimGrind', None), ls('docsStartNote', None), ls('beanconqueror_dialin_tips_closed', '1')]
toChooser = [{'click': 'Brews'}, {'wait': 1500}, {'tap': 'app-header-button[icon=beanconqueror-add]', 'nth': 'last'}, {'wait': 2500},
             {'tap': '.follow-profile-button'}, {'wait': 2500}]
chooseDFlow = [pick('D-Flow / default'), {'wait': 800}, {'click': 'Choose', 'within': 'ion-modal'}, {'wait': 2500}]

if part == '3':
    a += toChooser + [{'eval': "(()=>{const m=[...document.querySelectorAll('ion-modal')].pop();const i=[...m.querySelectorAll('ion-icon')].filter(e=>/add/.test(e.getAttribute('name')||'')&&e.offsetParent)[0];const b=i.closest('ion-button,app-header-button,button')||i;const r=b.getBoundingClientRect();return 'RECT chooseradd '+JSON.stringify([r.left,r.top,r.width,r.height])})()"}, {'shot': D + '3'},
                      {'eval': "(()=>{const m=[...document.querySelectorAll('ion-modal')].pop();const i=[...m.querySelectorAll('ion-icon')].filter(e=>/add/.test(e.getAttribute('name')||'')&&e.offsetParent);const b=i[0]&&i[0].closest('ion-button,app-header-button,button');b&&b.click();return i.length})()"}, {'wait': 2500},
                      {'click': 'Create D-Flow profile'}, {'wait': 3000}, {'shot': D + '5'}]
if part == '6':
    a += toChooser + [{'tap': 'ion-modal ion-radio', 'nth': 0}, {'wait': 1000},
                      {'eval': "(()=>{const r=[...document.querySelectorAll('ion-modal ion-radio')].filter(e=>e.offsetParent)[0];const c=r.closest('ion-card,ion-item,div');const b=(r.closest('ion-radio')||r).parentElement.getBoundingClientRect();const card=r.closest('brew-graph-reference-card')||r.parentElement;const q=card.getBoundingClientRect();return 'RECT radio '+JSON.stringify([q.left,q.top,q.width,q.height])})()"},
                      rect('ion-modal ion-button', 'Choose', 'choose'), {'shot': D + '6'},
                      {'click': 'Choose', 'within': 'ion-modal'}, {'wait': 2500}, top, {'wait': 600}, {'shot': D + '7'},
                      icon('beanconqueror-play'), {'wait': 11500}, top, {'shot': D + '8'}, {'wait': 17000}, top, {'shot': D + '9'}]
if part == '11':
    a += [{'click': 'Methods'}, {'wait': 2000}, icon('beanconqueror-dots'), {'wait': 1200}, {'click': 'Edit'}, {'wait': 2500},
          {'eval': "(()=>{const e=[...document.querySelectorAll('decent-machine-settings h2')][0];e.scrollIntoView({block:'start'});return 1})()"}, {'wait': 800},
          {'eval': "(()=>{const c=[...document.querySelectorAll('ion-content')].pop();return c.getScrollElement().then(s=>{s.scrollTop-=12;return 1})})()"}, {'wait': 600}, {'shot': D + '11'},
          {'eval': "(()=>{const e=[...document.querySelectorAll('decent-machine-settings h2')].find(h=>/positions/i.test(h.innerText));e.scrollIntoView({block:'start'});const c=[...document.querySelectorAll('ion-content')].pop();return c.getScrollElement().then(s=>{s.scrollTop-=12;return 1})})()"}, {'wait': 600}, {'shot': D + '11b'}]
if part == '12':
    a[0]['viewport'] = {'w': 844, 'h': 390}
    a += toChooser + chooseDFlow + [icon('beanconqueror-play'), {'wait': 26000},
                                    {'eval': "(()=>{const e=document.querySelector('decent-profile-live-panel');const c=[...document.querySelectorAll('ion-content')].pop();e.scrollIntoView({block:'start'});return c.getScrollElement().then(s=>{s.scrollTop-=10;return 1})})()"}, {'wait': 500}, {'shot': D + '12'}]
if part == '13':
    a += [ls('docsStartNote', '1')] + toChooser + chooseDFlow + [panelTop(10), {'wait': 500}, rect('decent-profile-live-panel', None, 'panel'), rect('decent-profile-live-panel .start-note', None, 'note'), {'shot': D + '13'}]
if part == '14':
    a += [ls('beanconqueror_dialin_tips_closed', None)] + toChooser + chooseDFlow + [panelTop(20), {'wait': 500}, rect('decent-profile-live-panel .head', None, 'head'), rect('decent-profile-live-panel .tips', None, 'tips'), {'shot': D + '14'}]
if part == '15':
    a += [ls('decentSimGrind', 'fine')] + toChooser + [pick('Flow profile for milky'), {'wait': 800}, {'click': 'Choose', 'within': 'ion-modal'}, {'wait': 2500},
                                                   icon('beanconqueror-play'), waitAdvice, {'wait': 600}, panelTop(430), {'wait': 300}, rect('decent-profile-live-panel .advice', None, 'advice'), {'shot': D + '15'}, ls('decentSimGrind', None)]
print(json.dumps(a))

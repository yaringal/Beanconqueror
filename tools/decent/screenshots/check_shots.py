import json,sys
base=json.load(open('/tmp/docs6/sc_ex.json'))
V=sys.argv[1]
def icon(name):
    return {"eval":"(()=>{const i=[...document.querySelectorAll('ion-icon[name=%s]')].filter(e=>e.offsetParent).pop();i&&i.closest('ion-button').click();return !!i})()"%name}
toChart={"eval":"(()=>{const g=document.querySelector('brew-brewing-graph')||document.querySelector('decent-profile-live-panel');g.scrollIntoView({block:'start'});const c=[...document.querySelectorAll('ion-content')].pop();return c.getScrollElement().then(s=>{s.scrollTop-=120;return 1})})()"}
toPanel=base[17]
def scen(profile, after, w=390, h=844):
    s=json.loads(json.dumps(base))
    s[0]["go"]="http://localhost:8100/?v="+V; s[0]["viewport"]={"w":w,"h":h}
    s[11]["eval"]=s[11]["eval"].replace('"Extractamundo"','"%s"'%profile)
    return s[:15]+after   # up to and incl. "Choose"+wait
S={}
S['a_extract_1s']=scen("Extractamundo",[icon('beanconqueror-play'),{"wait":1200},toChart,{"wait":200},{"shot":"/tmp/v7/a_extract_1s"}])
S['b_lrv3_idle']=scen("Damian's LRv3",[toChart,{"wait":300},{"shot":"/tmp/v7/b_lrv3_idle"}])
S['c_gentle_tablet']=scen("Gentle",[icon('beanconqueror-play'),{"wait":24000},toChart,{"wait":200},{"shot":"/tmp/v7/c_gentle_tablet"}],w=1024,h=1366)
S['d_dflow_end']=scen("D-Flow",[icon('beanconqueror-play'),{"wait":70000},toChart,{"wait":300},{"shot":"/tmp/v7/d_dflow_end"},toPanel,{"wait":300},{"shot":"/tmp/v7/d_dflow_panel"}])
S['e_pause']=scen("D-Flow",[icon('beanconqueror-play'),{"wait":8000},icon('beanconqueror-pause'),{"wait":6000},icon('beanconqueror-play'),{"wait":5000},toChart,{"wait":200},{"shot":"/tmp/v7/e_pause"}])
S['f_switch']=scen("D-Flow",[icon('beanconqueror-play'),{"wait":6000},{"tap":".follow-profile-button"},{"wait":2500},json.loads(json.dumps(base[11]).replace('Extractamundo','Rao')),{"wait":800},{"click":"Choose","within":"ion-modal"},{"wait":2500},toChart,{"wait":200},{"shot":"/tmp/v7/f_switch"}])
for k,v in S.items(): json.dump(v,open('/tmp/v7/%s.json'%k,'w'))
print(list(S))

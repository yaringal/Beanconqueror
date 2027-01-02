import sys,re,json,email,html,os
for path in sys.argv[1:]:
    raw=open(path,'rb').read(); msg=email.message_from_bytes(raw)
    url=msg.get('Snapshot-Content-Location')
    h=next(p.get_payload(decode=True).decode('utf8','ignore') for p in msg.walk() if p.get_content_type()=='text/html')
    m=re.search(r'data-shot-charts-shot-data-value="([^"]*)"',h)
    data=json.loads(html.unescape(m.group(1))) if m else []
    text=re.sub(r'<[^>]+>',' ',h); text=html.unescape(re.sub(r'\s+',' ',text))
    summ=re.search(r'[\d.]+g → [\d.]+g \([^)]*\) in [\d.]+s',text)
    notes=[k+': '+v for k,v in re.findall(r'(Brew: Note|Coffee first drip time|Brew: Coffee first drip time|Preparation: Name|Espresso Machine[^·]{0,20}|Brew: Coffee blooming time|Attribution) · ([^·]{0,160})',text)]
    name=os.path.basename(path).split('___')[-1].replace('.mht','')
    out='/tmp/vzdata/'+re.sub(r'\W+','_',name)+'.json'
    json.dump({'url':url,'summary':summ.group(0) if summ else None,'notes':notes,'series':data},open(out,'w'))
    print('==',name,url,'|',summ.group(0) if summ else None,'| series:',[s['name'] for s in data])
    for n in notes[:6]: print('   ',n[:170])

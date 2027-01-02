f=src/components/brews/brew-brewing-graph/brew-brewing-graph.component.ts
cp $f /tmp/graph_backup.ts
python3 - <<'PY'
import re
p='src/components/brews/brew-brewing-graph/brew-brewing-graph.component.ts'
s=open(p).read()
for fn in ['smartScaleConnected','temperatureDeviceConnected','pressureDeviceConnected']:
    s,n=re.subn(r'(public '+fn+r'\(\)[^{]*\{)', r'\1 return false;', s, count=1); assert n
s,n=re.subn(r"if \(!this\.platform\.is\('capacitor'\)\) \{\n      let weight = 0;", "if (false as boolean) {\n      let weight = 0;", s, count=1); assert n
s,n=re.subn(r"    if \(!this\.pressureDeviceConnected\(\)\) \{\n      // without a pressure sensor the timer can only be started by hand\n      return '';\n    \}\n    if \(this\.settings\?\.pressure_threshold_active\) \{", "    if (!this.pressureDeviceConnected() && localStorage.getItem('docsStartNote') !== '1') {\n      return '';\n    }\n    if (this.settings?.pressure_threshold_active || localStorage.getItem('docsStartNote') === '1') {", s, count=1); assert n
s=s.replace("          bar: Number(this.settings.pressure_threshold_bar || 0).toFixed(1),","          bar: Number(this.settings.pressure_threshold_bar || 0.5).toFixed(1),")
open(p,'w').write(s)
PY
set +e
timeout 590 node_modules/.bin/ng build --configuration=ci >/tmp/b.log 2>&1; echo "build $?"
cp /tmp/graph_backup.ts $f
echo "restored $(git diff --stat $f | wc -l)"

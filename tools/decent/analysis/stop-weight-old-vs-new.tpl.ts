// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import * as path from 'path';
import { DecentProfileParser } from 'BASE/decentProfileParser';
import { DecentProfileTracker } from 'BASE/decentProfileTracker';
import { decentMachineFromPreset } from 'BASE/decentMachine';
const machine = decentMachineFromPreset('lelit_bianca');
const roots = ['/home/claude/ref/de1app/de1plus/profiles'];
const files: string[] = [];
const walk = (d: string) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(tcl|json)$/.test(f)) files.push(p); } };
roots.forEach(walk);
const out: any = {};
for (const f of files.sort()) {
  try {
    const p: any = DecentProfileParser.parseText(fs.readFileSync(f, 'utf8'));
    const pred: any = DecentProfileTracker.buildPrediction(p, { machine } as any);
    const c = pred.curve; const last = c[c.length - 1];
    const ev = pred.events[pred.events.length - 1];
    out[path.basename(f)] = { tw: p.target_weight, finish: pred.finishAt, reason: ev?.reason, toStep: ev?.toStep, w: last?.weight, last: (p.steps||[]).filter((s:any)=>s.seconds>0).slice(-1).map((s:any)=>`${s.name} ${s.pump} P${s.pressure} F${s.flow} ${s.seconds}s`)[0] };
  } catch (e) { out[path.basename(f)] = { err: String(e) }; }
}
fs.writeFileSync(process.argv[2], JSON.stringify(out));

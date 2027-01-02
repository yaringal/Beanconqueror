// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import * as path from 'path';
import { DecentProfileParser } from 'BASE/decentProfileParser';
import { DecentProfileTracker } from 'BASE/decentProfileTracker';
import { decentMachineFromPreset } from 'BASE/decentMachine';
import { decentPhases } from 'BASE/decentPhases';
import { DFlow } from 'BASE/dFlow';
import { BUILT_IN_DECENT_PROFILES } from 'BASE/builtInDecentProfiles';
const machine = decentMachineFromPreset(process.argv[3] || 'lelit_bianca');
const roots = ['/home/claude/ref/de1app/de1plus/profiles', '/home/claude/ref/de1app_profiles/profiles', '/home/claude/ref/A_Flow/profiles'];
const files: string[] = [];
const walk = (d: string) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(tcl|json)$/.test(f)) files.push(p); } };
roots.forEach(walk);
const profs: [string, any][] = files.sort().map((f) => [path.relative('/home/claude/ref', f), DecentProfileParser.parseText(fs.readFileSync(f, 'utf8'))]);
profs.unshift(['D-Flow default', DFlow.defaultProfile()]);
for (const e of BUILT_IN_DECENT_PROFILES) { const p: any = DecentProfileParser.parseText(e.tcl); p.builtin_id = e.id; profs.push(['builtin ' + e.id, p]); }
const out: string[] = [];
for (const [n, p] of profs) {
  try {
    const pred = DecentProfileTracker.buildPrediction(p, { machine } as any);
    out.push(n + ': ' + decentPhases(p, pred, machine).map((ph) => ph.kind + '[' + ph.steps.join(',') + ']').join(' '));
  } catch (e) { out.push(n + ': ERR ' + e); }
}
fs.writeFileSync(process.argv[2], out.join('\n') + '\n');

// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import { DecentProfileParser } from '../../../home/claude/beanconqueror/src/classes/decent/decentProfileParser';
import { DecentProfileTracker } from '../../../home/claude/beanconqueror/src/classes/decent/decentProfileTracker';
import { BUILT_IN_DECENT_PROFILES } from '../../../home/claude/beanconqueror/src/classes/decent/builtInDecentProfiles';
import { decentMachineFromPreset } from '../../../home/claude/beanconqueror/src/classes/decent/decentMachine';
const shots = JSON.parse(fs.readFileSync('/tmp/fit/de1.json', 'utf8'));
const fit = JSON.parse(fs.readFileSync('/tmp/fit/fit2.json', 'utf8'));
const profs: any = {
  0: DecentProfileParser.parseText(fs.readFileSync('/tmp/vz/test/files/dsx_weight.tcl', 'utf8')),
  1: DecentProfileParser.parseText(fs.readFileSync('/tmp/vz/test/files/20211019T100744.tcl', 'utf8')),
  2: DecentProfileParser.parseText(fs.readFileSync('/tmp/vz/test/files/20210921T085910.tcl', 'utf8')),
  4: DecentProfileParser.parseText(BUILT_IN_DECENT_PROFILES.find((x) => x.id === 'decent-milky-flow')!.tcl),
};
for (const i of [0, 1, 2, 4]) {
  const s = shots[i]; const p = profs[i];
  const pred: any = DecentProfileTracker.buildPrediction(p, { machine: decentMachineFromPreset('decent_de1'), puck: { dose: s.dose, resistance: fit.Rs[i] } } as any);
  const c = pred.curve;
  const at = (arr: any[], f: (x: any) => boolean) => arr.find(f)?.t;
  const real = s.t.map((t: number, j: number) => ({ t, pressure: s.P[j], weight: s.W[j] }));
  const row = (lbl: string, a: any[]) => {
    const peak = Math.max(...a.map((x) => x.pressure));
    const w30 = a.filter((x) => x.t <= 30).slice(-1)[0]?.weight;
    console.log('  ', lbl.padEnd(6), 'P>0.5', at(a, (x) => x.pressure > 0.5)?.toFixed(1), ' P>3', at(a, (x) => x.pressure > 3)?.toFixed(1), ' 2g', at(a, (x) => x.weight >= 2)?.toFixed(1), ' peak', peak.toFixed(1), ' W@end', a[a.length - 1].weight.toFixed(1), ' end', a[a.length - 1].t.toFixed(1));
  };
  console.log('==', s.name, 'R', fit.Rs[i].toFixed(2), 'tw', p.target_weight);
  row('real', real); row('model', c);
  const pts = [4, 8, 12, 16, 20, 24];
  console.log('   P real ', pts.map((t) => (real.find((x: any) => x.t >= t)?.pressure ?? 0).toFixed(1)).join(' '), '| model', pts.map((t) => (c.find((x: any) => x.t >= t)?.pressure ?? 0).toFixed(1)).join(' '));
  console.log('   W real ', pts.map((t) => (real.find((x: any) => x.t >= t)?.weight ?? 0).toFixed(1)).join(' '), '| model', pts.map((t) => (c.find((x: any) => x.t >= t)?.weight ?? 0).toFixed(1)).join(' '));
}

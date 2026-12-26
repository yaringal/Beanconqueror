// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import { DecentProfileParser } from '/home/claude/beanconqueror/src/classes/decent/decentProfileParser';
import { DecentProfileTracker } from '/home/claude/beanconqueror/src/classes/decent/decentProfileTracker';
import { BUILT_IN_DECENT_PROFILES } from '/home/claude/beanconqueror/src/classes/decent/builtInDecentProfiles';
import { decentMachineFromPreset } from '/home/claude/beanconqueror/src/classes/decent/decentMachine';
const shots = JSON.parse(fs.readFileSync('/tmp/fit/de1.json', 'utf8'));
const cases: [number, string, number][] = [
  [0, fs.readFileSync('/home/claude/ref/de1app/de1plus/profiles/TurboBloom.tcl', 'utf8'), 1.5],
  [1, fs.readFileSync('/home/claude/ref/de1app/de1plus/profiles/easy_blooming_active_pressure_decline.tcl', 'utf8'), 2.0],
  [4, BUILT_IN_DECENT_PROFILES.find((x) => x.id === 'decent-milky-flow')!.tcl, 1.4],
];
for (const [i, tcl, R] of cases) {
  const s = shots[i]; const p: any = DecentProfileParser.parseText(tcl); p.target_weight = 100;
  const pred: any = DecentProfileTracker.buildPrediction(p, { machine: decentMachineFromPreset('decent_de1'), puck: { dose: s.dose, resistance: R } } as any);
  const wEnd = s.W[s.W.length - 1] - 2;
  const tr = (w: number) => s.t.find((_: number, j: number) => s.W[j] >= w);
  const tm = (w: number) => pred.curve.find((c: any) => c.weight >= w)?.t;
  console.log(s.name.padEnd(40), 'dose', s.dose, 'R', R, `| 2g real ${tr(2).toFixed(1)} model ${tm(2)} | ${wEnd.toFixed(1)}g real ${tr(wEnd).toFixed(1)} model ${tm(wEnd)}`);
}

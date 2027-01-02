// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import { DecentShotModel } from '../../../home/claude/beanconqueror/src/classes/decent/decentShotModel';
import { decentMachineFromPreset } from '../../../home/claude/beanconqueror/src/classes/decent/decentMachine';
const shots = JSON.parse(fs.readFileSync('/tmp/fit/de1.json', 'utf8'));
const fit = JSON.parse(fs.readFileSync('/tmp/fit/fit2.json', 'utf8'));
const step: any = { pump: 'flow', seconds: 999, flow: 0, pressure: 0, transition: 'fast' };
shots.forEach((s: any, i: number) => {
  const m = new DecentShotModel(decentMachineFromPreset('decent_de1'), { dose: s.dose, resistance: fit.Rs[i] });
  m.onStepChange(0, 'flow');
  let k = 0, se = 0, n = 0, t2m: number | undefined;
  for (let j = 1; j < s.t.length; j++) {
    const dt = s.t[j] - s.t[j - 1];
    m.advance(dt, step, { flow: s.Q[j - 1], pressure: null, pressureLimit: null, flowLimit: null });
    se += (m.state.pressure - s.P[j]) ** 2; n++;
    if (t2m === undefined && m.state.weight >= 2) t2m = s.t[j];
  }
  const t2r = s.t.find((_: number, j: number) => s.W[j] >= 2);
  console.log(s.name.slice(0, 34).padEnd(34), 'P rmse', Math.sqrt(se / n).toFixed(2), '2g model', t2m?.toFixed(1), 'real', t2r?.toFixed(1), 'W end', m.state.weight.toFixed(1), 'real', s.W[s.W.length - 1].toFixed(1));
});

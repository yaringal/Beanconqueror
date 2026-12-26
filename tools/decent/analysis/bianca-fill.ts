// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import { DecentShotModel } from '../../../home/claude/beanconqueror/src/classes/decent/decentShotModel';
import { decentMachineFromPreset } from '../../../home/claude/beanconqueror/src/classes/decent/decentMachine';
// paddle fully open from the start: a pressure step to the pump's maximum
for (const [name, dose, R] of [['Pablo 10.5g fine', 10.5, 13], ['YEET 18g', 18, 1.8], ['Hugol-like 18.6g', 18.6, 1.5]] as [string, number, number][]) {
  for (const fill of [10, 15, 20, 25]) {
    const m = new DecentShotModel({ ...decentMachineFromPreset('lelit_bianca'), fillVolume: fill }, { dose, resistance: R });
    m.onStepChange(0, 'pressure');
    const step: any = { pump: 'pressure', seconds: 999 };
    let p05, p4, d2;
    for (let t = 0; t < 15; t = Math.round((t + 0.05) * 100) / 100) {
      m.advance(0.05, step, { pressure: 10, flow: null, pressureLimit: null, flowLimit: null });
      if (p05 === undefined && m.state.pressure > 0.5) p05 = m.state.t;
      if (p4 === undefined && m.state.pressure > 4) p4 = m.state.t;
      if (d2 === undefined && m.state.weight > 0.3) d2 = m.state.t;
    }
    console.log(name.padEnd(18), 'fill', fill, 'P>0.5', p05?.toFixed(1), 'P>4', p4?.toFixed(1), 'drops', d2?.toFixed(1));
  }
}

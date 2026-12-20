// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import { DecentProfileParser } from 'BASE/decentProfileParser';
import { DecentProfileTracker } from 'BASE/decentProfileTracker';
import { BUILT_IN_DECENT_PROFILES } from 'BASE/builtInDecentProfiles';
import { decentMachineFromPreset } from 'BASE/decentMachine';
const out: any = {};
const run = (key: string, tcl: string, machine: string, R: number, tw?: number) => {
  const p: any = DecentProfileParser.parseText(tcl); if (tw) p.target_weight = tw;
  const pred: any = DecentProfileTracker.buildPrediction(p, { machine: decentMachineFromPreset(machine), puck: { dose: 18, resistance: R } } as any);
  out[key] = pred.curve;
};
run('turbobloom', fs.readFileSync('/home/claude/ref/de1app/de1plus/profiles/TurboBloom.tcl', 'utf8'), 'decent_de1', 1.5, 36);
run('milky', BUILT_IN_DECENT_PROFILES.find((x) => x.id === 'decent-milky-flow')!.tcl, 'decent_de1', 1.4);
// a Bianca opened fully: a one-step pressure profile at the pump's maximum
run('bianca', 'advanced_shot {{exit_if 0 flow 8 volume 0 transition fast name open pressure 10 pump pressure seconds 30 weight 0}}\nprofile_title open\nfinal_desired_shot_weight_advanced 42\n', 'lelit_bianca', 1.8);
fs.writeFileSync(process.argv[2], JSON.stringify(out));

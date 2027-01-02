// @ts-nocheck – a development script, run with esbuild from a scratch
// folder next to the app (see ../README.md); its paths are one machine's.
import * as fs from 'fs';
import * as path from 'path';
const B = '../../../home/claude/beanconqueror/src/classes/decent/';
import { DecentProfileParser } from '../../../home/claude/beanconqueror/src/classes/decent/decentProfileParser';
import { DecentProfileTracker } from '../../../home/claude/beanconqueror/src/classes/decent/decentProfileTracker';
import { decentMachineFromPreset } from '../../../home/claude/beanconqueror/src/classes/decent/decentMachine';
import { DFlow } from '../../../home/claude/beanconqueror/src/classes/decent/dFlow';
import { DFLOW_LA_PAVONI_TCL } from '../../../home/claude/beanconqueror/src/classes/decent/__tests__/decentProfileFixtures';

const machineName = process.argv[2] || 'lelit_bianca';
const machine = decentMachineFromPreset(machineName);
const TOL_P = 0.3, TOL_F = 0.3, BUILD_BAR = 1.0, SHORT = 3, TAIL = 2;

type S = any;
// an exit that can't fire (pressure-over above a pressure step's own target, flow-over above a flow step's) is ignored
const effExit = (s: S) => { const e = s.exit; if (!e) return undefined; if (e.condition === 'over' && e.type === s.pump && e.value > target(s) + 0.5) return undefined; return e; };
const target = (s: S): number => (s.pump === 'pressure' ? s.pressure : s.flow);
const isRest = (s: S) => s.transition !== 'smooth' && !(s.limiter?.value > 0) && ((s.pump === 'pressure' && s.pressure <= 0.2) || (s.pump === 'flow' && s.flow <= 0.2));
const sameAction = (a: S, b: S) => a.pump === b.pump && Math.abs(target(a) - target(b)) <= (a.pump === 'pressure' ? TOL_P : TOL_F) && !(isRest(a) !== isRest(b));
// "push until": a pressure step that moves on once pressure passes a value at or below its target
const fillStyle = (s: S) => s.pump === 'flow' ? !isRest(s) : (s.exit?.type === 'pressure' && s.exit.condition === 'over' && s.exit.value <= s.pressure + 0.05);
const selfScan = (s: S) => s.exit && s.exit.condition === 'under' && s.exit.type === s.pump && target(s) - s.exit.value >= 0 && target(s) - s.exit.value <= 0.3;

export function phases(profile: S, pred: S) {
  const steps = profile.steps;
  const starts: number[] = []; const ends: number[] = [];
  for (const ev of pred.events) { ends[ev.fromStep] = ev.t; if (ev.toStep >= 0) starts[ev.toStep] = ev.t; }
  starts[0] = 0;
  const dur = (i: number) => (starts[i] !== undefined && ends[i] !== undefined ? ends[i] - starts[i] : steps[i].seconds);
  const curve = pred.curve || [];
  const build = curve.find((p: S) => p.pressure >= BUILD_BAR)?.t;
  const live = steps.map((s: S, i: number) => i).filter((i: number) => steps[i].seconds > 0);
  const out: { steps: number[]; kind: string }[] = [];
  let k = 0;
  // R2 fill: steps that start before pressure builds and ask for "push water in"
  const open = 0.75 * machine.maxFlow;
  if (build !== undefined) {
    const fill: number[] = [];
    while (k < live.length) {
      const i = live[k], s = steps[i];
      if (isRest(s) || !((starts[i] ?? Infinity) < build - 0.1)) break;
      const prev = fill.length ? steps[fill[fill.length - 1]] : undefined;
      const openClass = (x: S) => x.pump === 'pressure' || x.flow >= open;
      if (prev && !(sameAction(prev, s) || (openClass(prev) && openClass(s)))) break;
      fill.push(i); k++;
      // the profile's own "fill done" signal: pressure passes a value
      // (unless the next step is the same step split in two, e.g. a 2 s "temp boost" carrying the same exit)
      const nx = k < live.length ? steps[live[k]] : undefined;
      const split = nx && sameAction(s, nx) && effExit(nx)?.type === effExit(s)?.type && effExit(nx)?.value === effExit(s)?.value;
      if (effExit(s)?.type === 'pressure' && effExit(s).condition === 'over' && !split) break;
    }
    if (fill.length) {
      // R3 continuation: a short step that only holds the pressure just reached
      // and ends on something the person can't see (time, pump flow)
      const last = steps[fill[fill.length - 1]];
      const reached = last.pump === 'pressure' ? [last.pressure, last.exit?.value] : [last.exit?.value];
      while (k < live.length) {
        const i = live[k], s = steps[i];
        const hidden = !s.weight && (!s.exit || s.exit.type === 'flow');
        if (s.pump === 'pressure' && hidden && dur(i) < SHORT && reached.some((v: number) => v !== undefined && Math.abs(v - s.pressure) <= TOL_P)) { fill.push(i); k++; } else break;
      }
      // R1 into the fill: only when the fill so far ends on time alone (no fill exit)
      while (k < live.length && !effExit(steps[fill[fill.length - 1]]) && sameAction(steps[fill[fill.length - 1]], steps[live[k]])) { fill.push(live[k]); k++; }
      const lastStep = steps[fill[fill.length - 1]];
      const end = ends[fill[fill.length - 1]] ?? Infinity;
      const pressureExit = fill.some((i) => effExit(steps[i])?.type === 'pressure' && effExit(steps[i]).condition === 'over');
      out.push({ steps: fill, kind: pressureExit ? 'fill' : 'open' });
    }
  }
  while (k < live.length) {
    const i = live[k], s = steps[i];
    // R6 scan
    let j = k;
    while (j < live.length && steps[live[j]].pump === s.pump && selfScan(steps[live[j]]) && (j === k || target(steps[live[j]]) <= target(steps[live[j - 1]]) + 0.01)) j++;
    if (j - k >= 3) { out.push({ steps: live.slice(k, j), kind: 'scan' }); k = j; continue; }
    const cur = out[out.length - 1];
    const prev = cur ? steps[cur.steps[cur.steps.length - 1]] : undefined;
    if (cur && cur.kind !== 'fill' && cur.kind !== 'scan' && cur.kind !== 'open' && prev && (sameAction(prev, s) || (isRest(prev) && isRest(s)))) { cur.steps.push(i); k++; continue; } // R1 / R4
    out.push({ steps: [i], kind: isRest(s) ? 'rest' : 'step' }); k++;
  }
  // R5 trailing temperature resets / spins
  while (out.length > 1) {
    const last = out[out.length - 1];
    const i = last.steps[0];
    if (last.steps.length === 1 && steps[i].seconds <= TAIL && !steps[i].exit && !steps[i].weight) { out[out.length - 2].steps.push(i); out.pop(); } else break;
  }
  return { out, build, starts, ends };
}

const roots = ['/home/claude/ref/de1app/de1plus/profiles', '/home/claude/ref/de1app_profiles/profiles', '/home/claude/ref/A_Flow/profiles'];
const files: string[] = [];
const walk = (d: string) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (/\.(tcl|json)$/.test(f)) files.push(p); } };
roots.forEach(walk);
const profiles: [string, S][] = files.sort().map((f) => [path.relative('/home/claude/ref', f), DecentProfileParser.parseText(fs.readFileSync(f, 'utf8'))]);
profiles.unshift(['(ours) D-Flow default', DFlow.defaultProfile()], ['(fixture) D-Flow La Pavoni', DecentProfileParser.parseText(DFLOW_LA_PAVONI_TCL)]);
const fmt = (s: S) => `${s.name}(${s.pump === 'pressure' ? 'P' : 'F'}${target(s)})`;
let nSteps = 0, nPhases = 0;
for (const [f, p] of profiles) {
  const pred = DecentProfileTracker.buildPrediction(p, { machine } as any);
  const { out, build } = phases(p, pred);
  const nofill = 0; const live = p.steps.filter((s: S) => s.seconds > 0).length; nSteps += live; nPhases += out.length;
  console.log(`== ${p.title} [${p.beverage_type}] steps ${live} -> phases ${out.length}  build@${build?.toFixed(1)}  ${f}`);
  for (const ph of out) console.log(`   ${ph.kind.padEnd(5)} ${ph.steps.map((i) => fmt(p.steps[i])).join(' + ')}`);
}
console.log(`TOTAL steps ${nSteps} phases ${nPhases}`);

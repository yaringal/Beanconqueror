/**
 * Hand phases: groups a profile's DE1 steps into what a person
 * does by hand (see the proposal). The steps stay as they are underneath.
 */
import { IDecentMachineSettings } from './decentMachine';
import { IDecentProfile, IDecentStep } from './decentProfile';
import { IDecentPrediction } from './decentProfileTracker';

export type DecentPhaseKind = 'fill' | 'open' | 'rest' | 'scan' | 'step';
export interface IDecentPhase {
  steps: number[];
  kind: DecentPhaseKind;
}
export interface IDecentAim {
  pressure: number | null;
  flow: number | null;
  /** the displayed pressure target is the step's exit (fill, capped rise) */
  exitIsTarget: boolean;
}

const TOL = 0.3;
const target = (s: IDecentStep) =>
  s.pump === 'pressure' ? s.pressure : s.flow;
export const isRestStep = (s: IDecentStep) =>
  s.transition !== 'smooth' &&
  !(s.limiter?.value > 0) &&
  ((s.pump === 'pressure' && s.pressure <= 0.2) ||
    (s.pump === 'flow' && s.flow <= 0.2));
const sameAction = (a: IDecentStep, b: IDecentStep) =>
  a.pump === b.pump &&
  Math.abs(target(a) - target(b)) <= TOL &&
  isRestStep(a) === isRestStep(b);
const effExit = (s: IDecentStep) => {
  const e = s.exit;
  if (!e) return undefined;
  if (e.condition === 'over' && e.type === s.pump && e.value > target(s) + 0.5)
    return undefined;
  return e;
};
const pressureOver = (s: IDecentStep) => {
  const e = effExit(s);
  return e && e.type === 'pressure' && e.condition === 'over' ? e : undefined;
};
const selfScan = (s: IDecentStep) =>
  !!s.exit &&
  s.exit.condition === 'under' &&
  s.exit.type === s.pump &&
  target(s) - s.exit.value >= 0 &&
  target(s) - s.exit.value <= 0.3;

export function decentPhases(
  _profile: IDecentProfile,
  _prediction: IDecentPrediction,
  _machine: IDecentMachineSettings,
): IDecentPhase[] {
  const steps = _profile.steps;
  const starts: number[] = [];
  const ends: number[] = [];
  for (const ev of _prediction.events) {
    ends[ev.fromStep] = ev.t;
    if (ev.toStep >= 0) starts[ev.toStep] = ev.t;
  }
  starts[0] = 0;
  const dur = (i: number) =>
    starts[i] !== undefined && ends[i] !== undefined
      ? ends[i] - starts[i]
      : steps[i].seconds;
  const build = (_prediction.curve || []).find((p) => p.pressure >= 1)?.t;
  const live = steps.map((_s, i) => i).filter((i) => steps[i].seconds > 0);
  const out: IDecentPhase[] = [];
  let k = 0;
  const open = 0.75 * _machine.maxFlow;
  const openClass = (x: IDecentStep) => x.pump === 'pressure' || x.flow >= open;
  if (build !== undefined) {
    const fill: number[] = [];
    while (k < live.length) {
      const i = live[k];
      const s = steps[i];
      if (isRestStep(s) || !((starts[i] ?? Infinity) < build - 0.1)) break;
      const prev = fill.length ? steps[fill[fill.length - 1]] : undefined;
      if (prev && !(sameAction(prev, s) || (openClass(prev) && openClass(s))))
        break;
      fill.push(i);
      k++;
      const nx = k < live.length ? steps[live[k]] : undefined;
      const split =
        nx &&
        sameAction(s, nx) &&
        effExit(nx)?.type === effExit(s)?.type &&
        effExit(nx)?.value === effExit(s)?.value;
      if (pressureOver(s) && !split) break;
    }
    if (fill.length) {
      const last = steps[fill[fill.length - 1]];
      const reached =
        last.pump === 'pressure'
          ? [last.pressure, last.exit?.value]
          : [last.exit?.value];
      while (k < live.length) {
        const i = live[k];
        const s = steps[i];
        const hidden = !s.weight && (!s.exit || s.exit.type === 'flow');
        if (
          s.pump === 'pressure' &&
          hidden &&
          dur(i) < 3 &&
          reached.some(
            (v) => v !== undefined && Math.abs(v - s.pressure) <= TOL,
          )
        ) {
          fill.push(i);
          k++;
        } else break;
      }
      while (
        k < live.length &&
        !effExit(steps[fill[fill.length - 1]]) &&
        sameAction(steps[fill[fill.length - 1]], steps[live[k]])
      ) {
        fill.push(live[k]);
        k++;
      }
      out.push({
        steps: fill,
        kind: fill.some((i) => pressureOver(steps[i])) ? 'fill' : 'open',
      });
    }
  }
  while (k < live.length) {
    const i = live[k];
    const s = steps[i];
    let j = k;
    while (
      j < live.length &&
      steps[live[j]].pump === s.pump &&
      selfScan(steps[live[j]]) &&
      (j === k || target(steps[live[j]]) <= target(steps[live[j - 1]]) + 0.01)
    )
      j++;
    if (j - k >= 3) {
      out.push({ steps: live.slice(k, j), kind: 'scan' });
      k = j;
      continue;
    }
    const cur = out[out.length - 1];
    const prev = cur ? steps[cur.steps[cur.steps.length - 1]] : undefined;
    if (
      cur &&
      cur.kind !== 'fill' &&
      cur.kind !== 'scan' &&
      cur.kind !== 'open' &&
      prev &&
      (sameAction(prev, s) || (isRestStep(prev) && isRestStep(s)))
    ) {
      cur.steps.push(i);
      k++;
      continue;
    }
    out.push({ steps: [i], kind: isRestStep(s) ? 'rest' : 'step' });
    k++;
  }
  while (out.length > 1) {
    const last = out[out.length - 1];
    const i = last.steps[0];
    if (
      last.steps.length === 1 &&
      steps[i].seconds <= 2 &&
      !steps[i].exit &&
      !steps[i].weight
    ) {
      out[out.length - 2].steps.push(i);
      out.pop();
    } else break;
  }
  return out;
}

/** What the person aims at during a step, by its phase. */
export function decentAims(
  _profile: IDecentProfile,
  _phases: IDecentPhase[],
): IDecentAim[] {
  const steps = _profile.steps;
  const aims: IDecentAim[] = steps.map((s) => ({
    pressure: s.pump === 'pressure' ? s.pressure : null,
    flow: s.pump === 'flow' ? s.flow : null,
    exitIsTarget: false,
  }));
  for (const ph of _phases) {
    if (ph.kind === 'fill') {
      const e = ph.steps.map((i) => pressureOver(steps[i])).find((x) => !!x);
      for (const i of ph.steps)
        aims[i] = { pressure: e.value, flow: null, exitIsTarget: true };
    } else if (ph.kind === 'rest') {
      for (const i of ph.steps)
        aims[i] = { pressure: null, flow: null, exitIsTarget: false };
    } else {
      for (const i of ph.steps) {
        const s = steps[i];
        const e = pressureOver(s);
        // a pressure step held back by a flow limit that moves on before its
        // target: the exit is what the person actually reaches
        if (
          s.pump === 'pressure' &&
          s.limiter?.value > 0 &&
          e &&
          e.value < s.pressure
        ) {
          aims[i] = { pressure: e.value, flow: null, exitIsTarget: true };
        }
      }
    }
  }
  return aims;
}

interface IAxisItem {
  v: number;
  t0: number;
  t1: number;
  target: boolean;
}

/**
 * Chart axes for a profile, fixed for the whole shot.
 * Pressure: what is actually aimed at (not an unreachable setpoint).
 * Flow: the maximum (0.5 g/s steps) that keeps every flow line away from
 * every pressure line at the same time, with the flow target near the middle.
 */
export function decentAxes(
  _profile: IDecentProfile,
  _prediction: IDecentPrediction,
  _aims: IDecentAim[],
): { pressure: number; flow: number } {
  const starts: number[] = [0];
  const ends: number[] = [];
  for (const e of _prediction.events) {
    ends[e.fromStep] = e.t;
    if (e.toStep >= 0) starts[e.toStep] = e.t;
  }
  const P: IAxisItem[] = [];
  const F: IAxisItem[] = [];
  _profile.steps.forEach((s, i) => {
    if (starts[i] === undefined || !(s.seconds > 0)) return;
    const t0 = starts[i];
    const t1 = ends[i] ?? _prediction.finishAt ?? t0 + 5;
    if (t1 - t0 < 0.5) return;
    const a = _aims[i];
    if (a?.pressure !== null && a?.pressure !== undefined)
      P.push({ v: a.pressure, t0, t1, target: true });
    if (a?.flow !== null && a?.flow !== undefined)
      F.push({ v: a.flow, t0, t1, target: true });
    if (s.limiter?.value > 0)
      (s.pump === 'flow' ? P : F).push({
        v: s.limiter.value,
        t0,
        t1,
        target: false,
      });
    if (s.exit && !a?.exitIsTarget)
      (s.exit.type === 'pressure' ? P : F).push({
        v: s.exit.value,
        t0,
        t1,
        target: false,
      });
  });
  const curve = _prediction.curve || [];
  const idealP = Math.max(0, ...curve.map((c) => c.pressure));
  const idealF = Math.max(0, ...curve.map((c) => c.flow));
  const pMax = Math.max(
    10,
    Math.ceil(Math.max(idealP, ...P.map((i) => i.v)) + 1),
  );
  const overlaps = (fMax: number) => {
    let n = 0;
    for (const a of P)
      for (const b of F) {
        const dt = Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0);
        if (dt > 1 && Math.abs(a.v / pMax - b.v / fMax) < 0.06) n++;
      }
    return n;
  };
  const lo = Math.max(2, Math.max(idealF, ...F.map((i) => i.v)) * 1.05);
  let best = Math.ceil(lo * 2) / 2;
  let bestScore = Infinity;
  for (let m = Math.ceil(lo * 2) / 2; m <= lo * 3; m += 0.5) {
    const tgt = F.filter((i) => i.target);
    const place = tgt.length
      ? tgt.reduce((a, i) => a + Math.abs(i.v / m - 0.55), 0) / tgt.length
      : 0;
    const score = overlaps(m) * 10 + place + (m / lo - 1) * 0.3;
    if (score < bestScore) {
      bestScore = score;
      best = m;
    }
  }
  return { pressure: pMax, flow: best };
}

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
      // a step that does the same as the fill's last (no exit of its own
      // between them) is part of the fill – whether it starts before the
      // pressure builds or just after
      while (
        k < live.length &&
        !effExit(steps[fill[fill.length - 1]]) &&
        sameAction(steps[fill[fill.length - 1]], steps[live[k]])
      ) {
        fill.push(live[k]);
        k++;
      }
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
/**
 * The step where the pour starts – the end of pre-infusion, for the brew's
 * "Bloom time / pre-infusion": the first step after the opening fill that
 * pumps for the extraction (a flow, or 4 bar or more). Undefined when the
 * profile opens with no fill (Rao Allongé: no pre-infusion).
 */
export function decentPourStartStep(
  _profile: IDecentProfile,
  _phases: IDecentPhase[],
): number | undefined {
  const first = _phases[0];
  if (!first || (first.kind !== 'fill' && first.kind !== 'open')) {
    return undefined;
  }
  const after = Math.max(...first.steps) + 1;
  const steps = _profile.steps || [];
  for (let i = after; i < steps.length; i++) {
    const s = steps[i];
    if (!(s.seconds > 0)) continue;
    if (s.pump === 'flow' ? s.flow > 0 : s.pressure >= 4) {
      return i;
    }
  }
  return undefined;
}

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
      // the water is off: close the valve, the pressure goes towards 0
      for (const i of ph.steps)
        aims[i] = { pressure: 0, flow: null, exitIsTarget: false };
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

/**
 * Chart axes for a profile, fixed for the whole shot. Pressure and flow
 * share one scale, as in de1app: 2 g/s sits as high as 2 bar, so the flow
 * lines (usually the smaller numbers) run below the pressure lines. The
 * top is at least 10, on an even number (a tick), and clears every target,
 * ceiling and idealised value
 * (a pressure setpoint the shot never reaches is not aimed at, so it
 * doesn't count).
 */
export function decentAxes(
  _profile: IDecentProfile,
  _prediction: IDecentPrediction,
  _aims: IDecentAim[],
): { pressure: number; flow: number } {
  let top = 0;
  _profile.steps.forEach((s, i) => {
    const a = _aims[i];
    top = Math.max(top, a?.pressure ?? 0, a?.flow ?? 0);
    if (s.limiter?.value > 0) {
      top = Math.max(top, s.limiter.value);
    }
    if (s.exit) {
      top = Math.max(top, s.exit.value);
    }
  });
  for (const c of _prediction.curve || []) {
    top = Math.max(top, c.pressure, c.flow);
  }
  // a little room above the highest line for its label, ending on a tick
  const axis = Math.max(10, Math.ceil((top + 0.5) / 2) * 2);
  return { pressure: axis, flow: axis };
}

/**
 * A step that holds a pressure by hand – one steady pressure, not the fill's
 * (which passes it), a ramp or a rest: the paddle is set to a position first
 * (decentHoldPosition), then tuned watching the pressure.
 */
export function decentIsHoldStep(
  _profile: IDecentProfile,
  _phases: IDecentPhase[],
  _aims: IDecentAim[],
  _step: number,
): boolean {
  const s = _profile.steps?.[_step];
  const ph = _phases.find((p) => p.steps.includes(_step));
  if (!s || !ph) return false;
  if (ph.kind === 'fill' || ph.kind === 'open' || ph.kind === 'rest') {
    return false;
  }
  return (
    !s.say &&
    s.pump === 'pressure' &&
    s.pressure > 0 &&
    s.transition !== 'smooth' &&
    !_aims?.[_step]?.exitIsTarget
  );
}

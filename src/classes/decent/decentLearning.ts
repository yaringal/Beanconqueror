/**
 * Learning the person and the machine from finished shots.
 *
 * At the stop (the double ding) the person closes the paddle after their
 * reaction time; the group then vents and the puck drips what that pressure
 * pushes through. On the scale that is: the cup keeps filling at the flow it
 * had for `delay` seconds, then the flow dies away with time constant `tau`:
 *
 *   W(t) = W0 + f·(t − t0)                       until tClose = t0 + delay
 *   W(t) = W(tClose) + f·tau·(1 − e^−(t−tClose)/tau)   after it
 *
 * Fitting that curve to the recorded weight gives the person's delay (plus the
 * scale's own latency – which the cues need too) and the machine's venting
 * time constant. Together they are the stop lead: how many seconds of flow to
 * ding before the stop weight so the cup ends on it.
 */
export interface IDecentStopLearning {
  /** seconds from the double ding until the water was shut */
  delay: number;
  /** venting time constant after that (s) */
  tau: number;
  /** cup flow at the ding (g/s) */
  flow: number;
  /** grams that landed after the ding */
  overshoot: number;
  /** root mean square misfit of the curve (g) – how well it explains the shot */
  rms: number;
}

export interface IDecentWeightSample {
  t: number;
  weight: number;
}

/**
 * The stop of one shot, from its weight readings and the time of the double
 * ding. Undefined when the shot can't say (too little flow at the ding, too
 * few readings, or a curve that doesn't fit – e.g. the cup was lifted).
 */
export function decentLearnStop(
  _samples: IDecentWeightSample[],
  _dingAt: number,
  _pressure?: { t: number; pressure: number }[],
): IDecentStopLearning | undefined {
  const s = (_samples ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.weight))
    .sort((a, b) => a.t - b.t);
  if (!Number.isFinite(_dingAt) || s.length < 20) {
    return undefined;
  }
  // the flow going into the ding: a line through the last 2 s of weight
  const before = s.filter((x) => x.t >= _dingAt - 2 && x.t <= _dingAt);
  if (before.length < 5) {
    return undefined;
  }
  const fit = line(before);
  const flow = fit.slope;
  if (!(flow >= 0.6)) {
    return undefined; // too little flow to see the stop in the weight
  }
  const w0 = fit.at(_dingAt);
  // up to where the weight has settled (or 10 s), and before any lift-off
  const after = s.filter((x) => x.t > _dingAt && x.t <= _dingAt + 10);
  if (after.length < 10) {
    return undefined;
  }
  const peak = Math.max(...after.map((x) => x.weight));
  const lifted = after.findIndex((x) => x.weight < peak - 2);
  const window = (lifted > 0 ? after.slice(0, lifted) : after).filter(
    (x) => x.weight > w0 - 1.5,
  );
  if (window.length < 10) {
    return undefined;
  }
  const model = (t: number, delay: number, tau: number) => {
    const tc = _dingAt + delay;
    if (t <= tc) return w0 + flow * (t - _dingAt);
    return w0 + flow * delay + flow * tau * (1 - Math.exp(-(t - tc) / tau));
  };
  // with a pressure sensor the shut-off shows directly: the pressure falls
  const shut = decentPressureFallAt(_pressure, _dingAt);
  let best = { delay: 0, tau: 0.65, sse: Infinity };
  for (let delay = 0; delay <= 4.0001; delay += 0.05) {
    // (the pressure is down 15% a little after the shut-off itself)
    const tc = _dingAt + delay;
    if (shut !== undefined && (tc > shut + 0.051 || tc < shut - 0.501)) {
      continue;
    }
    for (let tau = 0.2; tau <= 3.0001; tau += 0.05) {
      let sse = 0;
      for (const x of window) {
        const e = x.weight - model(x.t, delay, tau);
        sse += e * e;
      }
      if (sse < best.sse) best = { delay, tau, sse };
    }
  }
  const rms = Math.sqrt(best.sse / window.length);
  // a stop the curve can't explain (cup bumped, flow restarted …): skip it
  if (rms > 0.6) {
    return undefined;
  }
  const settled = window[window.length - 1].weight;
  return {
    delay: round2(best.delay),
    tau: round2(best.tau),
    flow: round2(flow),
    overshoot: round2(settled - w0),
    rms: round2(rms),
  };
}

/**
 * The learned value from the last few shots: their median, so one odd shot
 * can't move it far. `_keep` most recent values are kept.
 */
export function decentLearnedMedian(
  _values: number[],
  _keep = 8,
): { value: number; values: number[] } | undefined {
  const values = (_values ?? []).filter(Number.isFinite).slice(-_keep);
  if (!values.length) return undefined;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const value =
    sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { value: round2(value), values };
}

function line(_pts: IDecentWeightSample[]) {
  const n = _pts.length;
  const mt = _pts.reduce((a, x) => a + x.t, 0) / n;
  const mw = _pts.reduce((a, x) => a + x.weight, 0) / n;
  let num = 0;
  let den = 0;
  for (const x of _pts) {
    num += (x.t - mt) * (x.weight - mw);
    den += (x.t - mt) * (x.t - mt);
  }
  const slope = den > 0 ? num / den : 0;
  return { slope, at: (t: number) => mw + slope * (t - mt) };
}

function round2(_v: number) {
  return Math.round(_v * 100) / 100;
}

/**
 * When the pressure starts to fall after `_from` – the water shut off: the
 * first time it drops below 85% of what it was at `_from` (and keeps going).
 * Undefined without readings, or under 1.5 bar to fall from.
 */
export function decentPressureFallAt(
  _pressure: { t: number; pressure: number }[] | undefined,
  _from: number,
): number | undefined {
  const p = (_pressure ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.pressure))
    .sort((a, b) => a.t - b.t);
  const before = p.filter((x) => x.t <= _from && x.t >= _from - 1);
  if (!before.length) return undefined;
  const p0 = before.reduce((a, x) => a + x.pressure, 0) / before.length;
  if (p0 < 1.5) return undefined;
  const after = p.filter((x) => x.t > _from && x.t <= _from + 6);
  for (let i = 0; i < after.length; i++) {
    if (after[i].pressure < 0.85 * p0) {
      // and it keeps falling (not a wobble)
      const next = after.slice(i, i + 5);
      if (next.every((x) => x.pressure < 0.9 * p0)) {
        return after[i].t;
      }
    }
  }
  return undefined;
}

/** One change in a calibration run: the paddle (or the pump) as cued. */
export interface IDecentCalibrationStep {
  /** when the app cued it (the step's start) */
  at: number;
  /** until the next cue */
  until: number;
  /** paddle position before / asked for: 0 closed … 1 fully open, −1 pump off */
  from: number;
  to: number;
  /** a position held to measure (the puck run's pour) */
  measure?: boolean;
}

/** What a calibration run measured (each value once per change). */
export type IDecentCalibrationResult = Partial<
  Record<
    | 'delay'
    | 'flowLag'
    | 'flowCutLag'
    | 'maxFlow'
    | 'minFlow'
    | 'pos25'
    | 'pos50'
    | 'pos75'
    | 'maxPressure'
    | 'airVolume'
    | 'deadVolume'
    | 'groupVent'
    | 'valveExp'
    | 'valveRms'
    | 'valveRepeat'
    | 'skipped',
    number[]
  >
>;

const POSITION_KEY: Record<string, keyof IDecentCalibrationResult> = {
  '0': 'minFlow',
  '0.25': 'pos25',
  '0.5': 'pos50',
  '0.75': 'pos75',
  '1': 'maxFlow',
};

/**
 * A calibration run: the person moves the paddle / the lever on each cue.
 *
 * Water, no portafilter (the scale under the group): each change takes the
 * cup's flow from F1 to F2 – `delay` after the cue (the person), then
 * exponentially with a lag τ (the valve and pump):
 *   W = W0 + F1·(t − cue)                                   until cue + delay
 *   W = W(cue+delay) + F2·u + (F1 − F2)·τ·(1 − e^(−u/τ))    after, u = t − cue − delay
 * F2, the flow at the asked position, is the cup's flow at the end of it.
 *
 * Blind basket (the pressure sensor; `_known` from the water run): with the
 * pump on and the paddle fully open the group first fills (no pressure yet:
 * fill time × full flow = the water it takes), then compresses its trapped
 * air: P = V/(V − F·u) − 1 bar, up to the pump's maximum; with the pump off
 * the group vents. A second start (the basket still full) shows the
 * reaction time directly.
 */
export function decentLearnCalibration(
  _kind: 'water' | 'blind' | 'puck',
  _steps: IDecentCalibrationStep[],
  _weight: IDecentWeightSample[],
  _pressure: { t: number; pressure: number }[],
  _known?: {
    delay: number;
    maxFlow: number;
    /** the puck run: the free flows (water run) and the pump's pressure */
    positions?: { at: number; flow: number }[];
    maxPressure?: number;
  },
): IDecentCalibrationResult {
  const out: IDecentCalibrationResult = {};
  const add = (k: keyof IDecentCalibrationResult, v: number) => {
    if (Number.isFinite(v)) (out[k] = out[k] ?? []).push(round2(v));
  };
  const w = (_weight ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.weight))
    .sort((a, b) => a.t - b.t);
  const p = (_pressure ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.pressure))
    .sort((a, b) => a.t - b.t);
  let firstStart = true;
  if (_kind === 'puck') {
    decentLearnPuckValve(_steps, w, p, _known, add);
    return out;
  }
  if (_kind === 'water') {
    decentLearnWaterChanges(_steps, w, add);
  }
  for (const st of _steps) {
    if (_kind === 'water') {
      continue;
    } else if (st.to >= 0 && st.from < 0) {
      // blind basket, the pump starts
      const p0 = median(
        p
          .filter((x) => x.t >= st.at - 1 && x.t <= st.at)
          .map((x) => x.pressure),
      );
      const win = p.filter((x) => x.t > st.at && x.t <= st.until);
      if (win.length < 10 || !Number.isFinite(p0)) continue;
      const plateau = median(
        win.filter((x) => x.t >= st.until - 2).map((x) => x.pressure),
      );
      if (!(plateau - p0 > 3)) continue;
      add('maxPressure', plateau);
      // only the first start, fully open, with the water run's numbers: the
      // group is empty; later the basket is still full (and the flow at ½
      // open against pressure is not known)
      if (!firstStart) continue;
      firstStart = false;
      if (st.to !== 1 || !_known || !(_known.maxFlow > 0)) continue;
      const q = _known.maxFlow;
      const start = st.at + Math.max(0, _known.delay);
      const rise = win.filter((x) => x.pressure < 0.95 * plateau);
      if (rise.length < 6) continue;
      // fit the water it takes before pressure builds, and the air it then
      // compresses: P = V/(V − x) − 1 bar for x ml beyond the fill
      let best = { fill: 0, v: 10, sse: Infinity };
      for (let fill = 0; fill <= 80.0001; fill += 0.5) {
        for (let v = 1; v <= 80.0001; v += 0.5) {
          let sse = 0;
          for (const x of rise) {
            const extra = q * Math.max(0, x.t - start) - fill;
            const m =
              extra <= 0
                ? 0
                : extra >= v * 0.99
                  ? plateau
                  : Math.min(plateau, v / (v - extra) - 1);
            sse += (x.pressure - p0 - m) ** 2;
          }
          if (sse < best.sse) best = { fill, v, sse };
        }
      }
      if (Math.sqrt(best.sse / rise.length) < 0.8) {
        add('deadVolume', best.fill);
        add('airVolume', best.v);
      } else {
        add('skipped', 1);
      }
    } else if (st.to < 0 && st.from >= 0) {
      // blind basket, the pump stops: the group vents
      const fall = decentPressureFallAt(p, st.at);
      if (fall === undefined || fall > st.until) continue;
      add('delay', fall - st.at);
      const p0 = median(
        p
          .filter((x) => x.t >= st.at - 1 && x.t <= st.at)
          .map((x) => x.pressure),
      );
      // the time constant, from the last reading before the fall to the
      // first at or below 37%: the group often vents faster than the sensor
      // reads (the first reading after the fall is near zero)
      const prev = [...p].reverse().find((x) => x.t < fall);
      const low = p.find((x) => x.t >= fall && x.pressure < 0.37 * p0);
      if (prev && low && low.t <= st.until && prev.pressure > low.pressure) {
        const tau =
          (low.t - prev.t) /
          Math.log(prev.pressure / Math.max(low.pressure, 0.05 * p0));
        if (Number.isFinite(tau) && tau > 0) add('groupVent', tau);
      }
    }
  }
  return out;
}

/**
 * A calibration run's changes from its recorded readings: each step's start
 * (when the app cued it) until the next one, the last until the readings
 * end; with the paddle position before and after (`calibrationAt`).
 */
export function decentCalibrationSteps(
  _profile: {
    steps: { calibrationAt?: number; calibrationMeasure?: boolean }[];
  },
  _samples: { t: number; step: number }[],
): IDecentCalibrationStep[] {
  const steps: IDecentCalibrationStep[] = [];
  let last = -1;
  for (const x of _samples ?? []) {
    if (x.step === last || x.step < 0) continue;
    if (steps.length) steps[steps.length - 1].until = x.t;
    const from = _profile.steps[last]?.calibrationAt;
    const to = _profile.steps[x.step]?.calibrationAt;
    last = x.step;
    if (x.step > 0 && Number.isFinite(to) && Number.isFinite(from)) {
      steps.push({
        at: x.t,
        until: x.t,
        from: from,
        to: to,
        measure: _profile.steps[x.step]?.calibrationMeasure || undefined,
      });
    }
  }
  const end = _samples?.[_samples.length - 1]?.t;
  if (steps.length && Number.isFinite(end)) {
    steps[steps.length - 1].until = Math.max(
      steps[steps.length - 1].until,
      end,
    );
  }
  return steps;
}

/**
 * A learned value from what has been measured: with nothing, the setting;
 * with one measurement, halfway between the two (one shot can be odd);
 * from two on, their median (the last 8).
 */
export function decentLearnedValue(
  _measured: number[] | undefined,
  _setting: number,
): number {
  const v = (_measured ?? []).filter(Number.isFinite).slice(-8);
  if (!v.length) return _setting;
  if (v.length === 1) {
    return Number.isFinite(_setting) ? (v[0] + _setting) / 2 : v[0];
  }
  return median(v);
}

function median(_v: number[]): number {
  const v = (_v ?? []).filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
}

const SUMMARY: [keyof IDecentCalibrationResult, string, string][] = [
  ['delay', 'reaction time', 's'],
  ['maxFlow', 'fully open', 'g/s'],
  ['pos75', '¾ open', 'g/s'],
  ['pos50', '½ open', 'g/s'],
  ['pos25', '¼ open', 'g/s'],
  ['minFlow', 'closed', 'g/s'],
  ['flowLag', 'flow follows opening in', 's'],
  ['flowCutLag', 'flow drops on closing in', 's'],
  ['maxPressure', 'pump pressure', 'bar'],
  ['deadVolume', 'water before pressure', 'ml'],
  ['airVolume', 'trapped air', 'ml'],
  ['groupVent', 'group vents in', 's'],
  ['valveExp', 'paddle with a puck, exponent', ''],
  ['valveRms', 'that curve fits within', 'g/s'],
  ['valveRepeat', '½ early vs late, apart', 'g/s'],
];

/**
 * What a calibration run measured, to show after it: each value as the
 * median of the run's measurements with their range and count, and how many
 * changes were left out because the curve didn't fit them.
 */
export function decentCalibrationSummary(
  _r: IDecentCalibrationResult | undefined,
): string {
  const parts: string[] = [];
  for (const [k, label, unit] of SUMMARY) {
    const v = (_r?.[k] ?? []).filter(Number.isFinite);
    if (!v.length) continue;
    parts.push(`${label} ${decentSpreadText(v, unit)}`);
  }
  if (!parts.length) {
    return 'Measured nothing: the readings did not follow the cues (was the sensor reading? did you move the paddle on each ding?).';
  }
  const skipped = _r?.skipped?.length ?? 0;
  return (
    'Measured: ' +
    parts.join(' · ') +
    (skipped
      ? ` · ${skipped} left out: not settled, or the curve didn't fit them`
      : '')
  );
}

/** "0.6 s (0.4–0.9, 8)": the median, the range and the count. */
export function decentSpreadText(_v: number[], _unit: string): string {
  const v = _v.filter(Number.isFinite);
  if (!v.length) return '';
  const lo = Math.min(...v);
  const hi = Math.max(...v);
  const f = (x: number) => x.toFixed(1);
  return v.length === 1
    ? `${f(v[0])} ${_unit}`
    : `${f(median(v))} ${_unit} (${f(lo)}–${f(hi)}, ${v.length})`;
}

/**
 * The water run's changes, fitted together: each change has its own
 * reaction time, but the valve and pump lag the same way every time – one
 * lag for opening, one for closing, shared by all the run's changes. (Fitted
 * one by one, a later start with a quicker rise looks much like an earlier
 * start with a slower one.)
 */
function decentLearnWaterChanges(
  _steps: IDecentCalibrationStep[],
  _w: IDecentWeightSample[],
  _add: (k: keyof IDecentCalibrationResult, v: number) => void,
) {
  interface IChange {
    at: number;
    f1: number;
    f2: number;
    w0: number;
    win: IDecentWeightSample[];
    paddle: boolean;
  }
  const changes: IChange[] = [];
  for (const st of _steps) {
    const pre = _w.filter((x) => x.t >= st.at - 1.5 && x.t <= st.at);
    const end = _w.filter((x) => x.t >= st.until - 1.5 && x.t <= st.until);
    const win = _w.filter((x) => x.t >= st.at - 1 && x.t <= st.until);
    if (pre.length < 5 || end.length < 5 || win.length < 15) continue;
    const before = line(pre);
    const f1 = Math.max(0, before.slope);
    const f2 = Math.max(0, line(end).slope);
    if (st.to >= 0) _add(POSITION_KEY[String(st.to)], f2);
    if (Math.abs(f2 - f1) < 1) continue; // too small a change to time
    changes.push({
      at: st.at,
      f1,
      f2,
      w0: before.at(st.at),
      win,
      paddle: st.from >= 0 && st.to >= 0,
    });
  }
  // a change's misfit for a lag: its best reaction time
  const fitOne = (c: IChange, tau: number) => {
    let best = { d: 0, sse: Infinity };
    for (let d = 0; d <= 3.0001; d += 0.05) {
      let sse = 0;
      for (const x of c.win) {
        const tc = c.at + d;
        const u = x.t - tc;
        const m =
          x.t <= tc
            ? c.w0 + c.f1 * (x.t - c.at)
            : c.w0 +
              c.f1 * d +
              c.f2 * u +
              (c.f1 - c.f2) * tau * (1 - Math.exp(-u / tau));
        sse += (x.weight - m) ** 2;
      }
      if (sse < best.sse) best = { d, sse };
    }
    return best;
  };
  for (const opening of [true, false]) {
    const group = changes.filter((c) => c.f2 > c.f1 === opening);
    if (!group.length) continue;
    let best = { tau: 1, sse: Infinity };
    for (let tau = 0.05; tau <= 3.0001; tau += 0.05) {
      const sse = group.reduce((a, c) => a + fitOne(c, tau).sse, 0);
      if (sse < best.sse) best = { tau, sse };
    }
    let fitted = 0;
    for (const c of group) {
      const one = fitOne(c, best.tau);
      if (Math.sqrt(one.sse / c.win.length) > 1) {
        _add('skipped', 1); // the curve doesn't fit this change
        continue;
      }
      _add('delay', one.d);
      if (c.paddle) fitted++;
    }
    // one lag per run (a run is one measurement of it)
    if (fitted) _add(opening ? 'flowLag' : 'flowCutLag', best.tau);
  }
}

/**
 * The puck run's pour: each position held (`measure`) gives the flow it
 * passes with the puck's pressure behind it – the cup's flow and the
 * group's pressure over the last 2 s of the hold, if they have settled (the
 * cup's flow lags the paddle; the puck and the headspace take a while to
 * fill or empty after a move). The paddle is a valve before the puck; with the pump at its
 * pressure Pmax (blind basket) and the position's free flow F (water run,
 * the group at 0 bar), the flow with p bar on the puck is taken as
 *   q = F · ((Pmax − p) / Pmax)^n
 * with one n for all positions: 1 if the flow goes with the pressure across
 * the valve, ½ if it goes like a tap's. Fitted to all the holds; how well it
 * fits (rms), and how far apart the two holds at the same position come out
 * from the curve – one on a tighter puck, one on a looser – are measured
 * too: if those disagree, the flow depends on more than the opening.
 */
/** A hold has settled when its last 2 s halves agree within these. */
const PUCK_SETTLED_FLOW = 0.2;
const PUCK_SETTLED_PRESSURE = 0.15;

function decentLearnPuckValve(
  _steps: IDecentCalibrationStep[],
  _w: IDecentWeightSample[],
  _p: { t: number; pressure: number }[],
  _known: { positions?: { at: number; flow: number }[]; maxPressure?: number },
  _add: (k: keyof IDecentCalibrationResult, v: number) => void,
) {
  const pmax = _known?.maxPressure;
  const free = (_at: number) =>
    _known?.positions?.find((x) => Math.abs(x.at - _at) < 0.01)?.flow;
  if (!(pmax > 0)) return;
  const pts: { at: number; p: number; q: number; free: number }[] = [];
  for (const st of _steps) {
    if (!st.measure || !(st.to > 0)) continue;
    // the last 2 s of the hold, in two halves: settled if the flow and the
    // pressure agree between them – a hold still moving after the paddle
    // (or the puck and headspace still filling or emptying) is left out
    const from = st.until - 2;
    const mid = st.until - 1;
    const win = _w.filter((x) => x.t >= from && x.t <= st.until);
    const winA = win.filter((x) => x.t <= mid);
    const winB = win.filter((x) => x.t >= mid);
    const prOf = (_a: number, _b: number) =>
      _p.filter((x) => x.t >= _a && x.t <= _b).map((x) => x.pressure);
    const pr = prOf(from, st.until);
    const prA = prOf(from, mid);
    const prB = prOf(mid, st.until);
    const f = free(st.to);
    if (
      winA.length < 4 ||
      winB.length < 4 ||
      prA.length < 2 ||
      prB.length < 2 ||
      !(f > 0)
    ) {
      _add('skipped', 1);
      continue;
    }
    const settled =
      Math.abs(line(winA).slope - line(winB).slope) <= PUCK_SETTLED_FLOW &&
      Math.abs(median(prA) - median(prB)) <= PUCK_SETTLED_PRESSURE;
    if (!settled) {
      _add('skipped', 1);
      continue;
    }
    const q = Math.max(0, line(win).slope);
    const pressure = median(pr);
    // the pump's pressure on the puck (or more): nothing across the valve
    if (!(pressure < pmax - 0.3)) {
      _add('skipped', 1);
      continue;
    }
    pts.push({ at: st.to, p: pressure, q: q, free: f });
  }
  if (pts.length < 3) return;
  const resid = (_n: number) =>
    pts.map((x) => x.q - x.free * Math.pow((pmax - x.p) / pmax, _n));
  let best = { n: 1, sse: Infinity };
  for (let n = 0.2; n <= 1.5001; n += 0.01) {
    const sse = resid(n).reduce((a, r) => a + r * r, 0);
    if (sse < best.sse) best = { n, sse };
  }
  _add('valveExp', best.n);
  _add('valveRms', Math.sqrt(best.sse / pts.length));
  // the same position twice: how far apart they come out from the curve
  const r = resid(best.n);
  let apart: number | undefined;
  for (let i = 0; i < pts.length; i++) {
    for (let j = i + 1; j < pts.length; j++) {
      if (Math.abs(pts[i].at - pts[j].at) < 0.01) {
        apart = Math.max(apart ?? 0, Math.abs(r[i] - r[j]));
      }
    }
  }
  if (apart !== undefined) _add('valveRepeat', apart);
}

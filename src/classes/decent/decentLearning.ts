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

/** One opening or closing of the paddle in a calibration run. */
export interface IDecentCalibrationStep {
  /** when the app said so (the step's start) */
  at: number;
  /** until the next step */
  until: number;
  kind: 'open' | 'close';
}

/** What a calibration run measured (each value per opening / closing). */
export interface IDecentCalibrationResult {
  delay: number[];
  flowLag: number[];
  maxFlow: number[];
  maxPressure: number[];
}

/**
 * A calibration run: the paddle opened fully and closed again on cue.
 *
 * Water, no portafilter (scale under the group): each opening fills the cup
 * as W = F·[(t − t1) − τ·(1 − e^−(t−t1)/τ)] from t1 = cue + delay – the
 * flow F with the paddle fully open, the flow's lag τ, the person's delay.
 * Each closing: the flow stops `delay` after its cue.
 *
 * Blind basket (pressure sensor): each opening builds pressure to the
 * pump's maximum (the OPV), from `delay` after the cue; a closing that lets
 * the pressure fall gives one more delay.
 */
export function decentLearnCalibration(
  _kind: 'water' | 'blind',
  _steps: IDecentCalibrationStep[],
  _weight: IDecentWeightSample[],
  _pressure: { t: number; pressure: number }[],
): IDecentCalibrationResult {
  const out: IDecentCalibrationResult = {
    delay: [],
    flowLag: [],
    maxFlow: [],
    maxPressure: [],
  };
  const w = (_weight ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.weight))
    .sort((a, b) => a.t - b.t);
  const p = (_pressure ?? [])
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.pressure))
    .sort((a, b) => a.t - b.t);
  for (const st of _steps) {
    if (_kind === 'water' && st.kind === 'open') {
      const win = w.filter((x) => x.t >= st.at - 0.5 && x.t <= st.until);
      if (win.length < 15) continue;
      const w0 = median(
        w.filter((x) => x.t >= st.at - 1 && x.t <= st.at).map((x) => x.weight),
      );
      if (!Number.isFinite(w0)) continue;
      let best = { d: 0, tau: 1, f: 0, sse: Infinity };
      for (let d = 0; d <= 3.0001; d += 0.05) {
        for (let tau = 0.1; tau <= 4.0001; tau += 0.05) {
          // F by least squares for this delay and lag
          let num = 0;
          let den = 0;
          const shape = (t: number) => {
            const u = t - st.at - d;
            return u <= 0 ? 0 : u - tau * (1 - Math.exp(-u / tau));
          };
          for (const x of win) {
            const g = shape(x.t);
            num += g * (x.weight - w0);
            den += g * g;
          }
          if (den <= 0) continue;
          const f = num / den;
          let sse = 0;
          for (const x of win) {
            const e = x.weight - w0 - f * shape(x.t);
            sse += e * e;
          }
          if (sse < best.sse) best = { d, tau, f, sse };
        }
      }
      const rms = Math.sqrt(best.sse / win.length);
      if (best.f > 0.5 && rms < 1.5) {
        out.delay.push(round2(best.d));
        out.flowLag.push(round2(best.tau));
        out.maxFlow.push(round2(best.f));
      }
    } else if (_kind === 'water' && st.kind === 'close') {
      // the cup stops filling `delay` after the cue: fit the bend
      const win = w.filter((x) => x.t >= st.at - 1.5 && x.t <= st.until);
      if (win.length < 15) continue;
      const before = win.filter((x) => x.t <= st.at);
      if (before.length < 5) continue;
      const fit = line(before);
      if (!(fit.slope > 1)) continue;
      let best = { d: 0, tau: 0.3, sse: Infinity };
      for (let d = 0; d <= 3.0001; d += 0.05) {
        for (let tau = 0.05; tau <= 2.0001; tau += 0.05) {
          let sse = 0;
          for (const x of win) {
            const tc = st.at + d;
            const m =
              x.t <= tc
                ? fit.at(x.t)
                : fit.at(tc) +
                  fit.slope * tau * (1 - Math.exp(-(x.t - tc) / tau));
            const e = x.weight - m;
            sse += e * e;
          }
          if (sse < best.sse) best = { d, tau, sse };
        }
      }
      if (Math.sqrt(best.sse / win.length) < 1.5) {
        out.delay.push(round2(best.d));
      }
    } else if (_kind === 'blind' && st.kind === 'open') {
      const win = p.filter((x) => x.t >= st.at - 0.5 && x.t <= st.until);
      if (win.length < 10) continue;
      const p0 = median(
        p
          .filter((x) => x.t >= st.at - 1 && x.t <= st.at)
          .map((x) => x.pressure),
      );
      const plateau = median(
        win.filter((x) => x.t >= st.until - 2).map((x) => x.pressure),
      );
      if (!Number.isFinite(plateau) || plateau - (p0 || 0) < 3) continue;
      out.maxPressure.push(round2(plateau));
      // the pressure starts to rise: 0.5 bar above where it was
      const rise = win.find((x) => x.t > st.at && x.pressure > (p0 || 0) + 0.5);
      if (rise) out.delay.push(round2(Math.max(0, rise.t - st.at)));
    } else if (_kind === 'blind' && st.kind === 'close') {
      const fall = decentPressureFallAt(p, st.at);
      if (fall !== undefined && fall <= st.until) {
        out.delay.push(round2(Math.max(0, fall - st.at)));
      }
    }
  }
  return out;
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

/**
 * A calibration run's openings and closings from its recorded readings:
 * each step's start (when the app cued it) until the next one; the last
 * until the readings end. The first step (getting ready) is not one.
 */
export function decentCalibrationSteps(
  _profile: { steps: { flow: number }[] },
  _samples: { t: number; step: number }[],
): IDecentCalibrationStep[] {
  const steps: IDecentCalibrationStep[] = [];
  let last = -1;
  for (const x of _samples ?? []) {
    if (x.step === last || x.step < 0) continue;
    if (steps.length) steps[steps.length - 1].until = x.t;
    last = x.step;
    const s = _profile.steps[x.step];
    if (x.step > 0 && s) {
      steps.push({ at: x.t, until: x.t, kind: s.flow > 0 ? 'open' : 'close' });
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

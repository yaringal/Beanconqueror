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
  let best = { delay: 0, tau: 0.65, sse: Infinity };
  for (let delay = 0; delay <= 4.0001; delay += 0.05) {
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

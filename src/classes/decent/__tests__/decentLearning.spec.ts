import { decentCalibrationProfile } from '../decentCalibration';
import {
  decentCalibrationSteps,
  decentLearnCalibration,
} from '../decentLearning';
import { decentLearnedMedian, decentLearnStop } from '../decentLearning';
import {
  decentEffectiveMachine,
  normaliseDecentMachine,
} from '../decentMachine';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentShotModel } from '../decentShotModel';
import { DFlow } from '../dFlow';

/** a pour at `flow` g/s, the ding at `ding`, shut `delay` s later, venting `tau` */
function stopCurve(
  flow: number,
  ding: number,
  delay: number,
  tau: number,
  noise = 0.1,
) {
  let r = 7;
  const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * noise;
  const tc = ding + delay;
  const out = [];
  for (let t = 0; t < ding + 12; t += 0.1) {
    const w =
      t <= 10
        ? 0
        : t <= tc
          ? flow * (t - 10)
          : flow * (tc - 10) + flow * tau * (1 - Math.exp(-(t - tc) / tau));
    out.push({ t, weight: Math.round((w + rnd()) * 10) / 10 });
  }
  return out;
}

describe('decentLearnStop', () => {
  it('recovers the delay and the venting from the weight', () => {
    for (const [delay, tau] of [
      [0.4, 0.6],
      [1.2, 0.7],
      [2.0, 1.6],
    ]) {
      const l = decentLearnStop(stopCurve(1.8, 30, delay, tau), 30);
      expect(Math.abs(l.delay - delay)).toBeLessThan(0.2);
      expect(Math.abs(l.tau - tau)).toBeLessThan(0.2);
      expect(Math.abs(l.overshoot - 1.8 * (delay + tau))).toBeLessThan(0.4);
    }
  });

  it('says nothing about a trickle, or a stop the curve cannot explain', () => {
    expect(decentLearnStop(stopCurve(0.3, 30, 1, 0.7), 30)).toBeUndefined();
    // the flow picks up again after the ding (a top-up): no fit
    const topUp = stopCurve(1.8, 30, 1, 0.7).map((x) =>
      x.t > 35 ? { ...x, weight: x.weight + (x.t - 35) * 2 } : x,
    );
    expect(decentLearnStop(topUp, 30)).toBeUndefined();
  });

  it('keeps the median of the last shots', () => {
    expect(decentLearnedMedian([1, 9, 2]).value).toBe(2);
    expect(
      decentLearnedMedian([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]).values.length,
    ).toBe(8);
  });
});

describe('learned stops on the machine', () => {
  const base = normaliseDecentMachine(undefined, undefined);

  it('are used from the first shot (halfway), then the median; can be switched off', () => {
    const one = decentEffectiveMachine({
      ...base,
      learned: { delay: [2], ventTau: [1.5] },
    });
    expect(one.actuationDelay).toBeCloseTo((2 + base.actuationDelay) / 2, 5);
    const two = decentEffectiveMachine({
      ...base,
      learned: { delay: [1.8, 2.2], ventTau: [1.4, 1.6] },
    });
    expect(two.actuationDelay).toBeCloseTo(2, 5);
    expect(DecentShotModel.ventTau(two)).toBeCloseTo(1.5, 5);
    // the stop lead follows: the ding comes earlier
    expect(DecentShotModel.stopLead(two)).toBeGreaterThan(
      DecentShotModel.stopLead(base),
    );
    const off = decentEffectiveMachine({
      ...base,
      useLearned: false,
      learned: { delay: [1.8, 2.2], ventTau: [1.4, 1.6] },
    });
    expect(off.actuationDelay).toBe(base.actuationDelay);
  });

  it('a real shot (scale) learns its stop: a person 1 s late, venting 0.9 s', () => {
    let now = 0;
    const session = new DecentProfileLiveSession(
      DFlow.presetProfile('balanced'),
      {
        machine: normaliseDecentMachine(
          { preset: 'lelit_bianca' } as any,
          undefined,
        ),
        getElapsedSeconds: () => now,
      },
    );
    const internal = session as unknown as { tick: () => void };
    session.setSensorAvailability({
      weight: true,
      flow: true,
      pressure: false,
    });
    session.tracker.start(0);
    let weight = 0;
    let ding: number = undefined;
    for (; now < 90; now = Math.round((now + 0.1) * 10) / 10) {
      // drops from 8 s at 1.6 g/s; after the ding the person shuts 1 s late
      let flow = now > 8 ? 1.6 : 0;
      if (ding !== undefined) {
        const tc = ding + 1;
        flow = now <= tc ? 1.6 : 1.6 * Math.exp(-(now - tc) / 0.9);
      }
      weight += flow * 0.1;
      session.pushScale(Math.round(weight * 10) / 10, flow);
      internal.tick();
      if (ding === undefined && session.tracker.isFinished()) {
        ding = now;
      }
      if (ding !== undefined && now > ding + 8) break;
    }
    const l = session.learnStop();
    expect(l).toBeDefined();
    expect(Math.abs(l.delay - 1)).toBeLessThan(0.3);
    expect(Math.abs(l.tau - 0.9)).toBeLessThan(0.3);
    session.destroy();
  });
});

describe('decentLearnCalibration', () => {
  // cues at 4 (open), 9 (close), 14 (open), 19 (close); person 0.5 s late;
  // full flow 9 g/s following with a 0.8 s lag; the cup stops 0.2 s after
  function waterRun(_delay: number, _lag: number, _flow: number) {
    const cues = [
      { at: 4, open: true },
      { at: 9, open: false },
      { at: 14, open: true },
      { at: 19, open: false },
    ];
    const samples: { t: number; step: number; weight: number }[] = [];
    let w = 0;
    let f = 0;
    for (let t = 0; t <= 26; t = Math.round((t + 0.1) * 10) / 10) {
      let target = 0;
      for (const c of cues) if (t >= c.at + _delay) target = c.open ? _flow : 0;
      const lag = target > f ? _lag : 0.2;
      f += (target - f) * (1 - Math.exp(-0.1 / lag));
      w += f * 0.1;
      const step = t < 4 ? 0 : t < 9 ? 1 : t < 14 ? 2 : t < 19 ? 3 : 4;
      samples.push({ t, step, weight: Math.round(w * 10) / 10 });
    }
    return samples;
  }

  it('water: the full flow, its lag and the reaction time', () => {
    const profile = decentCalibrationProfile('water');
    const samples = waterRun(0.5, 0.8, 9);
    const steps = decentCalibrationSteps(profile, samples);
    expect(steps.map((s) => s.kind)).toEqual([
      'open',
      'close',
      'open',
      'close',
    ]);
    const r = decentLearnCalibration('water', steps, samples, []);
    expect(r.maxFlow.length).toBe(2);
    for (const f of r.maxFlow) expect(Math.abs(f - 9)).toBeLessThan(0.6);
    for (const l of r.flowLag) expect(Math.abs(l - 0.8)).toBeLessThan(0.25);
    expect(r.delay.length).toBe(4);
    for (const d of r.delay) expect(Math.abs(d - 0.5)).toBeLessThan(0.3);
  });

  it('blind basket: the pump pressure and the reaction time', () => {
    const profile = decentCalibrationProfile('blind');
    // cues at 4 / 14 / 19 / 29; pressure to 9.5 bar, falling when closed
    const samples: { t: number; step: number; pressure: number }[] = [];
    let p = 0;
    const cues = [
      { at: 4, open: true },
      { at: 14, open: false },
      { at: 19, open: true },
      { at: 29, open: false },
    ];
    for (let t = 0; t <= 36; t = Math.round((t + 0.1) * 10) / 10) {
      let target = 0;
      for (const c of cues) if (t >= c.at + 0.6) target = c.open ? 9.5 : 0;
      p += (target - p) * (1 - Math.exp(-0.1 / (target > p ? 1.2 : 0.5)));
      const step = t < 4 ? 0 : t < 14 ? 1 : t < 19 ? 2 : t < 29 ? 3 : 4;
      samples.push({ t, step, pressure: Math.round(p * 10) / 10 });
    }
    const r = decentLearnCalibration(
      'blind',
      decentCalibrationSteps(profile, samples),
      [],
      samples,
    );
    expect(r.maxPressure.length).toBe(2);
    for (const x of r.maxPressure) expect(Math.abs(x - 9.5)).toBeLessThan(0.3);
    expect(r.delay.length).toBe(4);
    for (const d of r.delay) expect(Math.abs(d - 0.6)).toBeLessThan(0.4);
  });

  it('the calibration profile cues only on each change, no warning ding', () => {
    const p = decentCalibrationProfile('water');
    expect(p.calibration).toBe('water');
    expect(p.steps.map((s) => s.flow > 0)).toEqual([
      false,
      true,
      false,
      true,
      false,
    ]);
  });
});

describe('calibration run on the brew screen', () => {
  it('dings on every opening and closing, with no warning ding', () => {
    let now = 0;
    const cues: string[] = [];
    const session = new DecentProfileLiveSession(
      decentCalibrationProfile('water'),
      {
        machine: normaliseDecentMachine(
          { preset: 'lelit_bianca' } as any,
          undefined,
        ),
        simulate: true,
        getElapsedSeconds: () => now,
        onCue: (c) => cues.push(c.kind),
      },
    );
    const internal = session as unknown as { tick: () => void };
    session.tracker.start(0);
    for (; now <= 40; now = Math.round((now + 0.1) * 10) / 10) {
      internal.tick();
    }
    expect(session.tracker.isFinished()).toBeTrue();
    expect(cues.filter((c) => c === 'upcoming').length).toBe(0);
    // the start, then open, close, open, close
    expect(cues.filter((c) => c === 'now').length).toBe(5);
    session.destroy();
  });
});

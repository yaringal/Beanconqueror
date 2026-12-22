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

  it('are used from two shots on, and can be switched off', () => {
    const one = decentEffectiveMachine({
      ...base,
      learnedStops: { delay: [2], tau: [1.5] },
    });
    expect(one.actuationDelay).toBe(base.actuationDelay);
    const two = decentEffectiveMachine({
      ...base,
      learnedStops: { delay: [1.8, 2.2], tau: [1.4, 1.6] },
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
      learnedStops: { delay: [1.8, 2.2], tau: [1.4, 1.6] },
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

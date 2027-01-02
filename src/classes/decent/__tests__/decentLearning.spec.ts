import { Graph } from '../../graph/graph';
import { BUILT_IN_DECENT_CLEANING } from '../builtInDecentProfiles';
import { decentCalibrationProfile } from '../decentCalibration';
import { flashDecentCue } from '../decentDing';
import {
  decentCalibrationSteps,
  decentCalibrationSummary,
  decentLearnCalibration,
  decentLearnedMedian,
  decentLearnStop,
} from '../decentLearning';
import {
  decentAddLearning,
  decentEffectiveMachine,
  decentForgetBrew,
  decentForgetKeys,
  decentPourPosition,
  normaliseDecentMachine,
} from '../decentMachine';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentProfileParser } from '../decentProfileParser';
import { DecentShotModel } from '../decentShotModel';
import { describeDecentStepAction } from '../decentStepText';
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
  it('water: the flow at each position, both lags and the reaction time', () => {
    const profile = decentCalibrationProfile('water');
    // the machine: position → flow (g/s); person 0.5 s late; opening lag
    // 0.8 s, closing 0.3 s; the pump starts at once
    const flowAt = (_at: number) =>
      _at < 0 ? 0 : { 0: 1.5, 0.25: 2.5, 0.5: 4, 0.75: 6, 1: 9 }[_at];
    const starts: number[] = [];
    let acc = 0;
    for (const st of profile.steps) {
      starts.push(acc);
      acc += st.seconds;
    }
    const samples: { t: number; step: number; weight: number }[] = [];
    let w = 0;
    let f = 0;
    for (let t = 0; t <= acc + 3; t = Math.round((t + 0.1) * 10) / 10) {
      let step = 0;
      for (let k = 0; k < starts.length; k++) if (t >= starts[k]) step = k;
      // what the hand has done by now: the last cue at least 0.5 s ago
      let target = 0;
      for (let k = 0; k < starts.length; k++) {
        if (t >= starts[k] + 0.5) {
          target = flowAt(profile.steps[k].calibrationAt);
        }
      }
      const lag = target > f ? 0.8 : 0.3;
      f += (target - f) * (1 - Math.exp(-0.1 / lag));
      w += f * 0.1;
      samples.push({ t, step, weight: Math.round(w * 10) / 10 });
    }
    const r = decentLearnCalibration(
      'water',
      decentCalibrationSteps(profile, samples),
      samples,
      [],
    );
    const near = (_v: number[], _x: number, _tol: number) => {
      expect(_v?.length).toBeGreaterThan(0);
      for (const v of _v) expect(Math.abs(v - _x)).toBeLessThan(_tol);
    };
    near(r.maxFlow, 9, 0.5);
    near(r.pos50, 4, 0.4);
    near(r.pos25, 2.5, 0.4);
    near(r.pos75, 6, 0.4);
    near(r.minFlow, 1.5, 0.4);
    near(r.delay, 0.5, 0.3);
    near(r.flowLag, 0.8, 0.3);
    near(r.flowCutLag, 0.3, 0.2);
  });

  it('blind basket: pump pressure, the group’s water and air, venting', () => {
    const profile = decentCalibrationProfile('blind');
    // person 0.5 s late; full flow 9 g/s; 12 ml to fill, 15 ml of air;
    // pump to 9.5 bar; venting 0.4 s
    const starts: number[] = [];
    let acc = 0;
    for (const st of profile.steps) {
      starts.push(acc);
      acc += st.seconds;
    }
    const samples: { t: number; step: number; pressure: number }[] = [];
    let water = 0;
    let p = 0;
    for (let t = 0; t <= acc; t = Math.round((t + 0.1) * 10) / 10) {
      let step = 0;
      for (let k = 0; k < starts.length; k++) if (t >= starts[k]) step = k;
      let on = false;
      let flow = 0;
      for (let k = 0; k < starts.length; k++) {
        if (t >= starts[k] + 0.5) {
          const at = profile.steps[k].calibrationAt;
          on = at >= 0;
          flow = at === 1 ? 9 : at === 0.5 ? 4 : 0;
        }
      }
      if (on) {
        water += flow * 0.1;
        const x = water - 12;
        p = x <= 0 ? 0 : Math.min(9.5, 15 / (15 - Math.min(x, 14.9)) - 1);
        if (p >= 9.5) water = 12 + 15 * (1 - 1 / 10.5);
      } else {
        p *= Math.exp(-0.1 / 0.4);
        // venting lets out the compressed water, the basket stays full
        water = Math.min(water, 12);
      }
      samples.push({ t, step, pressure: Math.round(p * 10) / 10 });
    }
    const r = decentLearnCalibration(
      'blind',
      decentCalibrationSteps(profile, samples),
      [],
      samples,
      { delay: 0.5, maxFlow: 9 },
    );
    expect(r.maxPressure.length).toBe(2);
    for (const x of r.maxPressure) expect(Math.abs(x - 9.5)).toBeLessThan(0.3);
    expect(Math.abs(r.deadVolume[0] - 12)).toBeLessThan(2.5);
    expect(Math.abs(r.airVolume[0] - 15)).toBeLessThan(4);
    for (const v of r.groupVent) expect(Math.abs(v - 0.4)).toBeLessThan(0.25);
    for (const d of r.delay) expect(Math.abs(d - 0.5)).toBeLessThan(0.4);
  });

  it('each calibration step says what to do, and the first says no coffee', () => {
    const p = decentCalibrationProfile('water');
    expect(p.calibration).toBe('water');
    expect(p.steps[0].say).toContain('No coffee');
    expect(p.steps.every((s) => !!s.say)).toBeTrue();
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
    for (; now <= 70; now = Math.round((now + 0.1) * 10) / 10) {
      internal.tick();
    }
    expect(session.tracker.isFinished()).toBeTrue();
    expect(cues.filter((c) => c === 'upcoming').length).toBe(0);
    // one at the start of each step (the first: get ready)
    expect(cues.filter((c) => c === 'now').length).toBe(
      decentCalibrationProfile('water').steps.length,
    );
    session.destroy();
  });
});

describe('decentCalibrationSummary', () => {
  it('lists each measured value with its range, and what was left out', () => {
    const text = decentCalibrationSummary({
      delay: [0.4, 0.6, 0.9],
      maxFlow: [9],
      skipped: [1],
    });
    expect(text).toContain('reaction time 0.6 s (0.4–0.9, 3)');
    expect(text).toContain('fully open 9.0 g/s');
    expect(text).toContain('1 left out');
    expect(decentCalibrationSummary({})).toContain('Measured nothing');
  });
});

describe('calibration and cleaning in lists', () => {
  it('come after the coffee profiles, however new', () => {
    const g = (name: string, t: number, type = 'espresso') => {
      const x = new Graph();
      x.name = name;
      x.config.unix_timestamp = t;
      x.decent_profile = { beverage_type: type } as any;
      return x;
    };
    const list = [
      g('* Calibrate (flow)', 9, 'calibrate'),
      g('* Cleaning', 9, 'cleaning'),
      g('* D-Flow', 1),
      g('mine', 5),
    ];
    expect(list.sort(Graph.newestFirst).map((x) => x.name)).toEqual([
      'mine',
      '* D-Flow',
      '* Calibrate (flow)',
      '* Cleaning',
    ]);
  });
});

describe('calibrations in lists', () => {
  it('come in the order they are run, whichever was added last', () => {
    const g = (id: string, t: number) => {
      const x = new Graph();
      x.name = id;
      x.config.unix_timestamp = t;
      x.decent_profile = { beverage_type: 'calibrate', builtin_id: id } as any;
      return x;
    };
    const clean = new Graph();
    clean.name = 'clean';
    clean.config.unix_timestamp = 9;
    clean.decent_profile = { beverage_type: 'cleaning' } as any;
    const list = [
      g('calibrate-puck', 9),
      clean,
      g('calibrate-blind', 1),
      g('calibrate-water', 1),
    ];
    expect(list.sort(Graph.newestFirst).map((x) => x.name)).toEqual([
      'calibrate-water',
      'calibrate-blind',
      'calibrate-puck',
      'clean',
    ]);
  });

  it('say where to set the paddle before the pump goes on', () => {
    for (const kind of ['water', 'blind', 'puck'] as const) {
      const p = decentCalibrationProfile(kind);
      expect(p.steps[0].say).toMatch(/Paddle .*, pump off/);
      expect(p.steps[1].say).toContain('stays');
    }
  });
});

describe('the cleaning built-in', () => {
  it('tells an E61 what to do at each step: lever up, lever down', () => {
    const entry = BUILT_IN_DECENT_CLEANING.find(
      (e) => e.id === 'decent-cleaning-flush-x5',
    );
    const profile = DecentProfileParser.parseText(entry.tcl);
    expect(profile.beverage_type).toBe('cleaning');
    expect(profile.steps.length).toBeGreaterThan(5);
    expect(entry.says.pressure).toContain('lift the lever');
  });
});

describe('calibration chart', () => {
  it('draws only what is measured: no predicted coffee curves or targets', () => {
    const session = new DecentProfileLiveSession(
      decentCalibrationProfile('water'),
      {
        machine: normaliseDecentMachine(undefined, undefined),
        getElapsedSeconds: () => 0,
      },
    );
    const names = session.getPlotTraces().map((t) => t.name);
    expect(names).toContain('Weight');
    expect(names.some((n) => /Expected|target/i.test(n ?? ''))).toBeFalse();
    session.destroy();
  });
});

describe('calibration step texts', () => {
  it('say what the step asks, not what its chart flow would mean', () => {
    const t = { instant: (k: string) => k } as any;
    const p = decentCalibrationProfile('water');
    const threeQ = p.steps.find((s) => s.calibrationAt === 0.75);
    expect(describeDecentStepAction(t, threeQ)).toBe('Paddle to ¾ open');
    const off = p.steps[p.steps.length - 1];
    expect(describeDecentStepAction(t, off)).toBe('Lower the lever');
  });
});

describe('flashDecentCue', () => {
  it('glows the screen edges, then clears itself', (done) => {
    const before = document.body.children.length;
    flashDecentCue(2);
    expect(document.body.children.length).toBe(before + 1);
    setTimeout(() => {
      expect(document.body.children.length).toBe(before);
      done();
    }, 2100);
  });
});

describe('learning from saved brews only', () => {
  it('a brew adds its measurements; deleting it takes them back out', () => {
    const m = normaliseDecentMachine(undefined, undefined);
    decentAddLearning(m, 'a', { delay: [1.0, 1.1], maxFlow: [6] });
    decentAddLearning(m, 'b', { delay: [3.5], ventTau: [0.2] });
    expect(m.learned.delay).toEqual([1.0, 1.1, 3.5]);
    // the bad shot 'b' deleted
    expect(decentForgetBrew(m, 'b')).toBeTrue();
    expect(m.learned.delay).toEqual([1.0, 1.1]);
    expect(m.learned.ventTau).toBeUndefined();
    expect(m.learned.maxFlow).toEqual([6]);
    expect(m.learnedBy.b).toBeUndefined();
    // an unknown brew changes nothing
    expect(decentForgetBrew(m, 'zzz')).toBeFalse();
  });
});

describe('decentLearnCalibration: a group that vents faster than the sensor reads', () => {
  it('estimates a short vent from the readings around the fall', () => {
    // 10 bar, the pump off at 10 s; readings every 0.15 s; true tau 0.08 s
    const p: { t: number; pressure: number }[] = [];
    for (let t = 0; t <= 14; t = Math.round((t + 0.15) * 1000) / 1000) {
      const off = 10 + 0.7;
      p.push({
        t,
        pressure: t < off ? 10 : 0.04 + 9.96 * Math.exp(-(t - off) / 0.08),
      });
    }
    const r = decentLearnCalibration(
      'blind',
      [{ at: 10, until: 14, from: 1, to: -1 }],
      [],
      p,
    );
    expect(r.groupVent?.length).toBe(1);
    expect(r.groupVent[0]).toBeLessThan(0.15);
  });
});

describe('the shot fill, learned from saved brews', () => {
  it('is used once saved, and forgotten with its brew', () => {
    const m = normaliseDecentMachine(undefined, 'lelit_bianca');
    m.learnedFillVolume = 16.2; // an older measurement: the base
    expect(decentAddLearning(m, 'shot1', { fillVolume: [12] })).toBeTrue();
    expect(decentEffectiveMachine(m).learnedFillVolume).toBeCloseTo(14.1, 1);
    expect(decentForgetBrew(m, 'shot1')).toBeTrue();
    expect(decentEffectiveMachine(m).learnedFillVolume).toBe(16.2);
  });

  it('shots do not use the blind basket air', () => {
    const m = normaliseDecentMachine(undefined, 'lelit_bianca');
    decentAddLearning(m, 'cal', { airVolume: [30] });
    const model = new DecentShotModel(decentEffectiveMachine(m), undefined);
    expect(model.air).toBe(DecentShotModel.AIR_VOLUME);
  });
});

describe('the puck calibration', () => {
  /**
   * The run as recorded: its pour holds each position; the puck loosens
   * over the pour (its resistance falls), the paddle passes
   * q = F·((10 − p)/10)^n and the puck takes p = R·q.
   */
  const run = (_n: number, _lateHalf = 1, _drift = false) => {
    const profile = decentCalibrationProfile('puck');
    const free: Record<number, number> = {
      0.25: 2,
      0.5: 2.9,
      0.75: 4.2,
      1: 6.2,
    };
    const samples: {
      t: number;
      step: number;
      weight: number;
      pressure: number;
    }[] = [];
    let t = 0;
    let w = 0;
    let half = 0;
    let hold = -1;
    profile.steps.forEach((st, i) => {
      const dur = st.calibrationMeasure ? st.seconds : 3;
      const at = st.calibrationAt;
      if (st.calibrationMeasure) hold++;
      if (st.calibrationMeasure && at === 0.5) half++;
      for (let k = 0; k < dur * 10; k++, t = Math.round((t + 0.1) * 10) / 10) {
        let q = 0;
        let p = 0;
        if (st.calibrationMeasure) {
          // the puck loosens from hold to hold: 3 down to 1.5 bar per g/s
          // (one hold still settling, if asked: its flow climbing to the end)
          const r = 3 - 0.25 * hold;
          // solve q = F((10 − R q)/10)^n by bisection
          let lo = 0;
          let hi = free[at];
          for (let j = 0; j < 40; j++) {
            const m = (lo + hi) / 2;
            const f = free[at] * Math.pow(Math.max(0, (10 - r * m) / 10), _n);
            if (f > m) lo = m;
            else hi = m;
          }
          q = lo * (half === 2 && at === 0.5 ? _lateHalf : 1);
          p = r * lo;
          if (_drift && hold === 1) {
            // still climbing at the end: the flow and the pressure
            const f = 0.5 + (0.5 * k) / (dur * 10);
            q *= f;
            p *= f;
          }
        }
        w += q * 0.1;
        samples.push({ t, step: i, weight: w, pressure: p });
      }
    });
    return decentLearnCalibration(
      'puck',
      decentCalibrationSteps(profile, samples),
      samples.map((x) => ({ t: x.t, weight: x.weight })),
      samples,
      {
        delay: 0.9,
        maxFlow: 6.2,
        positions: Object.entries(free).map(([at, flow]) => ({
          at: +at,
          flow,
        })),
        maxPressure: 10,
      },
    );
  };

  it('fits one curve for the paddle with the puck behind it', () => {
    const r = run(0.6);
    expect(Math.abs(r.valveExp[0] - 0.6)).toBeLessThan(0.05);
    expect(r.valveRms[0]).toBeLessThan(0.05);
    // ½ twice, on a tighter and a looser puck: on the same curve
    expect(r.valveRepeat[0]).toBeLessThan(0.05);
  });

  it('leaves out a hold that had not settled', () => {
    const r = run(0.6, 1, true);
    expect(r.skipped?.length).toBe(1);
    expect(Math.abs(r.valveExp[0] - 0.6)).toBeLessThan(0.05);
  });

  it('shows when the same position comes out differently on a looser puck', () => {
    const r = run(0.6, 1.3);
    expect(r.valveRepeat[0]).toBeGreaterThan(0.3);
  });

  it('is a shot: says so, needs both sensors, ends its fill and soak early', () => {
    const p = decentCalibrationProfile('puck');
    expect(p.calibration).toBe('puck');
    expect(p.steps[0].say).toContain('15 g');
    expect(p.steps[1].exit?.type).toBe('pressure');
    expect(p.steps[2].weight).toBeGreaterThan(0);
    expect(p.steps.filter((s) => s.calibrationMeasure).length).toBe(7);
    expect(
      p.steps.every((s) => !s.calibrationMeasure || s.seconds >= 8),
    ).toBeTrue();
  });
});

describe('forgetting one learned value', () => {
  it('takes out that value only, from every brew that measured it', () => {
    const m = normaliseDecentMachine(undefined, 'PORTAFILTER' as any);
    decentAddLearning(m, 'water', {
      delay: [0.7],
      pos25: [2.0],
      pos75: [4.2],
      pos50: [2.9],
    });
    decentAddLearning(m, 'water2', { pos25: [1.9], pos50: [2.8] });
    decentAddLearning(m, 'shot', {
      preHoldTold: [0.25],
      preHoldOutcome: [1],
      fillVolume: [22],
    });
    expect(decentForgetKeys(m, ['pos25', 'pos75'])).toBeTrue();
    expect(m.learned.pos25).toBeUndefined();
    expect(m.learned.pos75).toBeUndefined();
    expect(m.learned.pos50).toEqual([2.9, 2.8]);
    expect(m.learned.delay).toEqual([0.7]);
    expect(m.learnedBy.water.pos25).toBeUndefined();
    expect(m.learnedBy.water.pos50).toEqual([2.9]);
    expect(m.learnedBy.water2).toEqual({ pos50: [2.8] });
    // the pre-infusion history: both its lists
    expect(decentForgetKeys(m, ['preHoldTold', 'preHoldOutcome'])).toBeTrue();
    expect(m.learned.preHoldTold).toBeUndefined();
    expect(m.learnedBy.shot).toEqual({ fillVolume: [22] });
  });
});

// Where a pour by hand starts (2 Jan puck calibration: exponent 0.47; the
// flow calibration ¼ 1.6, ½ 3.1, ¾ 4.5, fully open 6.1 g/s; pump 10 bar)
describe('pour position', () => {
  const machine: any = {
    control: 'manual',
    maxFlow: 6.1,
    maxPressure: 10,
    learnedValveExp: 0.47,
    positions: [
      { label: 'closed', flow: 0, at: 0 },
      { label: '¼ open', flow: 1.6, at: 0.25 },
      { label: '½ open', flow: 3.1, at: 0.5 },
      { label: '¾ open', flow: 4.5, at: 0.75 },
      { label: 'fully open', flow: 6.1, at: 1 },
    ],
  };
  const pour = { pump: 'flow', flow: 2.5, limiter: { value: 7 } };

  it('is the position that passes the flow at the pressure it takes', () => {
    // 2.7 bar per g/s: 2.5 g/s takes 6.75 bar – ½ passes only 1.8 there
    expect(decentPourPosition(machine, pour, 2.7)).toBe(0.75);
    // a looser puck, 1.5 bar per g/s: 3.75 bar – ½ passes 2.5 there
    expect(decentPourPosition(machine, pour, 1.5)).toBe(0.5);
  });

  it('holds the limit when the flow would need more', () => {
    // 4 bar per g/s: 2.5 g/s would take 10 bar; at 7 the puck takes 1.75
    expect(decentPourPosition(machine, pour, 4)).toBe(0.5);
  });

  it('says nothing before the puck is measured, or for a pressure step', () => {
    expect(decentPourPosition(machine, pour, undefined)).toBeUndefined();
    expect(
      decentPourPosition(machine, { pump: 'pressure', flow: 2.5 }, 2),
    ).toBeUndefined();
    expect(
      decentPourPosition({ ...machine, control: 'auto' }, pour, 2),
    ).toBeUndefined();
  });
});

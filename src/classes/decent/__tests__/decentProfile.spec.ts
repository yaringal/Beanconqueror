import { IDecentProfile } from '../decentProfile';
import { DecentProfileParser, TclList } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
import { DFlow } from '../dFlow';
import {
  AFLOW_MEDIUM_TCL,
  BLOOMING_TCL,
  DEFAULT_2A_TCL,
  DFLOW_DEFAULT_TCL,
  DFLOW_LA_PAVONI_TCL,
  FLOW_2B_TCL,
} from './decentProfileFixtures';

function feed(
  tracker: DecentProfileTracker,
  from: number,
  to: number,
  sample: (t: number) => { pressure?: number; flow?: number; weight?: number },
  dt = 0.1,
) {
  let state = tracker.getState();
  for (let t = from; t <= to + 1e-9; t += dt) {
    state = tracker.update(Math.round(t * 1000) / 1000, sample(t));
  }
  return state;
}

describe('TclList', () => {
  it('parses nested braces, quotes and bare words', () => {
    expect(TclList.parse('a {b {c d}} "e f" g\\ h')).toEqual([
      'a',
      'b {c d}',
      'e f',
      'g h',
    ]);
    expect(TclList.toDict('name {flat flow} seconds 20.0')).toEqual({
      name: 'flat flow',
      seconds: '20.0',
    });
  });
});

describe('DecentProfileParser', () => {
  it('parses a D-Flow profile and recognises the family', () => {
    const p = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    expect(p.family).toBe('D-Flow');
    expect(p.steps.map((s) => s.name)).toEqual([
      'Filling',
      'Infusing',
      'Pouring',
    ]);
    expect(p.steps[0].pump).toBe('pressure');
    expect(p.steps[0].exit).toEqual({
      type: 'pressure',
      condition: 'over',
      value: 1.5,
    });
    // exit_if 0 on infusing -> no exit, but weight & time limits
    expect(p.steps[1].exit).toBeUndefined();
    expect(p.steps[1].weight).toBe(4);
    expect(p.steps[1].seconds).toBe(60);
    expect(p.steps[2].pump).toBe('flow');
    expect(p.steps[2].flow).toBe(1.7);
    expect(p.steps[2].limiter.value).toBe(8.5);
    expect(p.target_weight).toBe(50);
    expect(p.target_volume_count_start).toBe(2);
  });

  it('parses the D-Flow La Pavoni preset', () => {
    const p = DecentProfileParser.parseText(DFLOW_LA_PAVONI_TCL);
    expect(p.family).toBe('D-Flow');
    expect(p.steps[1].weight).toBe(0.2);
    expect(p.steps[2].limiter.value).toBe(9);
    expect(p.steps[2].flow).toBe(2.4);
  });

  it('expands a simple pressure profile (settings_2a) like de1app', () => {
    const p = DecentProfileParser.parseText(DEFAULT_2A_TCL);
    expect(p.type).toBe('pressure');
    expect(p.steps.map((s) => [s.name, s.seconds])).toEqual([
      ['preinfusion temp boost', 2],
      ['preinfusion', 18],
      ['forced rise', 3],
      ['rise and hold', 1],
      ['forced rise', 3],
      ['decline', 32],
    ]);
    expect(p.target_volume_count_start).toBe(4);
    expect(p.steps[0].exit.value).toBe(4);
    expect(p.steps[5].transition).toBe('smooth');
    expect(p.steps[5].pressure).toBe(6);
    expect(p.target_weight).toBe(36);
  });

  it('expands a simple flow profile (settings_2b) like de1app', () => {
    const p = DecentProfileParser.parseText(FLOW_2B_TCL);
    expect(p.type).toBe('flow');
    expect(p.steps.map((s) => [s.name, s.seconds])).toEqual([
      ['preinfusion boost', 2],
      ['preinfusion', 18],
      ['hold', 30],
      ['decline', 0],
    ]);
    expect(p.steps[2].flow).toBe(2);
    expect(p.steps[2].limiter.value).toBe(8.6);
    expect(p.steps[0].exit.value).toBe(5);
  });

  it('parses A-Flow including disabled (0 s) steps and limiters', () => {
    const p = DecentProfileParser.parseText(AFLOW_MEDIUM_TCL);
    expect(p.family).toBe('A-Flow');
    expect(p.steps.length).toBe(6);
    expect(p.steps[1].weight).toBe(3.6);
    expect(p.steps[1].limiter.value).toBe(1);
    expect(p.steps[2].exit).toEqual({
      type: 'flow',
      condition: 'over',
      value: 2,
    });
    expect(p.steps[3].seconds).toBe(0);
    expect(p.steps[3].exit.condition).toBe('under');
  });

  it('only honours exit conditions with exit_if 1', () => {
    const p = DecentProfileParser.parseText(BLOOMING_TCL);
    expect(p.steps[0].exit).toBeUndefined();
    expect(p.steps[1].exit.value).toBe(4);
  });

  it('parses de1app v2 JSON with string numbers and wrapped profiles', () => {
    const v2 = {
      title: 'D-Flow / Q',
      steps: [
        {
          name: 'Filling',
          pump: 'pressure',
          transition: 'fast',
          pressure: '6.00',
          flow: '8.00',
          seconds: '25.00',
          volume: '60',
          weight: '0.00',
          exit: { type: 'pressure', condition: 'over', value: '3.00' },
          limiter: { value: '0', range: '0.2' },
        },
        {
          name: 'Infusing',
          pump: 'pressure',
          transition: 'fast',
          pressure: '6.0',
          seconds: '1.0',
          weight: '0',
        },
        {
          name: 'Pouring',
          pump: 'flow',
          transition: 'fast',
          flow: '1.8',
          seconds: '127',
          limiter: { value: '10.0', range: '0.2' },
        },
      ],
      target_weight: '36',
      target_volume_count_start: '2',
      legacy_profile_type: 'settings_2c',
      type: 'advanced',
      version: '2',
    };
    for (const input of [v2, { profile: v2 }, { data: { profile: v2 } }]) {
      const p = DecentProfileParser.parseText(JSON.stringify(input));
      expect(p.family).toBe('D-Flow');
      expect(p.steps[0].exit.value).toBe(3);
      expect(p.steps[0].limiter).toBeUndefined();
      expect(p.steps[2].limiter.value).toBe(10);
      expect(p.target_weight).toBe(36);
    }
  });

  it('rejects things that are not Decent profiles', () => {
    expect(DecentProfileParser.parseText('')).toBeUndefined();
    expect(DecentProfileParser.parseText('{"weight":[]}')).toBeUndefined();
    expect(DecentProfileParser.parseText('hello world')).toBeUndefined();
  });
});

describe('DFlow', () => {
  let base: IDecentProfile;
  beforeEach(() => {
    base = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
  });

  it('reads the dial values', () => {
    expect(DFlow.getParams(base)).toEqual({
      infusePressure: 3,
      infuseSeconds: 60,
      infuseVolume: 100,
      infuseWeight: 4,
      pourFlow: 1.7,
      pourPressure: 8.5,
      targetWeight: 50,
    });
  });

  it('derives the filling exit pressure like the plugin', () => {
    const params = DFlow.getParams(base);
    const at = (p: number) =>
      DFlow.applyParams(base, { ...params, infusePressure: p }).steps[0].exit
        .value;
    expect(at(6)).toBe(3.6); // 6/2 + 0.6
    expect(at(3)).toBe(2.1);
    expect(at(2)).toBe(2); // < 2.8 -> same as infuse pressure
    expect(at(0.5)).toBe(1.2); // clamped to the 1.2 bar minimum
  });

  it('writes all dials into the right steps without mutating the input', () => {
    const out = DFlow.applyParams(base, {
      infusePressure: 4,
      infuseSeconds: 30,
      infuseVolume: 80,
      infuseWeight: 2.5,
      pourFlow: 2.2,
      pourPressure: 7,
      targetWeight: 40,
    });
    expect(out.steps[0].pressure).toBe(4);
    expect(out.steps[1].pressure).toBe(4);
    expect(out.steps[1].seconds).toBe(30);
    expect(out.steps[1].weight).toBe(2.5);
    expect(out.steps[2].flow).toBe(2.2);
    expect(out.steps[2].limiter.value).toBe(7);
    expect(out.target_weight).toBe(40);
    expect(base.steps[2].flow).toBe(1.7);
  });
});

describe('DecentProfileTracker', () => {
  it('follows a D-Flow shot through exit, weight and stop-at-weight', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      pressureSmoothingSeconds: 0,
      flowSmoothingSeconds: 0,
    });
    tracker.start(0);
    let state = tracker.getState(0);
    expect(state.step.name).toBe('Filling');
    expect(state.target.pressure).toBe(3);

    // pressure rises 0.25 bar/s -> passes 1.5 bar after 6 s
    state = feed(tracker, 0, 7, (t) => ({ pressure: 0.25 * t, weight: 0 }));
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('exit');
    expect(tracker.transitions[0].t).toBeCloseTo(6.1, 1);

    // first drops, cup reaches 4 g at t = 7 + 4/0.5 = 15
    state = feed(tracker, 7.1, 16, (t) => ({
      pressure: 3,
      weight: Math.max(0, (t - 7) * 0.5),
    }));
    expect(state.step.name).toBe('Pouring');
    expect(tracker.transitions[1].reason).toBe('weight');
    expect(state.target.flow).toBe(1.7);
    expect(state.target.pressureLimit).toBe(8.5);
    expect(state.target.pressure).toBeNull();

    state = feed(tracker, 16.1, 60, (t) => ({
      pressure: 8,
      flow: 1.7,
      weight: 4 + (t - 15) * 1.7,
    }));
    expect(state.finished).toBeTrue();
    expect(state.finishReason).toBe('target_weight');
    const durations = tracker.getStepDurations();
    expect(durations[0]).toBeCloseTo(6.1, 1);
    expect(durations[2]).toBeGreaterThan(25);
  });

  it('uses the shot model when the pressure sensor is missing (scale only)', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.setSensorAvailability({ weight: true, flow: true });
    tracker.start(0);
    const exitCond = tracker
      .getState(0)
      .conditions.find((c) => c.kind === 'exit');
    expect(exitCond.tracked).toBeFalse();
    expect(exitCond.estimated).toBeTrue();
    // no drops yet: filling ends at the modelled fill time, not after 25 s
    let state = feed(tracker, 0, 8, () => ({ weight: 0, flow: 0 }));
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('estimated');
    expect(tracker.transitions[0].t).toBeGreaterThan(3);
    expect(tracker.transitions[0].t).toBeLessThan(8);
    // pour starts at the measured 4 g – not at filling's own 5 g
    state = feed(tracker, 8.1, 20, (t) => ({
      weight: Math.max(0, (t - 10) * 0.6),
      flow: t > 10 ? 0.6 : 0,
    }));
    expect(state.step.name).toBe('Pouring');
    const pour = tracker.transitions[1];
    expect(pour.reason).toBe('weight');
    expect(pour.t).toBeCloseTo(10 + 4 / 0.6, 0);
  });

  it('moves on when the cup reaches the next step weight before the estimated fill ends', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.setSensorAvailability({ weight: true });
    tracker.start(0);
    // very fast puck: 4.2 g already at 2 s, long before the model expects
    // the headspace to be full
    const state = feed(tracker, 0, 2.5, (t) => ({ weight: t >= 2 ? 4.2 : 0 }));
    expect(state.step.name).toBe('Pouring');
    expect(tracker.transitions.map((x) => x.reason)).toEqual([
      'estimated',
      'weight',
    ]);
  });

  it('learns fill time, first drops and puck resistance from a shot', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      pressureSmoothingSeconds: 0,
      flowSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 30, (t) => {
      const p = t < 6 ? 0 : t < 15 ? 3 : 9;
      const flow = t < 12 ? 0 : t < 15 ? 0.5 : 1.8;
      const weight =
        t < 12 ? 0 : t < 15 ? (t - 12) * 0.5 : 1.5 + (t - 15) * 1.8;
      return { pressure: p, flow: flow, weight: weight };
    });
    const learned = tracker.getLearnedModel();
    expect(learned.fillSeconds).toBeCloseTo(6, 0);
    expect(learned.firstDropSeconds).toBeCloseTo(12.6, 0);
    // 9 bar / 1.8 ml/s = 5 (after erosion correction a bit higher)
    expect(learned.resistance).toBeGreaterThan(4);
    expect(learned.resistance).toBeLessThan(8);
  });

  it('skips A-Flow stages that are disabled with 0 seconds', () => {
    const profile = DecentProfileParser.parseText(AFLOW_MEDIUM_TCL);
    const tracker = new DecentProfileTracker(profile, {
      flowSmoothingSeconds: 0,
      pressureSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 3, () => ({ pressure: 3.5, weight: 0 })); // Fill exits >3 bar
    expect(tracker.getState().step.name).toBe('Infuse');
    feed(tracker, 3.1, 6, () => ({ pressure: 3, weight: 4 })); // weight 3.6
    expect(tracker.getState().step.name).toBe('Pressure Up');
    const state = feed(tracker, 6.1, 8, () => ({
      pressure: 8,
      flow: 2.5,
      weight: 10,
    })); // flow over 2
    expect(state.step.name).toBe('Flow Extraction');
    const reasons = tracker.transitions.map((t) => t.reason);
    expect(reasons).toEqual(['exit', 'weight', 'exit', 'skipped', 'skipped']);
    // Skipped steps must not draw anything (no 1 bar spike from "Pressure Decline")
    const skipT = tracker.transitions[2].t;
    const atSkip = tracker.history.filter((p) => p.t === skipT);
    expect(atSkip.some((p) => p.pressure === 1)).toBeFalse();
  });

  it('arms flow_under exits only after the flow was above the threshold', () => {
    const profile: IDecentProfile = {
      ...DecentProfileParser.parseText(DFLOW_DEFAULT_TCL),
      target_weight: 0,
      steps: [
        {
          name: 'decline',
          pump: 'pressure',
          transition: 'fast',
          pressure: 6,
          flow: 0,
          seconds: 60,
          volume: 0,
          weight: 0,
          exit: { type: 'flow', condition: 'under', value: 1 },
        },
        {
          name: 'end',
          pump: 'flow',
          transition: 'fast',
          pressure: 0,
          flow: 1,
          seconds: 10,
          volume: 0,
          weight: 0,
        },
      ],
    };
    const tracker = new DecentProfileTracker(profile, {
      flowSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 5, () => ({ flow: 0 }));
    expect(tracker.getState().stepIndex).toBe(0);
    feed(tracker, 5.1, 10, () => ({ flow: 2 }));
    expect(tracker.getState().stepIndex).toBe(0);
    feed(tracker, 10.1, 11, () => ({ flow: 0.5 }));
    expect(tracker.getState().stepIndex).toBe(1);
    expect(tracker.transitions[0].reason).toBe('exit');
  });

  it('ramps smooth transitions over the step time', () => {
    const profile = DecentProfileParser.parseText(DEFAULT_2A_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.start(0);
    // pressure stays at 0 -> no exit, every step runs on time:
    // decline starts at 2+18+3+1+3 = 27
    feed(tracker, 0, 27 + 16, () => ({ pressure: 0 }), 0.5);
    const state = tracker.getState();
    expect(state.step.name).toBe('decline');
    // from 8.6 bar to 6.0 bar over 32 s, half way
    expect(state.target.pressure).toBeCloseTo(7.3, 1);
  });

  it('does not stop at weight during preinfusion or the first seconds', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.start(0);
    // weight > target while still filling (e.g. scale not tared) – must not finish
    tracker.update(1, { weight: 80 });
    expect(tracker.isFinished()).toBeFalse();
  });

  it('lets the user skip a step manually', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.start(0);
    tracker.update(2, {});
    const state = tracker.skipStep(2);
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('manual');
  });

  it("predicts the D-Flow shot before it starts (like D-Flow's own chart)", () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const prediction = DecentProfileTracker.buildPrediction(profile);
    const pour = prediction.events.find((e) => e.toStep === 2);
    // D-Flow's preview assumes the pour starts at ~16 s
    expect(pour.t).toBeGreaterThan(13);
    expect(pour.t).toBeLessThan(19);
    expect(pour.reason).toBe('weight');
    // then ~46 g at 1.7 ml/s
    expect(prediction.finishAt).toBeCloseTo(pour.t + 46 / 1.7, -1);
    const last = prediction.points[prediction.points.length - 1];
    expect(last.pressureLimit).toBe(8.5);
    expect(last.estWeight).toBeGreaterThanOrEqual(49.9);

    // a learned slower setup moves the predicted pour later
    const slow = DecentProfileTracker.buildPrediction(profile, {
      learnedModel: { fillSeconds: 8, firstDropSeconds: 16 },
    });
    const slowPour = slow.events.find((e) => e.toStep === 2);
    expect(slowPour.t).toBeGreaterThan(pour.t + 3);
  });

  it('keeps the predicted pour start stable while the shot runs', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile);
    tracker.setSensorAvailability({ pressure: true, weight: true, flow: true });
    tracker.start(0);
    // "real" shot: fills at 7 s, first drops at 13 s, 0.5 g/s while infusing
    const sample = (t: number) => ({
      pressure: t < 7 ? 0.1 : 3,
      weight: t < 13 ? 0 : (t - 13) * 0.5,
      flow: t < 13 ? 0 : 0.5,
    });
    const predictions: number[] = [];
    let t = 0;
    for (; t <= 30; t = Math.round((t + 0.1) * 10) / 10) {
      const state = tracker.update(t, sample(t));
      if (state.step?.name === 'Pouring') {
        break;
      }
      if (state.nextStep?.name === 'Pouring' && Math.round(t * 10) % 5 === 0) {
        predictions.push(t + state.nextStepEta);
      }
    }
    const actual = tracker.transitions.find((x) => x.toStep === 2).t;
    expect(actual).toBeCloseTo(13 + 4 / 0.5, 0);
    // no sudden jumps between consecutive predictions (every 0.5 s)
    for (let i = 1; i < predictions.length; i++) {
      expect(Math.abs(predictions[i] - predictions[i - 1])).toBeLessThan(1.6);
    }
    // once the drops are flowing the prediction is right
    const late = predictions[predictions.length - 4];
    expect(Math.abs(late - actual)).toBeLessThan(1);
  });

  it('re-projects the remaining curve from the live state', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      pressureSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 4, (t) => ({ pressure: t * 0.5, weight: 0 }));
    expect(tracker.getState().step.name).toBe('Infusing');
    const projection = tracker.getProjection(4);
    expect(projection[0].t).toBe(4);
    expect(projection[0].pressure).toBe(3);
    // the pour is predicted at the modelled 4 g, not at the 60 s time limit
    const pourStart = projection.find((p) => p.flow !== null);
    expect(pourStart.t).toBeGreaterThan(8);
    expect(pourStart.t).toBeLessThan(25);
  });
});

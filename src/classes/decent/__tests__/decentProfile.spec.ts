import { Graph } from '../../graph/graph';
import {
  BUILT_IN_DECENT_PROFILES,
  RETIRED_BUILT_IN_DECENT_PROFILE_IDS,
} from '../builtInDecentProfiles';
import { decentMachineFromPreset } from '../decentMachine';
import { decentStopWeightForDose, IDecentProfile } from '../decentProfile';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentProfileParser, TclList } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
import { DecentShotModel } from '../decentShotModel';
import {
  describeDecentStepExits,
  describeDecentStepUntil,
} from '../decentStepText';
import { DFlow, DFLOW_FLAVOUR_PRESETS } from '../dFlow';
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
    // the plugin's write_La_Pavoni_profile: stop at 46 g
    expect(p.target_weight).toBe(46);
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
    expect(at(3)).toBe(2.1); // the stock 1.5 bar is replaced on any edit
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

  it('maps the flavour slider onto the dials', () => {
    expect(DFlow.flavourParams(0)).toEqual({
      infusePressure: 3,
      infuseWeight: 6,
      pourFlow: 1.5,
      pourPressure: 9,
    });
    expect(DFlow.flavourParams(50)).toEqual({
      infusePressure: 3,
      infuseWeight: 4,
      pourFlow: 1.7,
      pourPressure: 8.5,
    });
    const fruit = DFlow.flavourParams(100);
    expect(fruit.pourFlow).toBe(2.5);
    expect(fruit.pourPressure).toBe(7);
    const between = DFlow.flavourParams(75);
    expect(between.pourFlow).toBeGreaterThan(1.7);
    expect(between.pourFlow).toBeLessThan(2.5);
    // the default profile sits in the middle
    expect(DFlow.sliderPosition(DFlow.getParams(base))).toBe(50);
    // presets sit where their pour puts them; the light roast's long soak
    // doesn't pull it towards chocolate
    const at = (_id: string) =>
      DFlow.sliderPosition({
        ...DFlow.getParams(base),
        ...DFLOW_FLAVOUR_PRESETS.find((p) => p.id === _id).params,
      });
    expect(at('chocolate')).toBe(0);
    expect(at('balanced')).toBe(50);
    expect(at('fruit')).toBe(100);
    expect(at('light_roast')).toBeGreaterThan(60);
  });

  it('keeps the soak pressure at 1.2 bar at least, as the plugin does', () => {
    // a 0 bar fill would let no water in: the shot would wait 85 s
    const out = DFlow.applyParams(base, {
      ...DFlow.getParams(base),
      infusePressure: 0,
    });
    expect(out.steps[0].pressure).toBe(1.2);
    expect(out.steps[1].pressure).toBe(1.2);
    expect(out.steps[0].exit.value).toBe(1.2);
  });

  it('a flow-held pour eases off like a lever (La Pavoni)', () => {
    // Damian's La Pavoni demo shot: 7.25 bar falling to 4.5 at a steady
    // ~2.4 ml/s – the puck's resistance drops a third in ~12 s
    const pav = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === 'la_pavoni');
    const profile = {
      ...DFlow.applyParams(base, { ...DFlow.getParams(base), ...pav.params }),
      dflow_style: 'la_pavoni' as const,
    };
    const pred = DecentProfileTracker.buildPrediction(profile, BIANCA);
    const c = pred.curve;
    const peakAt = c.reduce(
      (i, x, k) => (x.pressure > c[i].pressure ? k : i),
      0,
    );
    const pour = c
      .slice(peakAt)
      .filter((x) => x.t < pred.finishAt - 1 && x.flow > 1);
    const first = pour[0];
    const last = pour[pour.length - 1];
    // the flow holds …
    expect(last.flow).toBeGreaterThan(first.flow * 0.9);
    // … while the pressure falls clearly (the old flat model: ~4 %)
    expect(last.pressure).toBeLessThan(first.pressure * 0.85);
  });

  it('the light-roast preset fills, soaks and pours in time', () => {
    const light = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === 'light_roast');
    const profile = DFlow.applyParams(base, {
      ...DFlow.getParams(base),
      ...light.params,
      targetWeight: DFlow.stopWeightFor(18, light.ratio),
    });
    const pred = DecentProfileTracker.buildPrediction(profile, BIANCA);
    const pour = pred.events.find((e) => e.toStep === 2);
    // the fill builds pressure (not its 25 s time-out)
    expect(pred.events[0].reason).not.toBe('time');
    expect(pour.t).toBeLessThan(70);
    expect(pred.finishAt).toBeLessThan(100);
  });
});

const DE1 = { machine: decentMachineFromPreset('decent_de1') };
const BIANCA = { machine: decentMachineFromPreset('lelit_bianca') };

describe('DecentProfileTracker', () => {
  it('follows a D-Flow shot through exit, weight and stop-at-weight', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      ...DE1,
      pressureSmoothingSeconds: 0,
      flowSmoothingSeconds: 0,
    });
    tracker.start(0);
    let state = tracker.getState(0);
    expect(state.step.name).toBe('Filling');
    expect(state.target.pressure).toBe(3);
    // a pressure step draws no flow target
    expect(state.target.flow).toBeNull();

    state = feed(tracker, 0, 7, (t) => ({ pressure: 0.25 * t, weight: 0 }));
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('exit');
    expect(tracker.transitions[0].t).toBeCloseTo(6.1, 1);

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
  });

  it('estimates the fill without a pressure sensor and pours at the measured 4 g', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.setSensorAvailability({ weight: true, flow: true });
    tracker.start(0);
    const exitCond = tracker
      .getState(0)
      .conditions.find((c) => c.kind === 'exit');
    expect(exitCond.tracked).toBeFalse();
    expect(exitCond.estimated).toBeTrue();
    let state = feed(tracker, 0, 9, () => ({ weight: 0, flow: 0 }));
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('estimated');
    // the headspace fills, then the pressure builds to 1.5 bar – a real
    // DE1 passes 1.5 bar after ~4.5 s filling at 8 ml/s
    expect(tracker.transitions[0].t).toBeGreaterThan(3.5);
    expect(tracker.transitions[0].t).toBeLessThan(6);
    state = feed(tracker, 9.1, 22, (t) => ({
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
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.setSensorAvailability({ weight: true });
    tracker.start(0);
    const state = feed(tracker, 0, 2.5, (t) => ({ weight: t >= 2 ? 4.2 : 0 }));
    expect(state.step.name).toBe('Pouring');
    expect(tracker.transitions.map((x) => x.reason)).toEqual([
      'estimated',
      'weight',
    ]);
  });

  it('compares flow exits with the estimated pump flow until the first drops', () => {
    const base = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const profile: IDecentProfile = {
      ...base,
      target_weight: 0,
      steps: [
        {
          name: 'pressurise',
          pump: 'pressure',
          transition: 'fast',
          pressure: 6,
          flow: 0,
          seconds: 60,
          volume: 0,
          weight: 0,
          exit: { type: 'flow', condition: 'under', value: 1 },
        },
        { ...base.steps[2] },
      ],
    };
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.setSensorAvailability({ weight: true, flow: true });
    tracker.start(0);
    // the scale sees 0 g/s, but the pump is filling the headspace at 8 ml/s:
    // a DE1 would not exit here
    let state = feed(tracker, 0, 2, () => ({ weight: 0, flow: 0 }));
    expect(state.stepIndex).toBe(0);
    const flowExit = state.conditions.find((c) => c.kind === 'exit');
    expect(flowExit.estimated).toBeTrue();
    expect(flowExit.current).toBeGreaterThan(1);
    // drops arrive and the measured cup flow falls below 1 g/s -> exit
    state = feed(tracker, 2.1, 30, (t) => ({
      weight: t > 20 ? (t - 20) * 0.5 : 0,
      flow: t > 20 ? 0.5 : 0,
    }));
    expect(state.stepIndex).toBe(1);
  });

  it('ends a step when its water volume is used up (estimated)', () => {
    const base = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const profile: IDecentProfile = {
      ...base,
      steps: [
        { ...base.steps[0], exit: undefined, weight: 0, volume: 24 },
        { ...base.steps[2] },
      ],
    };
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.start(0);
    feed(tracker, 0, 5, () => ({}));
    expect(tracker.transitions[0].reason).toBe('estimated');
    // 24 ml at the DE1's 8 ml/s fill flow, the pump spinning up over ~1.3 s
    expect(tracker.transitions[0].t).toBeCloseTo(4.3, 0);
  });

  it('gives a person time to react on manual machines', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      ...BIANCA,
      pressureSmoothingSeconds: 0,
    });
    tracker.start(0);
    // pressure is already over the 1.5 bar exit (e.g. left over), but the
    // exit waits for the actuation delay
    let state = tracker.update(0.5, { pressure: 2 });
    expect(state.stepIndex).toBe(0);
    expect(state.conditions.find((c) => c.kind === 'exit').waiting).toBeTrue();
    state = feed(tracker, 0.6, 1.5, () => ({ pressure: 2 }));
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].t).toBeGreaterThanOrEqual(1);
  });

  it('measures the machine fill volume with a pressure sensor', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, {
      ...DE1,
      pressureSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 7, (t) => ({ pressure: t < 4 ? 0 : 2 }));
    // pressure appeared after 4 s: ~22 ml pumped (8 ml/s, spinning up over
    // ~1.3 s), less the ~6.7 ml the air above the puck takes at 2 bar
    expect(tracker.getObservedFillVolume()).toBeGreaterThan(13);
    expect(tracker.getObservedFillVolume()).toBeLessThan(18);
  });

  it('ramps smooth transitions over the step time', () => {
    const profile = DecentProfileParser.parseText(DEFAULT_2A_TCL);
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.start(0);
    // pressure stays at 0 -> no exit, every step runs on time:
    // decline starts at 2+18+3+1+3 = 27
    feed(tracker, 0, 27 + 16, () => ({ pressure: 0 }), 0.5);
    const state = tracker.getState();
    expect(state.step.name).toBe('decline');
    expect(state.target.pressure).toBeCloseTo(7.3, 1);
  });

  it('does not stop at weight during preinfusion or the first seconds', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.start(0);
    tracker.update(1, { weight: 80 });
    expect(tracker.isFinished()).toBeFalse();
  });

  it('lets the user skip a step manually', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.start(0);
    tracker.update(2, {});
    const state = tracker.skipStep(2);
    expect(state.step.name).toBe('Infusing');
    expect(tracker.transitions[0].reason).toBe('manual');
  });

  it('skips A-Flow stages that are disabled with 0 seconds', () => {
    const profile = DecentProfileParser.parseText(AFLOW_MEDIUM_TCL);
    const tracker = new DecentProfileTracker(profile, {
      ...DE1,
      flowSmoothingSeconds: 0,
      pressureSmoothingSeconds: 0,
    });
    tracker.start(0);
    feed(tracker, 0, 3, () => ({ pressure: 3.5, weight: 0 }));
    expect(tracker.getState().step.name).toBe('Infuse');
    feed(tracker, 3.1, 6, () => ({ pressure: 3, weight: 4 }));
    expect(tracker.getState().step.name).toBe('Pressure Up');
    const state = feed(tracker, 6.1, 8, () => ({
      pressure: 8,
      flow: 2.5,
      weight: 10,
    }));
    expect(state.step.name).toBe('Flow Extraction');
    expect(tracker.transitions.map((t) => t.reason)).toEqual([
      'exit',
      'weight',
      'exit',
      'skipped',
      'skipped',
    ]);
    const skipT = tracker.transitions[2].t;
    const atSkip = tracker.history.filter((p) => p.t === skipT);
    expect(atSkip.some((p) => p.pressure === 1)).toBeFalse();
  });

  it('predicts the D-Flow shot before it starts, per machine', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const de1 = DecentProfileTracker.buildPrediction(profile, DE1);
    const pour = de1.events.find((e) => e.toStep === 2);
    expect(pour.t).toBeGreaterThan(14);
    expect(pour.t).toBeLessThan(25);
    expect(pour.reason).toBe('weight');
    expect(de1.finishAt).toBeCloseTo(pour.t + 46 / 1.7, -1);
    const last = de1.points[de1.points.length - 1];
    expect(last.pressureLimit).toBe(8.5);
    // the double ding comes ~0.65 s of flow early; the last drops bring
    // the cup to the stop weight
    expect(last.estWeight).toBeGreaterThan(48.5);
    expect(last.estWeight).toBeLessThan(50);
    const cup = de1.curve[de1.curve.length - 1].weight;
    expect(cup).toBeGreaterThanOrEqual(49.9);
    expect(cup).toBeLessThan(51);
    // a Bianca fills a pressure-mode fill by hand at about ¾ (no pressure
    // ceiling on a paddle, so not fully open): a little later than the DE1
    const bianca = DecentProfileTracker.buildPrediction(profile, BIANCA);
    expect(bianca.events[0].t).toBeGreaterThan(5);
    expect(bianca.events[0].t).toBeLessThan(11);
    expect(bianca.events[0].t).toBeGreaterThan(de1.events[0].t);
  });

  it('keeps the predicted pour start stable while the shot runs', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const tracker = new DecentProfileTracker(profile, DE1);
    tracker.setSensorAvailability({ pressure: true, weight: true, flow: true });
    tracker.start(0);
    const sample = (t: number) => ({
      pressure: t < 7 ? 0.1 : 3,
      weight: t < 13 ? 0 : (t - 13) * 0.5,
      flow: t < 13 ? 0 : 0.5,
    });
    const predictions: number[] = [];
    for (let t = 0; t <= 30; t = Math.round((t + 0.1) * 10) / 10) {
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
    for (let i = 1; i < predictions.length; i++) {
      expect(Math.abs(predictions[i] - predictions[i - 1])).toBeLessThan(2);
    }
    const late = predictions[predictions.length - 4];
    expect(Math.abs(late - actual)).toBeLessThan(1);
  });
});

describe('DecentProfileLiveSession', () => {
  const builtIn = (_id: string) => {
    const e = BUILT_IN_DECENT_PROFILES.find((x) => x.id === _id);
    const p = DecentProfileParser.parseText(e.tcl);
    p.builtin_id = e.id;
    return p;
  };
  const seconds = (_x: Date) =>
    (_x.getTime() - DecentProfileLiveSession.dayStart()) / 1000;

  it('keeps the time axis from shrinking during a shot, and resets it', () => {
    let now = 0;
    const session = new DecentProfileLiveSession(builtIn('rao-allonge'), {
      ...BIANCA,
      simulate: true,
      getElapsedSeconds: () => now,
    });
    const internal = session as unknown as { tick: () => void };
    session.refresh();
    const idle = session.xEnd;
    session.tracker.start(0);
    let last = 0;
    for (; now <= 40; now = Math.round((now + 0.25) * 100) / 100) {
      internal.tick();
      expect(session.xEnd).toBeGreaterThanOrEqual(last);
      last = session.xEnd;
    }
    session.reset();
    session.refresh();
    expect(session.xEnd).toBeCloseTo(idle, 6);
    session.destroy();
  });

  it('never joins two targets with a vertical line', () => {
    for (const e of BUILT_IN_DECENT_PROFILES) {
      const session = new DecentProfileLiveSession(builtIn(e.id), {
        ...BIANCA,
        getElapsedSeconds: () => 0,
      });
      session.refresh();
      for (const key of ['pressureTarget', 'flowTarget'] as const) {
        const { x, y } = session.traces[key];
        for (let i = 1; i < x.length; i++) {
          if (y[i] !== null && y[i - 1] !== null && +x[i] === +x[i - 1]) {
            expect(y[i])
              .withContext(e.id + ' ' + key)
              .toBe(y[i - 1]);
          }
        }
      }
      session.destroy();
    }
  });

  it("shows the next phase's exit while a short first step runs", () => {
    let now = 0;
    const session = new DecentProfileLiveSession(
      builtIn('joe-d-extractamundo-dos'),
      { ...BIANCA, simulate: true, getElapsedSeconds: () => now },
    );
    const internal = session as unknown as { tick: () => void };
    session.tracker.start(0);
    for (; now <= 1; now = Math.round((now + 0.25) * 100) / 100) {
      internal.tick();
    }
    // still in the 2 s "preinfusion start"; the bloom ends under 2.2 bar
    expect(session.tracker.getState().stepIndex).toBe(0);
    expect(session.traces.pressureExit.y).toContain(2.2);
    session.destroy();
  });

  it('draws every exit over the finished shot, only the next ones during it', () => {
    let now = 0;
    const session = new DecentProfileLiveSession(
      DFlow.presetProfile('balanced'),
      { ...BIANCA, simulate: true, getElapsedSeconds: () => now },
    );
    const internal = session as unknown as { tick: () => void };
    session.tracker.start(0);
    let soakShownLate = false;
    for (
      ;
      now <= 90 && !session.tracker.isFinished();
      now = Math.round((now + 0.25) * 100) / 100
    ) {
      internal.tick();
      // in the pour the soak's 4 g exit is past: not drawn
      if (
        session.tracker.getState().stepIndex === 2 &&
        !session.tracker.isFinished() &&
        now > 40
      ) {
        soakShownLate =
          soakShownLate || session.traces.weightExit.y.includes(4);
      }
    }
    expect(session.tracker.isFinished()).toBeTrue();
    expect(soakShownLate).toBeFalse();
    // finished: the soak's exit is back, where it ran
    expect(session.traces.weightExit.y).toContain(4);
    session.destroy();
  });

  it('replays a saved shot: exits where it ran, no cues, live lines hidden', () => {
    const cues: unknown[] = [];
    const session = new DecentProfileLiveSession(
      DFlow.presetProfile('balanced'),
      {
        ...BIANCA,
        getElapsedSeconds: () => 0,
        onCue: (c) => cues.push(c),
      },
    );
    // a scale-only shot: drops from 8 s, then 1.6 g/s to 43 g
    const samples = [];
    for (let t = 0; t <= 40; t = Math.round((t + 0.1) * 10) / 10) {
      const w = Math.max(0, (t - 8) * 1.6);
      samples.push({ t, weight: Math.min(w, 44), flow: t > 8 ? 1.6 : 0 });
    }
    session.replay(samples);
    expect(session.tracker.isFinished()).toBeTrue();
    expect(session.traces.weightExit.y).toContain(4);
    // kept for the crosshair, hidden (the brew draws its own lines)
    expect(session.traces.liveWeight.x.length).toBeGreaterThan(0);
    expect(session.traces.liveWeight.visible).toBeFalse();
    expect(cues.length).toBe(0);
    // the advice is read again, as after the live shot
    expect(session.advice).toBeTruthy();
    // the axis ends with the shot as it ran (stop ~35 s, settled after),
    // not the first prediction
    expect(session.xEnd).toBeGreaterThanOrEqual(35);
    expect(session.xEnd).toBeLessThan(46);
    // every step that ran is labelled, at its start
    const texts = session.traces.labelWeight?.text ?? [];
    expect(texts.join(' ')).toContain('next at 4');
    session.destroy();
  });

  it('places labels on the axis as drawn, in pixels', () => {
    const session = new DecentProfileLiveSession(
      builtIn('decent-gentle-sweet'),
      { ...BIANCA, getElapsedSeconds: () => 0 },
    );
    session.refresh();
    const end = Math.ceil(session.xEnd);
    const labels = () => session.traces.labelPressure.x.map(seconds);
    // where the points are: on a huge plot the gap is nothing
    session.setDrawnAxis(end, 1e7);
    session.refresh();
    const points = labels();
    expect(points.length).toBeGreaterThan(0);
    // a tablet-wide plot: each label sits right of its point
    session.setDrawnAxis(end, 1000);
    session.refresh();
    labels().forEach((x, i) => {
      expect(x).toBeGreaterThan(points[i]);
      expect(x).toBeLessThanOrEqual(end);
    });
    // a narrow plot: the same text takes more seconds, still on the axis
    session.setDrawnAxis(end, 200);
    session.refresh();
    labels().forEach((x) => {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThanOrEqual(end);
    });
    session.destroy();
  });

  it('moves the drawn prediction gently when the prediction changes', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    let now = 0;
    const session = new DecentProfileLiveSession(profile, {
      ...DE1,
      getElapsedSeconds: () => now,
    });
    session.tracker.setSensorAvailability({ weight: true, pressure: true });
    session.tracker.start(0);
    const internal = session as unknown as {
      tick: () => void;
      displayBoundaries: Map<string, number>;
    };
    for (; now <= 8; now = Math.round((now + 0.25) * 100) / 100) {
      session.pushPressure(now < 5 ? 0 : 3);
      session.pushScale(0, 0);
      internal.tick();
    }
    const before = internal.displayBoundaries.get('1>2');
    // drops start much later than expected -> prediction moves out
    for (let k = 0; k < 1; k++) {
      now = Math.round((now + 0.25) * 100) / 100;
      session.pushPressure(3);
      session.pushScale(0, 0);
      internal.tick();
    }
    const raw = session.tracker
      .getPrediction(now)
      .events.find((e) => e.toStep === 2).t;
    const shown = internal.displayBoundaries.get('1>2');
    // one refresh moves only part of the way (tau 0.8 s: ~27 % per 0.25 s),
    // in the direction of the new prediction
    expect(Math.abs(shown - before)).toBeLessThanOrEqual(
      Math.abs(raw - before) * 0.5 + 1e-6,
    );
    expect(Math.sign(shown - before)).toBe(Math.sign(raw - before));
    session.destroy();
  });

  it('simulates sensors when none are connected', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    let now = 0;
    const session = new DecentProfileLiveSession(profile, {
      ...BIANCA,
      simulate: true,
      getElapsedSeconds: () => now,
    });
    const internal = session as unknown as { tick: () => void };
    session.tracker.start(0);
    (session as unknown as { truth: unknown }).truth = (
      session as unknown as { makeTruthModel: () => unknown }
    ).makeTruthModel();
    for (; now <= 120 && !session.state.finished; now += 0.1) {
      internal.tick();
    }
    expect(session.state.finished).toBeTrue();
    expect(session.state.finishReason).toBe('target_weight');
    expect(session.tracker.transitions.map((t) => t.toStep)).toContain(2);
    expect(session.traces.liveWeight.y.length).toBeGreaterThan(100);
    // simulated shots never teach the machine settings anything
    expect(session.pause()).toEqual({});
    session.destroy();
  });

  it('draws a smooth idealised shot before the shot starts', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const session = new DecentProfileLiveSession(profile, {
      ...BIANCA,
      getElapsedSeconds: () => 0,
    });
    const p = session.traces.idealPressure.y;
    const f = session.traces.idealFlow.y;
    const w = session.traces.idealWeight.y;
    expect(p.length).toBeGreaterThan(100);
    // reaches the pour's pressure, flows, and ends at the stop weight
    expect(Math.max(...p)).toBeGreaterThan(5);
    expect(Math.max(...f)).toBeGreaterThan(1);
    expect(Math.max(...w)).toBeGreaterThanOrEqual(profile.target_weight - 1);
    // smooth: no jumps between neighbouring points (0.2 s apart); the
    // release when the water stops drops fastest (the dialled-in D-Flow
    // shot ends near its 8.5 bar limit)
    for (let i = 1; i < p.length; i++) {
      expect(Math.abs(p[i] - p[i - 1])).toBeLessThan(1.3);
      expect(Math.abs(f[i] - f[i - 1])).toBeLessThan(0.6);
    }
    // weight never goes down
    for (let i = 1; i < w.length; i++) {
      expect(w[i]).toBeGreaterThanOrEqual(w[i - 1] - 1e-9);
    }
    // the stop weight is drawn across the chart, and the axes fit everything
    expect(session.traces.targetWeight.y).toEqual([
      profile.target_weight,
      profile.target_weight,
    ]);
    expect(session.axisMaxima().weight).toBeGreaterThanOrEqual(
      profile.target_weight,
    );
    expect(session.displayEnd).toBeGreaterThan(30);
    session.destroy();
  });

  it('bends the idealised shot towards new data instead of jumping', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    let now = 0;
    const session = new DecentProfileLiveSession(profile, {
      ...BIANCA,
      getElapsedSeconds: () => now,
    });
    const internal = session as unknown as { tick: () => void };
    session.setSensorAvailability({ pressure: true, weight: true, flow: true });
    session.tracker.start(0);
    for (; now < 10; now = Math.round((now + 0.25) * 100) / 100) {
      session.pushPressure(now < 7 ? 0 : 3);
      session.pushScale(0, 0);
      internal.tick();
    }
    const valueAt = (t: number) => {
      const tr = session.traces.idealWeight;
      const day = tr.x[0].getTime() - Math.max(0, now) * 1000;
      let best = 0;
      let bestD = Infinity;
      tr.x.forEach((x, i) => {
        const d = Math.abs((x.getTime() - day) / 1000 - t);
        if (d < bestD) {
          bestD = d;
          best = tr.y[i];
        }
      });
      return best;
    };
    const before = valueAt(30);
    // the drops come much later than expected: keep the cup empty
    now = Math.round((now + 0.25) * 100) / 100;
    session.pushPressure(3);
    session.pushScale(0, 0);
    internal.tick();
    const after = valueAt(30);
    // the expected weight at 30 s moves, but only part of the way at once
    const settled = (() => {
      for (let k = 0; k < 40; k++) {
        now = Math.round((now + 0.25) * 100) / 100;
        session.pushPressure(3);
        session.pushScale(0, 0);
        internal.tick();
      }
      return valueAt(30);
    })();
    expect(Math.abs(after - before)).toBeLessThan(
      Math.abs(settled - before) * 0.6 + 0.5,
    );
    // the expected line starts where the measurement is
    expect(session.traces.idealPressure.y[0]).toBeCloseTo(
      session.state.measured.pressure,
      1,
    );
    session.destroy();
  });

  it('never shows pump volume to the person', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    const t = {
      instant: (k: string, p?: object) => k + JSON.stringify(p ?? {}),
    };
    for (const step of profile.steps) {
      expect(describeDecentStepExits(t, step).join()).not.toContain('VOLUME');
      expect(describeDecentStepUntil(t, step)).not.toContain('VOLUME');
    }
  });

  it('dings the reaction time before a step change (plus the flow’s lag after the fill)', () => {
    for (const delay of [1, 2.5]) {
      jasmine.clock().install();
      // the simulated puck is random, seeded from the clock: fix the date so
      // the test always simulates the same shot
      jasmine.clock().mockDate(new Date(2026, 0, 1, 12, 0, 0));
      try {
        const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
        let now = 0;
        const etas: { eta: number; lead: number; at: number }[] = [];
        const machine = { ...BIANCA.machine, actuationDelay: delay };
        const session: DecentProfileLiveSession = new DecentProfileLiveSession(
          profile,
          {
            machine: machine,
            simulate: true,
            getElapsedSeconds: () => now,
            onCue: (_cue) => {
              if (_cue.kind === 'upcoming') {
                // the fill ends as the pressure passes a value: closing the
                // paddle, the flow's lag in dropping is part of the lead
                const exit = session.state.step?.exit;
                const fill =
                  exit?.type === 'pressure' && exit.condition === 'over';
                // a pressure-mode fill by hand hands over earlier: as the
                // pressure starts to build, before its own exit
                if (fill && session.state.step?.pump === 'pressure') return;
                // a pre-drop hold's close-down: inside its step, cued by
                // the pressure's climb (not a step change)
                if ((session as any).holdCued === _cue.stepIndex) return;
                etas.push({
                  eta: session.state.nextStepEta ?? -1,
                  at: session.state.stepElapsed,
                  lead:
                    delay + (fill ? DecentShotModel.flowCutLag(machine) : 0),
                });
              }
            },
          },
        );
        session.start();
        for (let i = 0; i < 300; i++) {
          now += 0.1;
          jasmine.clock().tick(100);
        }
        expect(etas.length).toBeGreaterThan(0);
        for (const e of etas) {
          expect(e.eta).toBeLessThanOrEqual(e.lead + 0.05);
          // a step shorter than the lead dings as it starts
          if (e.at > 0.25) expect(e.eta).toBeGreaterThan(e.lead - 0.35);
        }
        session.destroy();
      } finally {
        jasmine.clock().uninstall();
      }
    }
  });

  it('by hand: the fill closes down inside its step, the screen moves on at the ding, and only a paddle move dings', () => {
    jasmine.clock().install();
    jasmine.clock().mockDate(new Date(2026, 0, 1, 12, 0, 0));
    try {
      const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
      let now = 0;
      const cues: {
        step: number;
        running: number;
        moves: boolean;
        closing?: boolean;
      }[] = [];
      let pendingAhead: number | undefined;
      let checkAhead: number | undefined;
      let aheadShown = true;
      const session: DecentProfileLiveSession = new DecentProfileLiveSession(
        profile,
        {
          machine: BIANCA.machine,
          simulate: true,
          getElapsedSeconds: () => now,
          onCue: (_cue) => {
            if (_cue.kind !== 'upcoming') return;
            const running = session.state.stepIndex;
            cues.push({
              step: _cue.stepIndex,
              running,
              // a pre-drop hold's close-down (a move inside its step)
              closing: (session as any).holdCued === _cue.stepIndex,
              moves: true,
            });
          },
        },
      );
      const orig = (session as any).maybeCue.bind(session);
      (session as any).maybeCue = (st: any) => {
        const before = (session as any).cuedStep;
        orig(st);
        const after = (session as any).cuedStep;
        if (after !== before && after >= 0) pendingAhead = after;
      };
      session.start();
      let closing = false;
      for (let i = 0; i < 400; i++) {
        now += 0.1;
        jasmine.clock().tick(100);
        const st = session.state;
        if (st.stepIndex === 0 && st.fillClosing) closing = true;
        // (the cue comes after this reading was shown: check the next one)
        if (checkAhead !== undefined) {
          // the reading after the cue: the screen shows it, unless the
          // step has already moved there
          const shows =
            st.aheadStep === checkAhead ||
            st.stepIndex >= checkAhead ||
            st.finished;
          if (!shows) aheadShown = false;
          checkAhead = undefined;
        }
        if (pendingAhead !== undefined) {
          checkAhead = pendingAhead;
          pendingAhead = undefined;
        }
      }
      // the fill's second move: cued and shown inside the fill step
      expect(closing).toBeTrue();
      expect(cues[0]?.running).toBe(0);
      expect(cues[0]?.step).toBe(0);
      expect(aheadShown).toBeTrue();
      // each ding moves the paddle: never two for the same position
      for (const c of cues.slice(1)) {
        if (c.closing) continue;
        const a = session.handPosition(c.running);
        const b = session.handPosition(c.step);
        expect(a !== undefined && b !== undefined && a === b).toBeFalse();
      }
      session.destroy();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('highlights the lines behind a tapped instruction, briefly', () => {
    jasmine.clock().install();
    try {
      const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
      let redraws = 0;
      const session = new DecentProfileLiveSession(profile, {
        ...BIANCA,
        getElapsedSeconds: () => 0,
        onTracesUpdated: () => redraws++,
      });
      const pour = profile.steps.findIndex((s) => s.name === 'Pouring');
      // the pour's target flow and pressure limit are drawn as lines
      expect(session.traces.flowTarget.y).toContain(profile.steps[pour].flow);
      session.highlight({ step: pour, what: 'action' });
      expect(session.traces.hlFlow.y).toContain(profile.steps[pour].flow);
      expect(session.traces.hlPressure.y).toContain(
        profile.steps[pour].limiter.value,
      );
      expect(session.traces.hlWeight.y.length).toBe(0);
      session.highlight({ what: 'stop' });
      expect(session.traces.hlWeight.y).toContain(profile.target_weight);
      expect(redraws).toBeGreaterThan(0);
      jasmine.clock().tick(5000);
      expect(session.traces.hlWeight.y.length).toBe(0);
      expect(session.traces.hlFlow.y.length).toBe(0);
      session.destroy();
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('lights only the drawn lines of a tapped phase, each once', () => {
    // Gentle and sweet: "Fill" is a hidden 2 s temperature boost and an
    // 8 ml/s fill until 4 bar, drawn as a 4 bar target
    const e = BUILT_IN_DECENT_PROFILES.find(
      (x) => x.id === 'decent-gentle-sweet',
    );
    const profile = DecentProfileParser.parseText(e.tcl);
    const session = new DecentProfileLiveSession(profile, {
      ...BIANCA,
      getElapsedSeconds: () => 0,
    });
    session.highlight({ step: 0, what: 'all' });
    const lit = (y: (number | null)[]) => y.filter((v) => v !== null);
    // the fill's 8 ml/s isn't drawn, so it isn't lit
    expect(lit(session.traces.hlFlow.y)).not.toContain(8);
    // the 4 bar target, once: not again as the exit
    const p = lit(session.traces.hlPressure.y);
    expect(p).toContain(4);
    const drawn = lit(session.traces.pressureTarget.y);
    for (const v of p) {
      expect(drawn.concat(lit(session.traces.pressureLimit.y))).toContain(v);
    }
    // no second copy (the exit) over the target: no more 4 bar points lit
    // than drawn
    const fours = (y: (number | null)[]) => y.filter((v) => v === 4).length;
    expect(fours(session.traces.hlPressure.y)).toBeLessThanOrEqual(
      fours(session.traces.pressureTarget.y),
    );
    session.destroy();
  });

  it('idealised shot reaches the pour flow for every D-Flow flavour', () => {
    for (const slider of [0, 50, 100]) {
      const base = DFlow.defaultProfile();
      const params = {
        ...DFlow.getParams(base),
        ...DFlow.flavourParams(slider),
      };
      const profile = DFlow.applyParams(base, params);
      const curve =
        DecentProfileTracker.buildPrediction(profile, BIANCA).curve || [];
      const peakFlow = Math.max(...curve.map((p) => p.flow));
      const peakPressure = Math.max(...curve.map((p) => p.pressure));
      // dialled in: the target flow is reached and the pressure just
      // touches the limit (Decent's "How to dial in D-Flow")
      expect(peakFlow).toBeGreaterThan(params.pourFlow * 0.95);
      expect(peakPressure).toBeLessThanOrEqual(params.pourPressure + 0.05);
      expect(peakPressure).toBeGreaterThan(params.pourPressure * 0.96);
    }
  });

  it('the taste presets set the stop weight from the dose', () => {
    // John Buckman: about 1:2 for dark roasts, 1:2.8–1:3 for very light
    const ratio = (_id: string) =>
      DFLOW_FLAVOUR_PRESETS.find((p) => p.id === _id).ratio;
    expect(ratio('chocolate')).toBe(2);
    expect(ratio('balanced')).toBe(2.4);
    expect(ratio('fruit')).toBe(2.8);
    expect(ratio('light_roast')).toBe(3);
    // Damian's own profiles bring their own stop weight instead
    expect(ratio('q')).toBeUndefined();
    expect(ratio('la_pavoni')).toBeUndefined();
    // the slider moves the ratio between its presets
    expect(DFlow.flavourRatio(0)).toBe(2);
    expect(DFlow.flavourRatio(25)).toBe(2.2);
    expect(DFlow.flavourRatio(50)).toBe(2.4);
    expect(DFlow.flavourRatio(100)).toBe(2.8);
    expect(DFlow.stopWeightFor(18, 2.4)).toBe(43);
    // fruit: Damian's "for clarity" – 7 bar, a faster pour; light roast:
    // a longer soak at 0 bar (to ~10 g)
    const fruit = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === 'fruit');
    expect(fruit.params.pourFlow).toBe(2.5);
    expect(fruit.params.pourPressure).toBe(7);
    const light = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === 'light_roast');
    expect(light.params.infusePressure).toBe(1.2);
    expect(light.params.infuseWeight).toBe(10);
    expect(light.params.pourFlow).toBe(2.2);
  });

  it("Damian's Q and La Pavoni presets give his profiles' steps", () => {
    const apply = (_id: string) => {
      const preset = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === _id);
      const base = DFlow.defaultProfile();
      return DFlow.applyParams(base, {
        ...DFlow.getParams(base),
        ...preset.params,
      });
    };
    // D-Flow / La Pavoni: fill and soak at 1.2 bar until 0.2 g (60 s at
    // most), pour 2.4 ml/s capped at 9 bar, stop at 46 g
    const pav = apply('la_pavoni');
    expect(pav.steps[0].pressure).toBe(1.2);
    expect(pav.steps[0].exit).toEqual({
      type: 'pressure',
      condition: 'over',
      value: 1.2,
    });
    expect(pav.steps[1].pressure).toBe(1.2);
    expect(pav.steps[1].weight).toBe(0.2);
    expect(pav.steps[1].seconds).toBe(60);
    expect(pav.steps[2].flow).toBe(2.4);
    expect(pav.steps[2].limiter.value).toBe(9);
    expect(pav.target_weight).toBe(46);
    // D-Flow / Q: 6 bar, a 1 s infuse, pour 1.8 ml/s capped at 10 bar,
    // stop at 36 g
    const q = apply('q');
    expect(q.steps[1].pressure).toBe(6);
    expect(q.steps[1].seconds).toBe(1);
    expect(q.steps[1].weight).toBe(0);
    expect(q.steps[2].flow).toBe(1.8);
    expect(q.steps[2].limiter.value).toBe(10);
    expect(q.target_weight).toBe(36);
    // a taste preset afterwards brings back D-Flow's 60 s soak
    const balanced = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === 'balanced');
    expect(
      DFlow.applyParams(q, { ...DFlow.getParams(q), ...balanced.params })
        .steps[1].seconds,
    ).toBe(60);
  });

  it('Q and La Pavoni can be followed by hand to the stop weight', () => {
    for (const id of ['q', 'la_pavoni']) {
      const preset = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === id);
      const base = DFlow.defaultProfile();
      const profile = DFlow.applyParams(base, {
        ...DFlow.getParams(base),
        ...preset.params,
      });
      const pred = DecentProfileTracker.buildPrediction(profile, BIANCA);
      expect(pred.finishAt).withContext(id).toBeDefined();
      expect(pred.finishAt).withContext(id).toBeLessThan(90);
      const last = pred.curve[pred.curve.length - 1];
      expect(last.weight)
        .withContext(id)
        .toBeGreaterThan(preset.params.targetWeight - 1.5);
    }
  });

  it('built-in profiles parse, are credited and simulate to a finish', () => {
    const ids = new Set<string>();
    for (const entry of BUILT_IN_DECENT_PROFILES) {
      expect(ids.has(entry.id)).toBeFalse();
      ids.add(entry.id);
      expect(entry.credit.length).toBeGreaterThan(0);
      expect(entry.forKey).toMatch(/^DECENT_PROFILE\.BUILTIN_FOR_/);
      expect(entry.source).toMatch(/^https:\/\/github\.com\/decentespresso\//);
      expect(entry.license).toBe('GPL-3.0');
      const profile = DecentProfileParser.parseText(entry.tcl);
      expect(profile?.steps?.length).toBeGreaterThan(0);
      if (!(profile.target_weight > 0) && entry.stopWeight > 0) {
        profile.target_weight = entry.stopWeight;
      }
      const prediction = DecentProfileTracker.buildPrediction(profile, BIANCA);
      expect(prediction.finishAt).toBeDefined();
      expect(prediction.finishAt).toBeLessThan(120);
    }
    expect(ids.size).toBe(7);
    for (const id of RETIRED_BUILT_IN_DECENT_PROFILE_IDS) {
      expect(ids.has(id) && id !== 'rao-allonge').toBeFalse();
    }
  });

  it('keeps the time axis on the shot (highlights, timer after the shot)', () => {
    const profile = DecentProfileParser.parseText(DFLOW_DEFAULT_TCL);
    let now = 0;
    const session = new DecentProfileLiveSession(profile, {
      ...BIANCA,
      simulate: true,
      getElapsedSeconds: () => now,
    });
    const before = session.displayEnd;
    // tapping instructions before the shot never moves the end
    for (let i = 0; i < 5; i++) {
      now += 100;
      session.highlight({ step: 2, what: 'all' });
    }
    expect(session.displayEnd).toBeCloseTo(before, 5);
    expect(session.shotSeconds(now)).toBe(0);
    // run a shot to its end, then let the brew timer keep going
    now = 0;
    const internal = session as unknown as { tick: () => void };
    session.tracker.start(0);
    (session as unknown as { truth: unknown }).truth = (
      session as unknown as { makeTruthModel: () => unknown }
    ).makeTruthModel();
    for (; now <= 120 && !session.state.finished; now += 0.1) {
      internal.tick();
    }
    expect(session.state.finished).toBeTrue();
    const end = session.shotSeconds(now);
    session.refreshTraces(now + 400);
    expect(session.shotSeconds(now + 400)).toBeCloseTo(end, 1);
    expect(session.displayEnd).toBeLessThan(end + 10);
    session.destroy();
  });
});

describe('Graph.newestFirst', () => {
  it('puts the newest first, same-time entries by name', () => {
    const g = (name: string, t: number) => {
      const x = new Graph();
      x.name = name;
      x.config.unix_timestamp = t;
      return x;
    };
    const list = [g('b', 5), g('old', 1), g('a', 5), g('new', 9)];
    expect(list.sort(Graph.newestFirst).map((x) => x.name)).toEqual([
      'new',
      'a',
      'b',
      'old',
    ]);
  });
});

describe('decentStopWeightForDose', () => {
  it('keeps a D-Flow preset ratio with the dose', () => {
    const fruit = DFlow.presetProfile('fruit');
    expect(fruit.dose).toBe(18);
    expect(fruit.target_weight).toBe(50);
    const p = decentStopWeightForDose(fruit, 16);
    expect(p.target_weight).toBe(Math.round((50 * 16) / 18));
    expect(p.dose).toBe(16);
    // the stored profile is not changed
    expect(fruit.target_weight).toBe(50);
  });

  it('leaves profiles without a dose, or without a brew dose, alone', () => {
    const fruit = DFlow.presetProfile('fruit');
    expect(decentStopWeightForDose(fruit, 0)).toBe(fruit);
    const noDose = { ...fruit };
    delete noDose.dose;
    expect(decentStopWeightForDose(noDose, 16)).toBe(noDose);
  });
});

describe('built-in Decent profiles: stop weight by ratio', () => {
  it('gives every espresso profile a ratio, and the cleaning one none', () => {
    for (const p of BUILT_IN_DECENT_PROFILES) {
      expect(p.ratio).withContext(p.id).toBeGreaterThan(1);
      expect(p.ratioSource).withContext(p.id).toBeTruthy();
    }
  });
});

import { BUILT_IN_DECENT_PROFILES } from '../builtInDecentProfiles';
import {
  DECENT_FILL_MODEL,
  decentMachineFromPreset,
  normaliseDecentMachine,
} from '../decentMachine';
import { IDecentProfile } from '../decentProfile';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentProfileParser } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
import { DecentShotModel } from '../decentShotModel';
import { BLOOMING_TCL, TURBOBLOOM_TCL } from './decentProfileFixtures';

/**
 * The shot model against real shots shared on visualizer.coffee. Only
 * numbers read off the shots are kept here: when the cup reached a weight,
 * when the pressure built. Each puck's resistance is what the shot itself
 * shows while pouring (pressure ÷ the scale's flow), not a fitted value.
 */

function milky(): IDecentProfile {
  const e = BUILT_IN_DECENT_PROFILES.find((x) => x.id === 'decent-milky-flow');
  const p = DecentProfileParser.parseText(e.tcl);
  p.builtin_id = e.id;
  return p;
}

/** When the predicted cup first holds `_grams`. */
function reaches(_profile: IDecentProfile, _r: number, _grams: number) {
  // no stop weight: follow the shot past the real one's yield
  const profile = { ..._profile, target_weight: 100 };
  const pred = DecentProfileTracker.buildPrediction(profile, {
    machine: decentMachineFromPreset('decent_de1'),
    puck: { dose: 18, resistance: _r },
  });
  return pred.curve.find((c) => c.weight >= _grams)?.t;
}

describe('The shot model against real shots', () => {
  // visualizer.coffee's test data (dsx_weight.shot), the same TurboBloom
  // steps as de1app's: 18 g, 2 g in the cup at 7.2 s, 29.9 g at 16.7 s,
  // pouring 6.2 bar at 4.2 g/s
  it('pours TurboBloom on a DE1 as a real shot did', () => {
    const p = DecentProfileParser.parseText(TURBOBLOOM_TCL);
    expect(reaches(p, 1.5, 2)).toBeCloseTo(7.2, 0);
    expect(Math.abs(reaches(p, 1.5, 29.9) - 16.7)).toBeLessThan(2.5);
  });

  // visualizer.coffee/shots/20be0b8f-04a1-44b0-a935-97f7422f03e2: 18 g,
  // 2 g in the cup at 6.8 s (dripping while it fills at 8 ml/s), 33.2 g at
  // 26.7 s, pouring ~1.8 bar at ~1.3 g/s; the fill's end peaks at 7 bar
  it('pours Milky on a DE1 as a real shot did', () => {
    expect(Math.abs(reaches(milky(), 1.4, 2) - 6.8)).toBeLessThan(1.5);
    expect(Math.abs(reaches(milky(), 1.4, 33.2) - 26.7)).toBeLessThan(2.5);
  });

  it('ends Milky at its stop weight, not when its 30 s hold runs out', () => {
    const pred = DecentProfileTracker.buildPrediction(milky(), {
      machine: decentMachineFromPreset('decent_de1'),
      puck: { dose: 18, resistance: 1.4 },
    });
    const last = pred.events[pred.events.length - 1];
    expect(last.reason).toBe('target_weight');
    // Decent's guide: 25–30 s; the real shot: 28.2 s
    expect(pred.finishAt).toBeGreaterThan(24);
    expect(pred.finishAt).toBeLessThan(33);
  });

  // visualizer.coffee/shots/4e89d1da-0762-4687-93bd-f5ab978b552f (Lelit
  // Bianca, Pressensor): 18 g, opened fully – 0.5 bar at 4.4 s, 4 bar at
  // 6.4 s, the first drops at 6.7 s
  it('fills a Bianca opened fully as a real shot did', () => {
    const m = new DecentShotModel(decentMachineFromPreset('lelit_bianca'), {
      dose: 18,
      resistance: 1.8,
    });
    m.onStepChange(0, 'pressure');
    const step = DecentProfileParser.parseText(TURBOBLOOM_TCL).steps[0];
    const open = { ...step, pump: 'pressure' as const, pressure: 10 };
    const first: { building?: number; four?: number; drops?: number } = {};
    for (let i = 0; i < 300; i++) {
      m.advance(0.05, open, {
        pressure: 10,
        flow: null,
        pressureLimit: null,
        flowLimit: null,
      });
      const t = m.state.t;
      if (first.building === undefined && m.state.pressure > 0.5) {
        first.building = t;
      }
      if (first.four === undefined && m.state.pressure > 4) {
        first.four = t;
      }
      if (first.drops === undefined && m.state.weight > 0.3) {
        first.drops = t;
      }
    }
    expect(Math.abs(first.building - 4.4)).toBeLessThan(1);
    expect(Math.abs(first.four - 6.4)).toBeLessThan(1);
    expect(Math.abs(first.drops - 6.7)).toBeLessThan(1);
  });

  it('pours on after a fast fill: the compressed headspace empties', () => {
    // Milky's 8 ml/s fill into a 1.2 ml/s hold: the real cup got 8 g by 8 s
    // and well over 1.2 g/s for seconds after – more than the pump gave
    const pred = DecentProfileTracker.buildPrediction(milky(), {
      machine: decentMachineFromPreset('decent_de1'),
      puck: { dose: 18, resistance: 1.4 },
    });
    const hold = pred.events.find((e) => e.toStep === 2).t;
    const after = pred.curve.filter((c) => c.t > hold && c.t < hold + 3);
    expect(Math.max(...after.map((c) => c.flow))).toBeGreaterThan(1.5);
  });
});

describe('A shot with a stop weight', () => {
  const machine = decentMachineFromPreset('decent_de1');

  it('ends at its stop weight, not when its last step runs out of time', () => {
    const p = milky();
    const pred = DecentProfileTracker.buildPrediction(p, { machine });
    const last = pred.events[pred.events.length - 1];
    expect(last.reason).toBe('target_weight');
    expect(pred.curve[pred.curve.length - 1].weight).toBeGreaterThanOrEqual(
      p.target_weight - 0.5,
    );
  });

  it("still ends when its last step's exit fires", () => {
    const p = milky();
    const hold = p.steps[2];
    p.steps[2] = {
      ...hold,
      exit: { type: 'pressure', condition: 'over', value: 0.5 },
    };
    const pred = DecentProfileTracker.buildPrediction(p, { machine });
    expect(pred.events.find((e) => e.fromStep === 2).reason).toBe('exit');
    // (then the 0 s decline is skipped and the shot ends, short of 36 g)
    expect(pred.events[pred.events.length - 1].reason).not.toBe(
      'target_weight',
    );
  });

  it('ends as on the machine when its last step pours nothing', () => {
    // Blooming espresso ends with a 1 s "reset temperature" at 0 ml/s
    const p = DecentProfileParser.parseText(BLOOMING_TCL);
    const pred = DecentProfileTracker.buildPrediction(p, { machine });
    expect(pred.finishAt).toBeDefined();
    // so the panel says "Done in …", not "Stop at 60 g in …"
    const tracker = new DecentProfileTracker(p, { machine });
    expect(tracker.getState(0).finishByWeight).toBeFalse();
    const adaptive = BUILT_IN_DECENT_PROFILES.find(
      (x) => x.id === 'decent-adaptive-v3',
    );
    const a = DecentProfileParser.parseText(adaptive.tcl);
    expect(
      new DecentProfileTracker(a, { machine }).getState(0).finishByWeight,
    ).toBeTrue();
  });
});

describe('Following by hand', () => {
  function adaptive(): IDecentProfile {
    const e = BUILT_IN_DECENT_PROFILES.find(
      (x) => x.id === 'decent-adaptive-v3',
    );
    const p = DecentProfileParser.parseText(e.tcl);
    p.builtin_id = e.id;
    return p;
  }

  it('changes the machine on the ding, not a reaction time later', () => {
    // Adaptive v3 on a Bianca: fill at full flow until 3 bar, then hold 3
    // bar – acting on the ding, the fill overshoots by about a bar (as real
    // fills do), not to the pump's maximum
    const pred = DecentProfileTracker.buildPrediction(adaptive(), {
      machine: decentMachineFromPreset('lelit_bianca'),
    });
    const pressurize = pred.events.find((e) => e.toStep === 4).t;
    const fill = pred.curve.filter((c) => c.t < pressurize);
    expect(Math.max(...fill.map((c) => c.pressure))).toBeLessThan(5.5);
  });

  it('needs no reaction time between steps that do the same', () => {
    // Prefill → Fill are both 8 ml/s: Fill's 3 bar exit counts at once
    const pred = DecentProfileTracker.buildPrediction(adaptive(), {
      machine: decentMachineFromPreset('lelit_bianca'),
    });
    const fillStart = pred.events.find((e) => e.toStep === 1).t;
    const fillEnd = pred.events.find((e) => e.fromStep === 1).t;
    expect(fillEnd - fillStart).toBeLessThan(1);
  });
});

describe('After the double ding', () => {
  it("the puck still drips while the stopped machine's pressure falls", () => {
    const m = new DecentShotModel(decentMachineFromPreset('lelit_bianca'), {
      dose: 18,
      resistance: 1.8,
    });
    m.onStepChange(0, 'pressure');
    const step = { ...milky().steps[2], pump: 'pressure' as const };
    for (let i = 0; i < 400; i++) {
      m.advance(0.05, step, {
        pressure: 7,
        flow: null,
        pressureLimit: null,
        flowLimit: null,
      });
    }
    expect(m.isDripping()).toBeTrue();
    const before = m.state.weight;
    const flowAtStop = m.state.cupFlow;
    for (let i = 0; i < 60; i++) {
      m.advance(0.05, undefined, {
        pressure: null,
        flow: null,
        pressureLimit: null,
        flowLimit: null,
      });
    }
    // real Bianca shots: once the pressure dropped, 0.49–0.98 s of the flow
    // at the stop still reached the cup (0.6–2 g at their flows)
    expect(m.state.weight - before).toBeGreaterThan(0.5);
    const seconds = (m.state.weight - before) / flowAtStop;
    expect(seconds).toBeGreaterThan(0.49);
    expect(seconds).toBeLessThan(0.98);
    expect(m.state.pressure).toBeLessThan(0.1);
  });

  it('a simulated shot goes on for a few seconds after it', () => {
    let now = 0;
    const session = new DecentProfileLiveSession(milky(), {
      machine: decentMachineFromPreset('lelit_bianca'),
      simulate: true,
      getElapsedSeconds: () => now,
    });
    const internal = session as unknown as { tick: () => void };
    let settledAt: number;
    (
      session as unknown as { options: { onSettled: () => void } }
    ).options.onSettled = () => (settledAt = now);
    // the session's own start creates the simulated machine
    session.start();
    let finishedAt: number;
    let weightAtFinish: number;
    for (; now <= 70; now = Math.round((now + 0.25) * 100) / 100) {
      internal.tick();
      if (finishedAt === undefined && session.state.finished) {
        finishedAt = now;
        weightAtFinish = session.state.measured.weight;
      }
      if (finishedAt !== undefined && settledAt === undefined) {
        // the advice waits for the last drops
        expect(session.advice).toBe('');
      }
      if (settledAt !== undefined && now >= settledAt + 3) {
        break;
      }
    }
    expect(finishedAt).toBeDefined();
    expect(settledAt).toBeDefined();
    // settled once the water was shut (1 s to react on a Bianca) and the
    // cup's flow stayed under 0.3 g/s for half a second – within the cap
    expect(settledAt).toBeGreaterThanOrEqual(finishedAt + 1.5);
    expect(settledAt).toBeLessThanOrEqual(
      finishedAt + session.afterFinishSeconds(),
    );
    const w = session.traces.liveWeight;
    const lastT =
      (w.x[w.x.length - 1].getTime() - DecentProfileLiveSession.dayStart()) /
      1000;
    // the lines stop there
    expect(lastT).toBeLessThanOrEqual(settledAt + 0.01);
    const f = session.traces.liveFlow;
    expect(f.y[f.y.length - 1]).toBeLessThan(0.3);
    // the person shuts the water a moment later; the last drops land
    expect(w.y[w.y.length - 1]).toBeGreaterThan(weightAtFinish + 0.5);
    // and the chart has room for it
    expect(session.xEnd).toBeGreaterThanOrEqual(lastT);
    // the advice reads the final measurements
    expect(session.advice).not.toBe('');
    session.destroy();
  });

  it('stops the lines at the latest 5 s after the shut, without sensors', () => {
    let now = 0;
    // no sensors at all: the shot is estimated, nothing reads "low"
    const session = new DecentProfileLiveSession(milky(), {
      machine: decentMachineFromPreset('lelit_bianca'),
      getElapsedSeconds: () => now,
    });
    const internal = session as unknown as { tick: () => void };
    let settledAt: number;
    (
      session as unknown as { options: { onSettled: () => void } }
    ).options.onSettled = () => (settledAt = now);
    session.start();
    let finishedAt: number;
    for (; now <= 90; now = Math.round((now + 0.25) * 100) / 100) {
      internal.tick();
      if (finishedAt === undefined && session.state.finished) {
        finishedAt = now;
      }
      if (settledAt !== undefined) {
        break;
      }
    }
    expect(finishedAt).toBeDefined();
    expect(settledAt).toBeCloseTo(finishedAt + session.afterFinishSeconds(), 0);
    session.destroy();
  });
});

describe('The double ding', () => {
  it('sounds early enough that the cup ends on the stop weight', () => {
    // on the ding the water runs on for the person's reaction time, then
    // ~0.65 s of the flow still drips (real Bianca shots: 0.49–0.98 s)
    for (const preset of ['lelit_bianca', 'decent_de1']) {
      for (const e of BUILT_IN_DECENT_PROFILES) {
        const p = DecentProfileParser.parseText(e.tcl);
        p.builtin_id = e.id;
        const pred = DecentProfileTracker.buildPrediction(p, {
          machine: decentMachineFromPreset(preset),
        });
        const last = pred.curve[pred.curve.length - 1];
        const end = pred.events[pred.events.length - 1];
        if (end.reason === 'target_weight') {
          expect(Math.abs(last.weight - p.target_weight))
            .withContext(preset + ' ' + e.id)
            .toBeLessThan(1);
        } else {
          // the steps run out first (Blooming Espresso: 60 g is a cap, as
          // on the machine): the cup stays under it
          expect(last.weight)
            .withContext(preset + ' ' + e.id)
            .toBeLessThan(p.target_weight);
        }
      }
    }
  });

  it('leads by the reaction time plus the last drops', () => {
    const bianca = decentMachineFromPreset('lelit_bianca');
    expect(DecentShotModel.stopLead(bianca)).toBeCloseTo(
      bianca.actuationDelay + DecentShotModel.VENT_TAU,
      5,
    );
    // a DE1 stops by itself: only the last drops
    expect(
      DecentShotModel.stopLead(decentMachineFromPreset('decent_de1')),
    ).toBeCloseTo(DecentShotModel.VENT_TAU, 5);
  });
});

describe('Machine settings saved for the earlier shot model', () => {
  it('take the new fill volume and forget a fill learned the old way', () => {
    const old = normaliseDecentMachine({
      ...decentMachineFromPreset('lelit_bianca'),
      fillVolume: 40,
      learnedFillVolume: 36,
      fillModel: undefined,
    });
    expect(old.fillVolume).toBe(
      decentMachineFromPreset('lelit_bianca').fillVolume,
    );
    expect(old.learnedFillVolume).toBeUndefined();
    expect(old.fillModel).toBe(DECENT_FILL_MODEL);
  });

  it('keep a fill volume someone set, and one learned with this model', () => {
    const edited = normaliseDecentMachine({
      ...decentMachineFromPreset('lelit_bianca'),
      fillVolume: 25,
      fillModel: undefined,
    });
    expect(edited.fillVolume).toBe(25);
    const learned = normaliseDecentMachine({
      ...decentMachineFromPreset('lelit_bianca'),
      learnedFillVolume: 12,
    });
    expect(learned.learnedFillVolume).toBe(12);
  });
});

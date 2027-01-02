import { decentDialInAdvice } from '../decentDialIn';
import {
  decentAddLearning,
  decentEffectiveMachine,
  decentMachineFromPreset,
} from '../decentMachine';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DFlow } from '../dFlow';
import { FILL_SHOT } from './biancaFillShot.fixture';
import { SEASONAL_10, SEASONAL_10_GENTLE } from './biancaSeasonal.fixture';
import { SHOT } from './biancaShot.fixture';
import { GENTLE_13, SPIKE_13 } from './biancaSpike.fixture';

// A real D-Flow shot on a Lelit Bianca (scale + Bookoo pressure), 24 Dec 2026:
// paddle ¼ for the 3 bar pre-infusion, about 6.6 bar in the pour.
describe('a real shot, replayed', () => {
  it('measures the fill, the pre-infusion hold and the puck', () => {
    const machine = {
      ...decentMachineFromPreset('lelit_bianca'),
      actuationDelay: 0.7,
      learnedFillVolume: 30.4,
    };
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: machine,
    } as any);
    s.replay(SHOT, true);
    // (pulled with the paddle fully open for the fill, before fills by hand
    // were set to ¾: the model, taking ¾, counts less water in than went)
    expect(s.tracker.getObservedFillVolume()).toBeGreaterThan(12);
    expect(s.tracker.getObservedFillVolume()).toBeLessThan(32);
    // the 3 bar hold's close-down is cued as the pressure nears it (before
    // the drops nothing leaves the puck): the opening only set how fast it
    // climbed, so there is no verdict on it
    expect(s.holdOutcome()).toBeUndefined();
    const notes = (s as any).readShotNotes() as string[];
    expect(notes.some((n) => n.startsWith('Pre-infusion'))).toBeFalse();
    expect(notes.some((n) => n.startsWith('Puck resistance'))).toBeTrue();
    s.destroy();
  });

  it("doesn't take a fill from a shot whose clock started with the water going in", () => {
    const machine = {
      ...decentMachineFromPreset('lelit_bianca'),
      actuationDelay: 0.7,
      learnedFillVolume: 30.4,
    };
    // the same shot, its clock started as the pressure began to rise
    const from = SHOT.find((x: any) => (x.pressure ?? 0) > 0.15).t - 0.3;
    const late = SHOT.filter((x) => x.t >= from).map((x) => ({
      ...x,
      t: x.t - from,
    }));
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: machine,
    } as any);
    s.replay(late as any, true);
    expect((s as any).startedDry()).toBeFalse();
    expect(s.tracker.getObservedFillVolume()).toBeDefined();
    s.destroy();
  });

  it('takes it from the shot started dry', () => {
    const machine = {
      ...decentMachineFromPreset('lelit_bianca'),
      actuationDelay: 0.7,
      learnedFillVolume: 30.4,
    };
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: machine,
    } as any);
    s.replay(SHOT, true);
    expect((s as any).startedDry()).toBeTrue();
    s.destroy();
  });

  it("keeps the cup's weight on the chart when it went past the stop weight", () => {
    const profile = { ...DFlow.defaultProfile(), target_weight: 30 };
    const s = new DecentProfileLiveSession(profile, {
      machine: decentMachineFromPreset('lelit_bianca'),
    } as any);
    s.replay(SHOT, true);
    const most = Math.max(
      ...SHOT.map((x: any) => x.weight ?? 0).filter((w: number) => w <= 60),
    );
    expect(most).toBeGreaterThan(30);
    expect(s.axisRanges().weight).toBeGreaterThanOrEqual(most - 0.5);
    s.destroy();
  });
});

describe('the fill by hand, the setup for any profile', () => {
  it('cues the close-down before the pressure builds, inside the fill step', () => {
    const m = decentMachineFromPreset('lelit_bianca');
    decentAddLearning(m, 'b', {
      delay: [0.8],
      flowCutLag: [0.5],
      maxFlow: [6.2],
      fillVolume: [26],
    } as any);
    const machine = decentEffectiveMachine(m);
    const s = new DecentProfileLiveSession(
      DFlow.presetProfile('fruit' as any),
      { machine: machine } as any,
    );
    let closedAt: number | undefined;
    let closingInFill = false;
    let aheadBeforeClose = false;
    const orig = (s as any).maybeCue.bind(s);
    (s as any).maybeCue = (st: any) => {
      orig(st);
      // (what the screen shows: the published state, a reading behind)
      const shown = (s as any).state;
      if (closedAt === undefined && (s as any).closeCued === 0) {
        closedAt = (s as any).lastTickT;
      }
      if (shown.stepIndex === 0 && shown.fillClosing) closingInFill = true;
      if (closedAt === undefined && shown.aheadStep !== undefined) {
        aheadBeforeClose = true;
      }
    };
    s.replay(FILL_SHOT as any, false);
    // the pressure started to build at ~7.3 s (0.3 bar): the close-down is
    // cued before it, by about the reaction time and the flow's lag
    const rise = FILL_SHOT.find((x: any) => (x.pressure ?? 0) > 0.3).t;
    expect(closedAt).toBeDefined();
    expect(closedAt).toBeLessThan(rise - 0.3);
    expect(closedAt).toBeGreaterThan(rise - 4);
    // the second move is inside the fill: nothing skips ahead before it
    expect(closingInFill).toBeTrue();
    expect(aheadBeforeClose).toBeFalse();
    s.destroy();
  });
});

describe("a shot's record", () => {
  it('keeps the profile, the machine values and what the screen said, by time', () => {
    const m = decentMachineFromPreset('lelit_bianca');
    decentAddLearning(m, 'b', {
      delay: [0.8],
      flowCutLag: [0.5],
      maxFlow: [6.2],
      fillVolume: [28],
    } as any);
    const machine = decentEffectiveMachine(m);
    const s = new DecentProfileLiveSession(
      DFlow.presetProfile('fruit' as any),
      { machine: machine } as any,
    );
    s.replay(FILL_SHOT as any, false);
    const r = s.record('8.8.2-decent-test');
    expect(r.version).toBe(1);
    expect(r.app).toBe('8.8.2-decent-test');
    expect(r.profile.steps.length).toBe(s.profile.steps.length);
    expect((r.machine as any).learned).toBeUndefined();
    expect((r.machine as any).learnedBy).toBeUndefined();
    expect(r.machine.fillPosition).toBeGreaterThan(0);
    const kinds = r.events.map((e) => e.e);
    expect(kinds[0]).toBe('start');
    // the fill at its position, then the close-down (dinged), in order
    const fill = r.events.find((e) => e.e === 'screen' && e.step === 0);
    expect(fill.position).toBe(r.machine.fillPosition);
    expect(fill.closing).toBeUndefined();
    const close = r.events.find((e) => e.e === 'screen' && e.closing);
    expect(close.t).toBeGreaterThan(fill.t);
    const ding = r.events.find((e) => e.e === 'ding' && e.closing);
    expect(ding).toBeDefined();
    expect(kinds).toContain('step');
    // times only go forward
    for (let i = 1; i < r.events.length; i++) {
      expect(r.events[i].t).toBeGreaterThanOrEqual(r.events[i - 1].t);
    }
    // it survives being saved as JSON (the readings file)
    expect(JSON.parse(JSON.stringify(r)).events.length).toBe(r.events.length);
    s.destroy();
  });
});

describe('the grind advice after a pressure spike', () => {
  const advise = (_shot: any[]) => {
    const m = decentMachineFromPreset('lelit_bianca');
    decentAddLearning(m, 'b', {
      delay: [0.9],
      flowCutLag: [0.5],
      maxFlow: [6.2],
      fillVolume: [30.4],
    } as any);
    const s = new DecentProfileLiveSession(
      DFlow.presetProfile('fruit' as any),
      {
        machine: decentEffectiveMachine(m),
        getElapsedSeconds: () => _shot[_shot.length - 1].t,
      } as any,
    );
    s.replay(_shot as any, false);
    // (the shot's samples as the session recorded them, read as finished)
    const samples = (s as any).samples;
    const a = decentDialInAdvice(s.profile, samples, {
      byWeight: true,
      endAt: samples[samples.length - 1].t,
      manual: true,
    });
    s.destroy();
    return a;
  };
  it('says the spike compacted the puck, instead of grind coarser', () => {
    const a = advise(SPIKE_13);
    expect(a).toContain('compacted the puck');
    expect(a).toContain('keep the grind');
    expect(a).not.toMatch(/grind coarser/i);
  });
  it('counts the spike only while the screen showed a step before the pour', () => {
    // Seasonal Espresso, 30 Dec: ~5.7 bar as the pour was cued, then 8.7 bar
    // in the pour (its limit 7) – the 8.7 is the pour's, not a spike
    const a = advise(SEASONAL_10);
    expect(a).toContain('spiked to');
    const peak = parseFloat(a.split('spiked to ')[1]);
    expect(peak).toBeGreaterThan(5.5);
    expect(peak).toBeLessThan(8); // not the pour's 8.7
  });
  it('leaves a shot without a spike alone (a slow creep to ~5 bar is not one)', () => {
    const a = advise(GENTLE_13);
    expect(a).toMatch(/grind coarser/i);
    expect(a).not.toContain('compacted');
  });
});

describe('by hand, what the model expects to blow up is followed earlier', () => {
  const replay = (_shot: any[]) => {
    const m = decentMachineFromPreset('lelit_bianca');
    decentAddLearning(m, 'b', {
      delay: [0.85],
      flowCutLag: [0.475],
      maxFlow: [6.19],
      fillVolume: [21.7],
    } as any);
    const s = new DecentProfileLiveSession(
      DFlow.presetProfile('fruit' as any),
      {
        machine: decentEffectiveMachine(m),
        getElapsedSeconds: () => _shot[_shot.length - 1].t,
      } as any,
    );
    s.replay(_shot as any, false);
    const events = s.record().events;
    s.destroy();
    return events;
  };
  const pressureAt = (_shot: any[], _p: number) =>
    _shot.find((x) => (x.pressure ?? 0) >= _p)?.t;

  it('cues the 3 bar hold’s close-down before the pressure gets there', () => {
    for (const shot of [SEASONAL_10, SEASONAL_10_GENTLE, GENTLE_13, SHOT]) {
      const ev = replay(shot);
      const shown = ev.find((e) => e.e === 'screen' && e.step === 1);
      const ding = ev.find((e) => e.e === 'ding' && e.step === 1 && e.closing);
      expect(shown).toBeDefined();
      expect(ding).toBeDefined();
      expect(ding.t).toBeGreaterThanOrEqual(shown.t);
      expect(ding.t).toBeLessThan(pressureAt(shot, 3));
      // the screen then says to close almost fully
      const close = ev.find(
        (e) => e.e === 'screen' && e.step === 1 && e.closing,
      );
      expect(close.position).toBeLessThan(0.25);
    }
  });

  it('puts a tight puck’s pour on its pressure limit from the cue', () => {
    // Seasonal Espresso: ~9 bar per g/s early in the pour – 2.5 g/s would
    // need far more than the 7 bar limit
    // (and on 31 Dec, the cues followed: ~3.3 bar per g/s, ~2 g/s at the limit)
    for (const shot of [SEASONAL_10, SEASONAL_10_GENTLE]) {
      const ev = replay(shot);
      const pour = ev.find((e) => e.e === 'screen' && e.step === 2);
      expect(pour.limit).toBeTrue();
      const ding = ev.find((e) => e.e === 'ding' && e.step === 2);
      expect(pour.t - ding.t).toBeLessThan(0.3);
    }
  });

  it('gives a forecast limit back at once when the puck turns out looser', () => {
    // put on its 7 bar limit from the forecast; then 2.3 g/s (target 2.5)
    // at only 3.8 bar: the target takes over without waiting
    let now = 20;
    const s = new DecentProfileLiveSession(
      DFlow.presetProfile('fruit' as any),
      {
        machine: decentMachineFromPreset('lelit_bianca'),
        getElapsedSeconds: () => now,
      } as any,
    );
    const x = s as any;
    const state = (_p: number, _f: number) =>
      ({
        started: true,
        finished: false,
        stepIndex: 2,
        target: { flow: 2.5 },
        measured: { pressure: _p, flow: _f },
      }) as any;
    const run = (_p: number, _f: number) => {
      x.governed = 2;
      x.governedAt = 19;
      x.limitFirstTaken = 2;
      x.updateGoverned(state(_p, _f));
      return x.governed;
    };
    expect(run(3.8, 2.3)).toBeUndefined();
    // near the limit, or the flow still short: the limit stays in charge
    expect(run(6.2, 2.3)).toBe(2);
    expect(run(3.8, 1.9)).toBe(2);
    // a limit taken from the readings (not the forecast) keeps its rules
    x.governed = 2;
    x.governedAt = 19;
    x.limitFirstTaken = -1;
    x.updateGoverned(state(3.8, 2.3));
    expect(x.governed).toBe(2);
    s.destroy();
  });

  describe('a pour’s paddle position as the puck changes', () => {
    // the 2 Jan flow calibration (¼ 1.6, ½ 3.1, ¾ 4.5, fully open 6.1 g/s)
    // and puck calibration's exponent: at 2.7 bar per g/s 2.5 g/s takes ¾,
    // at 1.5 it takes ½
    let now = 20;
    const make = () => {
      now = 20;
      const s = new DecentProfileLiveSession(
        DFlow.presetProfile('fruit' as any),
        {
          machine: {
            ...decentMachineFromPreset('lelit_bianca'),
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
          },
          getElapsedSeconds: () => now,
        } as any,
      );
      return s as any;
    };
    const tick = (x: any, t: number, r: number, f: number, p = 4) => {
      now = t;
      x.maybeCueReposition({
        started: true,
        finished: false,
        stepIndex: 2,
        puckResistance: r,
        measured: { flow: f, pressure: p },
        target: { flow: 2.5, pressureLimit: 7 },
      });
      return x.events.filter((e: any) => e.reposition);
    };

    it('says nothing to someone already on target', () => {
      const x = make();
      tick(x, 20, 2.7, 2.5);
      for (let t = 21; t < 30; t += 0.5) {
        expect(tick(x, t, 1.5, 2.6).length).toBe(0);
      }
      x.destroy();
    });

    it('dings for ½ once the flow runs over, the new position held 2 s', () => {
      const x = make();
      tick(x, 20, 2.7, 2.5);
      tick(x, 21, 1.5, 3.0);
      expect(tick(x, 22.5, 1.5, 3.0).length).toBe(0);
      const d = tick(x, 23.1, 1.5, 3.0);
      expect(d.length).toBe(1);
      expect(d[0].position).toBe(0.5);
      x.destroy();
    });

    it('dings for ¾ only with the flow short, not over', () => {
      const x = make();
      tick(x, 20, 1.5, 2.5);
      tick(x, 21, 2.7, 3.0);
      expect(tick(x, 23.5, 2.7, 3.0).length).toBe(0);
      expect(tick(x, 24, 2.7, 2.0).length).toBe(1);
      x.destroy();
    });
  });

  it('hands the pour back to its flow once that is met within the limit', () => {
    const ev = replay(FILL_SHOT);
    const pours = ev.filter((e) => e.e === 'screen' && e.step === 2);
    expect(pours[0].limit).toBeTrue();
    expect(pours.some((e) => !e.limit)).toBeTrue();
  });
});

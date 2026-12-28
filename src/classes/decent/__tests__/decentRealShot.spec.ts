import {
  decentAddLearning,
  decentEffectiveMachine,
  decentHoldPosition,
  decentMachineFromPreset,
} from '../decentMachine';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DFlow } from '../dFlow';
import { FILL_SHOT } from './biancaFillShot.fixture';
import { SHOT } from './biancaShot.fixture';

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
    const hold = s.holdOutcome();
    expect(hold?.told).toBe(0.25);
    expect(hold?.outcome).toBe(0);
    const notes = (s as any).readShotNotes() as string[];
    expect(notes.some((n) => n.startsWith('Pre-infusion'))).toBeTrue();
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

describe("the puck's resistance at the start", () => {
  it('is measured directly as the drops start, and gives the hold position before the shot measures its own', () => {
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
      {
        machine: machine,
        getElapsedSeconds: () => FILL_SHOT[FILL_SHOT.length - 1].t,
      } as any,
    );
    s.replay(FILL_SHOT as any, false);
    // 27 Dec 09:31, grind 8 after a 6 bar fill spike: ~3.8 bar per g/s
    const r = s.earlyResistance();
    expect(r).toBeGreaterThan(3);
    expect(r).toBeLessThan(5);
    s.destroy();
    // a fine puck: ¼ holds 3 bar; a very open one needs the paddle open
    expect(
      decentHoldPosition({ ...machine, learnedEarlyResistance: r }, 3),
    ).toBe(0.25);
    expect(
      decentHoldPosition({ ...machine, learnedEarlyResistance: 0.4 }, 3),
    ).toBe(1);
    // the shot's own, once measured, comes first
    expect(
      decentHoldPosition({ ...machine, learnedEarlyResistance: 0.4 }, 3, r),
    ).toBe(0.25);
  });
});

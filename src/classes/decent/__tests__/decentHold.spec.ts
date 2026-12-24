import {
  decentHoldPosition,
  decentMachineFromPreset,
  decentPositionFlowAt,
} from '../decentMachine';
import { decentIsHoldStep } from '../decentPhases';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentShotModel } from '../decentShotModel';
import { DFlow } from '../dFlow';

describe('holding a pressure by hand', () => {
  const m = decentMachineFromPreset('lelit_bianca');

  it('starts a hold before the drops at ¼ (or what was learned)', () => {
    expect(decentHoldPosition(m, 3)).toBe(0.25);
    expect(decentHoldPosition({ ...m, learnedPreHoldPos: 0.5 }, 3)).toBe(0.5);
  });

  it('with the puck measured: the position whose flow at that pressure fits', () => {
    // 9 bar pushing back: only fully open lets 2 g/s through
    expect(decentHoldPosition(m, 9, 9 / 2)).toBe(1);
    // 3 bar, a puck taking 0.8 g/s: ¼
    expect(decentHoldPosition(m, 3, 3 / 0.8)).toBe(0.25);
    // the pressure across the paddle lowers its flow
    expect(decentPositionFlowAt(m, 1, 6)).toBeLessThan(
      decentPositionFlowAt(m, 1, 0),
    );
  });

  it('D-Flow: the infuse step is a hold, the fill is not', () => {
    const p = DFlow.defaultProfile();
    const s = new DecentProfileLiveSession(p, { machine: m } as any);
    expect(decentIsHoldStep(p, s.phaseList, s.aims, 1)).toBeTrue();
    expect(decentIsHoldStep(p, s.phaseList, s.aims, 0)).toBeFalse();
    s.destroy();
  });
});

describe('the live pressure projection', () => {
  it('projects the quickening climb in 1 / (1 + P)', () => {
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: decentMachineFromPreset('lelit_bianca'),
    } as any);
    (s as any).simulate = false;
    // u = 1 − 0.2 t: P = 1/u − 1
    const raw = [];
    for (let t = 1; t <= 2.001; t += 0.1) {
      raw.push({ t, pressure: 1 / (1 - 0.2 * t) - 1 });
    }
    (s as any).rawPressure = raw;
    (s as any).lastTickT = 2;
    // at t = 2, u = 0.6; 1.5 bar is u = 0.4: 1 s
    expect(s.livePressureEta(1.5)).toBeCloseTo(1, 1);
    s.destroy();
  });
});

describe('learning the pre-infusion position', () => {
  const run = (_p: (t: number) => number) => {
    const m = decentMachineFromPreset('lelit_bianca');
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: m,
    } as any);
    (s as any).simulate = false;
    const samples = [];
    const raw = [];
    for (let t = 0; t <= 12; t += 0.1) {
      samples.push({ t, step: t < 4 ? 0 : 1 });
      raw.push({ t, pressure: t < 4 ? 1.5 : _p(t) });
    }
    (s as any).samples = samples;
    (s as any).rawPressure = raw;
    const r = s.learnHold();
    s.destroy();
    return r?.preHoldPos[0];
  };
  const after = 4 + m().actuationDelay + DecentShotModel.flowCutLag(m());
  function m() {
    return decentMachineFromPreset('lelit_bianca');
  }

  it('¼ held 3 bar: ¼', () => {
    expect(run(() => 3)).toBe(0.25);
  });
  it('the pressure ran away at ¼: still ¼ (the lowest)', () => {
    expect(run((t) => (t < after ? 3 : 6))).toBe(0.25);
  });
  it('the pressure sagged at ¼: ½ next time', () => {
    expect(run((t) => Math.max(0.5, 3 - (t - 4)))).toBe(0.5);
  });
});

describe('the first rise in pressure', () => {
  it('two readings over 0.3 bar, climbing', () => {
    const s = new DecentProfileLiveSession(DFlow.defaultProfile(), {
      machine: decentMachineFromPreset('lelit_bianca'),
    } as any);
    (s as any).simulate = false;
    (s as any).rawPressure = [
      { t: 1, pressure: 0.05 },
      { t: 1.1, pressure: 0.2 },
    ];
    expect(s.pressureRising()).toBeFalse();
    (s as any).rawPressure.push({ t: 1.2, pressure: 0.35 });
    (s as any).rawPressure.push({ t: 1.3, pressure: 0.5 });
    expect(s.pressureRising()).toBeTrue();
    s.destroy();
  });
});

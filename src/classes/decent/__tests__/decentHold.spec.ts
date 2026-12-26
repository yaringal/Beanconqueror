import {
  decentFillPosition,
  decentHoldPosition,
  decentIsPressureFill,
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

describe('which of target and limit the chart shows', () => {
  const setup = () => {
    const p = DFlow.presetProfile('fruit' as any);
    const s = new DecentProfileLiveSession(p, {
      machine: decentMachineFromPreset('lelit_bianca'),
    } as any);
    let now = 0;
    (s as any).elapsed = () => now;
    const pour = p.steps.findIndex((x) => x.pump === 'flow' && x.limiter);
    const lim = p.steps[pour].limiter.value;
    const feed = (t: number, pressure: number, flow: number, r?: number) => {
      now = t;
      (s as any).updateGoverned({
        started: true,
        finished: false,
        stepIndex: pour,
        target: { flow: p.steps[pour].flow },
        measured: { pressure, flow },
        puckResistance: r,
      });
      return (s as any).governed === pour;
    };
    return { s, feed, lim, aim: p.steps[pour].flow };
  };

  it('takes the pressure limit when the pour pushes past it short of the flow', () => {
    const { s, feed, lim, aim } = setup();
    expect(feed(0, lim - 2, aim - 1)).toBeFalse();
    expect(feed(0.1, lim + 0.7, aim - 0.6)).toBeTrue();
    s.destroy();
  });

  it('or holds it for 3 s with the flow not coming (a traditional shot)', () => {
    const { s, feed, lim, aim } = setup();
    let on = false;
    for (let t = 0; t <= 2.9; t += 0.1) on = feed(t, lim, aim - 1);
    expect(on).toBeFalse();
    for (let t = 3; t <= 3.5; t += 0.1) on = feed(t, lim, aim - 1);
    expect(on).toBeTrue();
    s.destroy();
  });

  it('not for a lever-style pour: at the limit while the flow climbs to its target', () => {
    const { s, feed, lim, aim } = setup();
    let ever = false;
    // 1.4 g/s rising 0.15 g/s per s, at the limit, then the pressure eases
    for (let t = 0; t <= 15; t += 0.1) {
      const f = Math.min(aim, aim - 1.1 + 0.15 * t);
      const p = f < aim ? lim : lim - 1;
      ever = feed(t, p, f) || ever;
    }
    expect(ever).toBeFalse();
    s.destroy();
  });

  it("doesn't flip with a wobbling paddle", () => {
    const { s, feed, lim, aim } = setup();
    let flips = 0;
    let was = false;
    for (let i = 0; i <= 200; i++) {
      const t = i * 0.1;
      // ±0.5 bar and ±0.4 g/s around the limit and the flow
      const w = Math.sin(t * 4);
      const on = feed(t, lim - 0.1 + 0.5 * w, aim - 0.15 - 0.4 * w);
      if (on !== was) flips++;
      was = on;
    }
    expect(flips).toBeLessThanOrEqual(1);
    s.destroy();
  });

  it('gives back to the flow once it is reached within the limit', () => {
    const { s, feed, lim, aim } = setup();
    expect(feed(0, lim + 0.7, aim - 0.6)).toBeTrue();
    // held for a moment even though the flow is there
    expect(feed(1, lim - 1, aim)).toBeTrue();
    expect(feed(2, lim - 1, aim)).toBeTrue();
    expect(feed(3.5, lim - 1, aim)).toBeFalse();
    s.destroy();
  });
});

describe('a pressure-mode fill by hand', () => {
  it('opens the paddle to the position nearest 4 ml/s, not fully', () => {
    const m = {
      ...decentMachineFromPreset('lelit_bianca'),
      maxFlow: 6.2,
      positions: [
        { at: 0, label: 'closed', flow: 0 },
        { at: 0.25, label: '¼ open', flow: 2.0 },
        { at: 0.5, label: '½ open', flow: 2.9 },
        { at: 0.75, label: '¾ open', flow: 4.2 },
        { at: 1, label: 'fully open', flow: 6.2 },
      ],
    } as any;
    expect(decentFillPosition(m)).toBe(0.75);
    expect(decentFillPosition({ ...m, control: 'automatic' })).toBe(1);
    expect(decentIsPressureFill(DFlow.defaultProfile().steps[0])).toBeTrue();
    expect(decentIsPressureFill(DFlow.defaultProfile().steps[1])).toBeFalse();
  });
});

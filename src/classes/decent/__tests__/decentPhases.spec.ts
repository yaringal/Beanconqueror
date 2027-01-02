import { BUILT_IN_DECENT_PROFILES } from '../builtInDecentProfiles';
import {
  decentMachineFromPreset,
  describeDecentPosition,
  IDecentMachineSettings,
} from '../decentMachine';
import { decentAims, decentAxes, decentPhases } from '../decentPhases';
import {
  decentSoftFlowLimit,
  decentSoftPressure,
  IDecentProfile,
} from '../decentProfile';
import { DecentProfileParser } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
import { DecentShotModel } from '../decentShotModel';
import { describeDecentStepAction } from '../decentStepText';
import { DFlow } from '../dFlow';
import { DFLOW_LA_PAVONI_TCL } from './decentProfileFixtures';

function builtIn(_id: string): IDecentProfile {
  const entry = BUILT_IN_DECENT_PROFILES.find((e) => e.id === _id);
  const p = DecentProfileParser.parseText(entry.tcl);
  p.builtin_id = _id;
  return p;
}

function phasesOf(_profile: IDecentProfile, _machine: IDecentMachineSettings) {
  const prediction = DecentProfileTracker.buildPrediction(_profile, {
    machine: _machine,
  });
  const phases = decentPhases(_profile, prediction, _machine);
  const aims = decentAims(_profile, phases);
  const axes = decentAxes(_profile, prediction, aims);
  return { prediction, phases, aims, axes };
}

const BIANCA = decentMachineFromPreset('lelit_bianca');

describe('Decent hand phases', () => {
  // the groupings validated on the 92 de1app / A-Flow profiles
  const expected: Record<string, [string, number[]][]> = {
    'decent-adaptive-v3': [
      ['fill', [0, 1, 2]],
      ['rest', [3]],
      ['step', [4]],
      ['step', [6]],
    ],
    'joe-d-extractamundo-dos': [
      ['fill', [0, 1]],
      ['rest', [2]],
      ['step', [3]],
    ],
    'rao-allonge': [['open', [0, 1]]],
    'damian-lrv3': [
      ['fill', [0, 1]],
      ['step', [2]],
      ['step', [3, 4]],
      ['step', [5, 6]],
      ['step', [7]],
    ],
    'decent-milky-flow': [
      ['fill', [0, 1]],
      ['step', [2]],
    ],
    'decent-gentle-sweet': [
      ['fill', [0, 1]],
      ['step', [2, 3]],
      ['step', [4]],
    ],
  };

  it('groups the built-in profiles into the phases a person follows', () => {
    for (const id of Object.keys(expected)) {
      const { phases } = phasesOf(builtIn(id), BIANCA);
      expect(
        phases.map((p) => [p.kind as string, p.steps] as [string, number[]]),
      )
        .withContext(id)
        .toEqual(expected[id]);
    }
  });

  it('groups the same way on every machine', () => {
    const machines = [
      'lelit_bianca',
      'lelit_bianca_low_flow',
      'e61_flow_control',
      'e61_flow_control_vibe',
    ].map((m) => decentMachineFromPreset(m));
    expect(new Set(machines.map((m) => m.preset)).size).toBe(4);
    for (const id of Object.keys(expected)) {
      for (const m of machines) {
        const { phases } = phasesOf(builtIn(id), m);
        expect(
          phases.map((p) => [p.kind as string, p.steps] as [string, number[]]),
        )
          .withContext(id + ' on ' + m.preset)
          .toEqual(expected[id]);
      }
    }
  });

  it('every step belongs to exactly one phase, in order', () => {
    const profiles = [
      DFlow.defaultProfile(),
      DecentProfileParser.parseText(DFLOW_LA_PAVONI_TCL),
      ...BUILT_IN_DECENT_PROFILES.map((e) => builtIn(e.id)),
    ];
    for (const p of profiles) {
      const { phases } = phasesOf(p, BIANCA);
      const all = phases.flatMap((ph) => ph.steps);
      expect(all)
        .withContext(p.title)
        .toEqual([...all].sort((a, b) => a - b));
      expect(new Set(all).size).toBe(all.length);
    }
  });

  it('aims a fill at its pressure exit, and a rest at 0 bar', () => {
    const { aims } = phasesOf(builtIn('decent-adaptive-v3'), BIANCA);
    // Prefill / Fill / Compressing: watch the gauge reach 3 bar
    expect(aims[1]).toEqual(
      jasmine.objectContaining({ pressure: 3, flow: null, exitIsTarget: true }),
    );
    // Dripping: the water is off – close the valve, towards 0 bar
    expect(aims[3].pressure).toBe(0);
    expect(aims[3].flow).toBeNull();
    // Pressurize (11 bar under a 3.5 ml/s limit until 7.7 bar): aim at 7.7
    expect(aims[4].pressure).toBe(7.7);
  });

  it('puts pressure and flow on one scale, as de1app does', () => {
    for (const e of BUILT_IN_DECENT_PROFILES) {
      const { axes, aims } = phasesOf(builtIn(e.id), BIANCA);
      expect(axes.flow).withContext(e.id).toBe(axes.pressure);
      expect(axes.pressure).toBeGreaterThanOrEqual(10);
      const top = Math.max(
        0,
        ...aims.map((a) => Math.max(a?.flow ?? 0, a?.pressure ?? 0)),
      );
      expect(axes.pressure).withContext(e.id).toBeGreaterThan(top);
    }
  });

  it('says how far to open from the machine’s paddle positions', () => {
    expect(describeDecentPosition(BIANCA, 99).kind).toBe('fully');
    const half = describeDecentPosition(BIANCA, 3.6);
    expect(half.kind).toBe('about');
    expect(half.label).toContain('½');
    expect(describeDecentPosition(BIANCA, 0.5).kind).toBe('little');
  });

  it('ignores an exit that can never happen (flow under 0)', () => {
    const p = builtIn('joe-d-extractamundo-dos');
    // "6 bar": exit_if 1, exit_flow_under 0 in the file
    expect(p.steps[3].exit).toBeUndefined();
    // a profile stored before this rule still has it: following it drops it
    const stored = {
      ...p,
      steps: p.steps.map((st, i) =>
        i === 3
          ? {
              ...st,
              exit: {
                type: 'flow' as const,
                condition: 'under' as const,
                value: 0,
              },
            }
          : st,
      ),
    };
    const tracker = new DecentProfileTracker(stored, { machine: BIANCA });
    expect(tracker.profile.steps[3].exit).toBeUndefined();
    expect(stored.steps[3].exit).toBeDefined();
  });

  it('a soft flow limit is a pressure that falls as the flow rises', () => {
    const t = {
      instant: (k: string, prm?: object) => k + JSON.stringify(prm ?? {}),
    };
    // Extractamundo's 6 bar with a 1 g/s limit and a 3 g/s range
    const step = builtIn('joe-d-extractamundo-dos').steps[3];
    const soft = decentSoftFlowLimit(step);
    expect(soft).toEqual({ limit: 1, range: 3 });
    expect(decentSoftPressure(6, 0.8, soft)).toBe(6);
    expect(decentSoftPressure(6, 2, soft)).toBeCloseTo(4.8, 2);
    expect(decentSoftPressure(6, 3, soft)).toBeCloseTo(2.57, 2);
    expect(decentSoftPressure(6, 4, soft)).toBe(0);
    // the same pressure for a flow whatever the puck: P = f · r with
    // f = applyLimiter(6 / r)
    for (const r of [0.6, 1, 1.5, 2.5]) {
      const f = DecentShotModel.applyLimiter(6 / r, 1, 3);
      expect(decentSoftPressure(6, f, soft)).toBeCloseTo(f * r, 6);
    }
    // the instruction is short: the pressure and where it starts to ease
    const text = describeDecentStepAction(t, step);
    expect(text).toContain('ACTION_HOLD_SOFT');
    expect(text).toContain('SOFT_CURVE_START');
    expect(text).not.toContain('SOFT_CURVE_FIRST');
  });

  it('a pressure limit on a flow step is a plain cap', () => {
    const t = {
      instant: (k: string, prm?: object) => k + JSON.stringify(prm ?? {}),
    };
    // Adaptive's Extraction: 8.6 bar with a 0.6 range – still "don't exceed"
    const step = builtIn('decent-adaptive-v3').steps[6];
    expect(decentSoftFlowLimit(step)).toBeUndefined();
    expect(describeDecentStepAction(t, step)).toContain(
      'ACTION_LIMIT_PRESSURE{"value":"8.6"}',
    );
  });

  it('a soft limit lets the simulated Extractamundo pour run at 2.5–4 g/s', () => {
    const p = builtIn('joe-d-extractamundo-dos');
    const pred = DecentProfileTracker.buildPrediction(p, { machine: BIANCA });
    const tail = pred.curve.filter(
      (c) => c.t >= pred.finishAt - 4 && c.t <= pred.finishAt - 0.5,
    );
    const flow = tail.reduce((a, c) => a + c.flow, 0) / tail.length;
    expect(flow).toBeGreaterThan(2.4);
    expect(flow).toBeLessThan(4);
    // and the limit itself never lets it reach limit + range
    expect(DecentShotModel.applyLimiter(50, 1, 3)).toBeLessThan(4);
  });
});

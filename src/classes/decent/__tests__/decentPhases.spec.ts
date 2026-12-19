import { BUILT_IN_DECENT_PROFILES } from '../builtInDecentProfiles';
import {
  decentMachineFromPreset,
  describeDecentPosition,
  IDecentMachineSettings,
} from '../decentMachine';
import { decentAims, decentAxes, decentPhases } from '../decentPhases';
import { IDecentProfile } from '../decentProfile';
import { DecentProfileParser } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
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

  it('aims a fill at its pressure exit, and rests at nothing', () => {
    const { aims } = phasesOf(builtIn('decent-adaptive-v3'), BIANCA);
    // Prefill / Fill / Compressing: watch the gauge reach 3 bar
    expect(aims[1]).toEqual(
      jasmine.objectContaining({ pressure: 3, flow: null, exitIsTarget: true }),
    );
    // Dripping: no target
    expect(aims[3].pressure).toBeNull();
    expect(aims[3].flow).toBeNull();
    // Pressurize (11 bar under a 3.5 ml/s limit until 7.7 bar): aim at 7.7
    expect(aims[4].pressure).toBe(7.7);
  });

  it('scales the flow axis per profile and keeps the pressure axis at 10+', () => {
    for (const e of BUILT_IN_DECENT_PROFILES) {
      const { axes, aims } = phasesOf(builtIn(e.id), BIANCA);
      expect(axes.pressure).toBeGreaterThanOrEqual(10);
      const maxFlow = Math.max(0, ...aims.map((a) => a?.flow ?? 0));
      expect(axes.flow).withContext(e.id).toBeGreaterThan(maxFlow);
    }
  });

  it('says how far to open from the machine’s paddle positions', () => {
    expect(describeDecentPosition(BIANCA, 99).kind).toBe('fully');
    const half = describeDecentPosition(BIANCA, 3.6);
    expect(half.kind).toBe('about');
    expect(half.label).toContain('½');
    expect(describeDecentPosition(BIANCA, 0.5).kind).toBe('little');
  });
});

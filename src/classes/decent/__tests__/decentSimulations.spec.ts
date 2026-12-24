import {
  BUILT_IN_DECENT_CLEANING,
  BUILT_IN_DECENT_PROFILES,
} from '../builtInDecentProfiles';
import { decentCalibrationProfile } from '../decentCalibration';
import {
  decentAddLearning,
  decentEffectiveMachine,
  decentMachineFromPreset,
} from '../decentMachine';
import { IDecentProfile } from '../decentProfile';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DecentProfileParser } from '../decentProfileParser';
import { DFlow, DFLOW_FLAVOUR_PRESETS } from '../dFlow';

describe('every built-in profile still simulates to the end (by hand, learned machine)', () => {
  const m = decentMachineFromPreset('lelit_bianca');
  decentAddLearning(m, 'b1', {
    delay: [0.7],
    flowCutLag: [0.5],
    fillVolume: [30],
    preHoldPos: [0.25],
    maxFlow: [6.2],
  });
  const machine = decentEffectiveMachine(m);
  const profiles: [string, IDecentProfile][] = [
    ...BUILT_IN_DECENT_PROFILES.map(
      (e) =>
        [e.id, DecentProfileParser.parseText(e.tcl)] as [
          string,
          IDecentProfile,
        ],
    ),
    ...BUILT_IN_DECENT_CLEANING.map(
      (e) =>
        [e.id, DecentProfileParser.parseText(e.tcl)] as [
          string,
          IDecentProfile,
        ],
    ),
    ...DFLOW_FLAVOUR_PRESETS.map(
      (k) =>
        ['dflow-' + k.id, DFlow.presetProfile(k.id as 'fruit')] as [
          string,
          IDecentProfile,
        ],
    ),
    ['cal-water', decentCalibrationProfile('water')],
    ['cal-blind', decentCalibrationProfile('blind')],
  ];
  for (const [id, p] of profiles) {
    it(id, () => {
      jasmine.clock().install();
      jasmine.clock().mockDate(new Date(2026, 0, 1, 12, 0, 0));
      try {
        let now = 0;
        const cues: string[] = [];
        const s = new DecentProfileLiveSession(p, {
          machine: machine,
          simulate: true,
          puck: { dose: 16 },
          getElapsedSeconds: () => now,
          onCue: (c) => cues.push(c.kind),
        });
        s.start();
        for (let i = 0; i < 1500 && !s.state.finished; i++) {
          now += 0.1;
          jasmine.clock().tick(100);
        }
        for (let i = 0; i < 100; i++) {
          now += 0.1;
          jasmine.clock().tick(100);
        }
        expect(s.state.finished).toBeTrue();
        expect(cues[cues.length - 1]).toBe('finished');
        expect(s.learnHold()).toBeUndefined();
        expect(s.shotNotes.length).toBe(0);
        s.destroy();
      } finally {
        jasmine.clock().uninstall();
      }
    });
  }
});

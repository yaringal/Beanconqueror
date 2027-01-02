import { BrewBrewingGraphComponent } from './brew-brewing-graph.component';

// What a run measured reaches the machine when its brew is saved – also when
// Save comes after the run finished but before it settled (2 Jan: the third
// flow calibration, saved 2 s after its last step, taught nothing).
describe('BrewBrewingGraphComponent – learning on save', () => {
  const make = () => {
    const stored: any = {
      config: { uuid: 'p' },
      type: 'X',
      decent_machine: {},
    };
    const c: any = Object.create(BrewBrewingGraphComponent.prototype);
    c.isDetail = false;
    c.decentReplaying = false;
    c.uiLog = { log: () => {}, error: () => {} };
    c.data = { getPreparation: () => undefined };
    c.decentStoredPreparation = () => stored;
    c.uiPreparationStorage = { update: async () => {} };
    let reads = 0;
    c.decentSession = {
      state: { finished: true },
      profile: { calibration: 'water' },
      learnCalibration: () => {
        reads++;
        return { pos25: [1.6] };
      },
    };
    return { c, stored, reads: () => reads };
  };

  it('reads a finished run that had not settled yet, once', async () => {
    const { c, stored, reads } = make();
    await c.decentCommitLearning('b1');
    expect(reads()).toBe(1);
    expect(stored.decent_machine.learned?.pos25).toEqual([1.6]);
    await c.decentCommitLearning('b1');
    expect(reads()).toBe(1);
  });

  it('does not read it again when it had settled before the save', async () => {
    const { c, reads } = make();
    c.decentLearnFromShot(c.decentSession);
    await c.decentCommitLearning('b1');
    expect(reads()).toBe(1);
  });

  it('reads nothing from a run still going', async () => {
    const { c, reads } = make();
    c.decentSession.state.finished = false;
    await c.decentCommitLearning('b1');
    expect(reads()).toBe(0);
  });
});

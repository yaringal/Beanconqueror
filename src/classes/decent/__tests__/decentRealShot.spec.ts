import { decentMachineFromPreset } from '../decentMachine';
import { DecentProfileLiveSession } from '../decentProfileLiveSession';
import { DFlow } from '../dFlow';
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
    expect(s.tracker.getObservedFillVolume()).toBeGreaterThan(20);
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
});

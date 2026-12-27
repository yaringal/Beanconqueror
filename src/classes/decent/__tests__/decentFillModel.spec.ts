import {
  decentFillModel,
  decentFillPoints,
  decentGrindNumber,
  decentRobustFills,
} from '../decentFillModel';
import {
  decentEffectiveMachine,
  decentMachineFromPreset,
} from '../decentMachine';

describe('the fill by grind and dose', () => {
  const brews: { [id: string]: any } = {};
  const machineWith = (_shots: [string, number, string, number][]) => {
    const m = decentMachineFromPreset('lelit_bianca');
    m.learnedBy = {};
    m.learned = { fillVolume: [] } as any;
    for (const [id, fill, grind, dose] of _shots) {
      m.learnedBy[id] = { fillVolume: [fill] };
      (m.learned as any).fillVolume.push(fill);
      brews[id] = { grind_size: grind, grind_weight: dose };
    }
    return m;
  };

  it('reads grind settings as numbers', () => {
    expect(decentGrindNumber('8')).toBe(8);
    expect(decentGrindNumber('8,5')).toBe(8.5);
    expect(decentGrindNumber('')).toBeNaN();
    expect(decentGrindNumber('2.3.4')).toBeNaN();
  });

  it('leaves out a fill gone wrong (a late timer: 6 ml among 28s)', () => {
    expect(decentRobustFills([26, 28, 6.3, 30, 29])).toEqual([26, 28, 30, 29]);
    const m = machineWith([
      ['a', 26, '8', 15],
      ['b', 28, '8', 15],
      ['c', 6.3, '8', 15],
      ['d', 30, '8', 15],
    ]);
    expect(decentEffectiveMachine(m).learnedFillVolume).toBe(28);
  });

  it('predicts by grind once two settings have two shots each, and says where shots are missing', () => {
    const m = machineWith([
      ['a', 26, '7', 15],
      ['b', 27, '7', 15],
      ['c', 30, '8', 15],
      ['d', 31, '8', 15],
      ['e', 34, '9', 15],
    ]);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    expect(model.perGrind).toBeGreaterThan(3);
    expect(model.perDose).toBeUndefined();
    expect(model.cells.map((c) => c.n)).toEqual([2, 2, 1]);
    const at9 = model.predict(9, 15);
    expect(at9.source).toBe('model');
    expect(at9.value).toBeGreaterThan(32);
    // far outside the shots seen: the average
    expect(model.predict(14, 15).source).toBe('median');
    // a saved shot leaves itself out
    expect(decentFillPoints(m, (id) => brews[id], 'e').length).toBe(4);
  });

  it('uses the average until there is enough to fit', () => {
    const m = machineWith([
      ['a', 26, '8', 15],
      ['b', 28, '8', 15],
      ['c', 30, '9', 15],
    ]);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    expect(model.perGrind).toBeUndefined();
    expect(model.predict(9, 15)).toEqual({ value: 28, source: 'median' });
  });
});

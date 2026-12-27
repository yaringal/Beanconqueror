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
  const machineWith = (_shots: [string, number, string, number, string?][]) => {
    const m = decentMachineFromPreset('lelit_bianca');
    m.learnedBy = {};
    m.learned = { fillVolume: [] } as any;
    for (const [id, fill, grind, dose, bean] of _shots) {
      m.learnedBy[id] = { fillVolume: [fill] };
      (m.learned as any).fillVolume.push(fill);
      brews[id] = { grind_size: grind, grind_weight: dose, bean: bean ?? 'g' };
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

  // the shots so far (27 Dec dry run): two beans, a grind each
  const DRY_RUN: [string, number, string, number, string][] = [
    ['b12', 27.5, '12', 15, 'billy'],
    ['b13', 34.8, '13', 15, 'billy'],
    ['b14', 37.9, '14', 15, 'billy'],
    ['g7', 24.7, '7', 15, 'guat'],
    ['g8', 29.7, '8', 15, 'guat'],
    ['g9', 31.6, '9', 15, 'guat'],
  ];

  it('shares the change per grind step between beans, each bean on its own level', () => {
    const m = machineWith(DRY_RUN);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    // within each bean: +5.2 (Billy-Bob) and +3.45 (Guatemala) per step
    expect(model.perGrind).toBeGreaterThan(4);
    expect(model.perGrind).toBeLessThan(4.6);
    expect(model.perDose).toBeUndefined();
    const g9 = model.predict(9, 15, 'guat');
    expect(g9.source).toBe('model');
    expect(Math.abs(g9.value - 31.6)).toBeLessThan(2);
    const b13 = model.predict(13, 15, 'billy');
    expect(Math.abs(b13.value - 34.8)).toBeLessThan(2);
    // pooled across beans the slope would be ~1 ml: not used
    // a bean without shots: the average; far from a bean's shots: its own
    expect(model.predict(9, 15, 'new').source).toBe('median');
    expect(model.predict(3, 15, 'guat').source).toBe('bean');
    expect(model.beans.length).toBe(2);
    // a saved shot leaves itself out
    expect(decentFillPoints(m, (id) => brews[id], 'g9').length).toBe(5);
  });

  it("uses the bean's own fills until it has 3 shots across 2 grinds", () => {
    const m = machineWith([
      ['a', 26, '8', 15],
      ['b', 30, '9', 15],
    ]);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    expect(model.perGrind).toBeUndefined();
    expect(model.predict(9, 15, 'g')).toEqual({ value: 28, source: 'bean' });
  });
});

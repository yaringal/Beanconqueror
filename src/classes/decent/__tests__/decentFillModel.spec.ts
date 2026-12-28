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

  it("follows each bean's own averages, straight between its grinds", () => {
    const m = machineWith(DRY_RUN);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    // the shared slope, compared within each bean: ~4.3 ml per step
    expect(model.perGrind).toBeGreaterThan(4);
    expect(model.perGrind).toBeLessThan(4.6);
    // at a grind shot: its average; between: straight between them
    expect(model.predict(9, 15, 'guat').value).toBeCloseTo(31.6, 5);
    expect(model.predict(8.5, 15, 'guat').value).toBeCloseTo(30.65, 5);
    // past the grinds: the end segment's slope carries on (8→9: +1.9)
    expect(model.predict(10, 15, 'guat').value).toBeCloseTo(33.5, 5);
    // too far: the bean's average; a bean without shots: everyone's
    expect(model.predict(12, 15, 'guat').source).toBe('bean');
    expect(model.predict(9, 15, 'new').source).toBe('median');
    // a saved shot leaves itself out
    expect(decentFillPoints(m, (id) => brews[id], 'g9').length).toBe(5);
  });

  it('carries no backwards slope past the grinds, and at most twice the shared one', () => {
    const m = machineWith([
      ...DRY_RUN,
      // a bean whose two shots run backwards (noise), and one at one grind
      ['n5', 30, '5', 15, 'noisy'],
      ['n6', 28, '6', 15, 'noisy'],
      ['s3', 25, '3', 15, 'single'],
    ]);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    // between its shots: as measured
    expect(model.predict(5.5, 15, 'noisy').value).toBeCloseTo(29, 5);
    // beyond: flat, never less water for coarser
    expect(model.predict(7, 15, 'noisy').value).toBeCloseTo(28, 5);
    // one grind: the shared slope
    const k = model.perGrind;
    expect(model.predict(4, 15, 'single').value).toBeCloseTo(25 + k, 5);
    // repeats show how much fills vary
    const m2 = machineWith([
      ['r1', 30, '8', 15, 'rep'],
      ['r2', 32, '8', 15, 'rep'],
    ]);
    const cell = decentFillModel(decentFillPoints(m2, (id) => brews[id]))
      .cells[0];
    expect(cell.fill).toBe(31);
    expect(cell.spread).toBeCloseTo(Math.SQRT2, 5);
  });

  it('needs 3 shots of a bean across 2 grinds for a shared slope', () => {
    const m = machineWith([
      ['a', 26, '8', 15],
      ['b', 30, '9', 15],
    ]);
    const model = decentFillModel(decentFillPoints(m, (id) => brews[id]));
    expect(model.perGrind).toBeUndefined();
    // two grinds, one shot each: straight between them, no shared slope
    expect(model.predict(8.5, 15, 'g')).toEqual({ value: 28, source: 'model' });
    expect(model.predict(9.5, 15, 'g').value).toBe(32);
  });

  it('the resistance: coarser never more, values kept as they are', () => {
    const m = decentMachineFromPreset('lelit_bianca');
    m.learnedBy = {
      a: { earlyResistance: [3.8] },
      b: { earlyResistance: [1.5] },
      c: { earlyResistance: [1.6] },
    } as any;
    const br: any = {
      a: { grind_size: '8', grind_weight: 15, bean: 'g' },
      b: { grind_size: '8', grind_weight: 15, bean: 'g' },
      c: { grind_size: '9', grind_weight: 15, bean: 'g' },
    };
    const model = decentFillModel(
      decentFillPoints(m, (id) => br[id], undefined, 'earlyResistance'),
      { direction: -1, robust: false },
    );
    expect(model.n).toBe(3);
    // 8 averages 2.65; 9 is 1.6; past 9 the line keeps falling, not rising
    expect(model.predict(8, 15, 'g').value).toBeCloseTo(2.65, 5);
    expect(model.predict(10, 15, 'g').value).toBeLessThan(1.6);
  });
});

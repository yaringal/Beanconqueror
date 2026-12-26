import { DecentCrosshair } from '../decentCrosshair';

describe('DecentCrosshair', () => {
  it('reads a line between its points, nothing outside it', () => {
    const d = (s: number) => new Date(1000 * s);
    const trace = { x: [d(0), d(2), null, d(4)], y: [0, 4, null, 8] };
    expect(DecentCrosshair.at(trace, 1000)).toBe(2);
    expect(DecentCrosshair.at(trace, 2000)).toBe(4);
    expect(DecentCrosshair.at(trace, 3000)).toBe(6);
    expect(DecentCrosshair.at(trace, 5000)).toBeUndefined();
    expect(DecentCrosshair.at({ x: [], y: [] }, 0)).toBeUndefined();
  });
});

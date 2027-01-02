import { decentRecordedSamples, decentTimerSecond } from '../decentRecorded';

describe('decentRecordedSamples', () => {
  const w = (ts: string, bt: string, g: number) => ({
    timestamp: ts,
    brew_time: bt,
    actual_weight: g,
  });
  const read = (e: any) => ({ weight: e.actual_weight });

  it('orders by clock time: "11.10" (10th reading) comes after "11.9"', () => {
    const s = decentRecordedSamples([
      [
        [
          w('08:38:44.398', '11.8', 1),
          w('08:38:44.484', '11.9', 2),
          w('08:38:44.607', '11.10', 3),
          w('08:38:44.694', '12.1', 4),
        ],
        read,
      ],
    ]);
    expect(s.map((x) => x.weight)).toEqual([1, 2, 3, 4]);
    expect(s[0].t).toBe(11);
    expect(s[3].t).toBeCloseTo(11.296, 3);
  });

  it('ignores a first reading still on the last shot’s timer ("7.10")', () => {
    // 2 Jan calibration: the first reading kept the old timer, the rest
    // count from 0 – the shot starts at 0, not 7 s in
    const s = decentRecordedSamples([
      [
        [
          w('13:14:44.227', '7.10', 0),
          w('13:14:44.320', '0.1', 0),
          w('13:14:44.443', '0.2', 0),
          w('13:14:44.537', '0.3', 0),
          w('13:14:45.342', '1.1', 1),
        ],
        read,
      ],
    ]);
    expect(s[0].t).toBe(0);
    expect(s[4].t).toBeCloseTo(1.115, 3);
  });

  it('works with a millisecond timer ("12.345.3") and across midnight', () => {
    expect(decentTimerSecond('12.345.3')).toBe(12);
    const s = decentRecordedSamples([
      [[w('23:59:59.900', '0.1', 1), w('00:00:00.100', '0.345.2', 2)], read],
    ]);
    expect(s[1].t - s[0].t).toBeCloseTo(0.2, 3);
  });
});

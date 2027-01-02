/**
 * A saved brew's readings as seconds into the shot, for replaying it.
 *
 * "brew_time" is "<timer seconds>.<reading in that second>": "12.10" is the
 * 10th reading in second 12 (not 12.1 s), and with the timer showing
 * milliseconds the seconds part has decimals too ("12.345.3"). So the time
 * comes from each reading's clock time ("HH:mm:ss.SSS"), counted from the
 * earliest reading, whose timer second anchors it.
 */
export interface IDecentRecordedSample {
  t: number;
  weight?: number;
  flow?: number;
  pressure?: number;
}

type Read = (_e: any) => Omit<IDecentRecordedSample, 't'>;

/** "HH:mm:ss(.SSS)" → milliseconds since midnight (NaN if not a time). */
export function decentClockMs(_ts: unknown): number {
  const m = /^(\d{1,2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?/.exec(
    String(_ts ?? ''),
  );
  if (!m) return NaN;
  const ms = m[4] ? Number((m[4] + '00').slice(0, 3)) : 0;
  return (Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3])) * 1000 + ms;
}

/** The timer's whole second in a brew_time ("12.10", "12.345.3" → 12). */
export function decentTimerSecond(_bt: unknown): number {
  const n = parseFloat(String(_bt ?? ''));
  return Number.isFinite(n) ? Math.floor(n) : NaN;
}

export function decentRecordedSamples(
  _series: [any[], Read][],
): IDecentRecordedSample[] {
  let t0Clock = Infinity;
  let t0Second = 0;
  for (const [list] of _series) {
    const c = decentClockMs(list?.[0]?.timestamp);
    if (Number.isFinite(c) && c < t0Clock) {
      t0Clock = c;
      t0Second = decentTimerSecond(list[0]?.brew_time) || 0;
    }
  }
  const DAY = 24 * 3600 * 1000;
  const clock = (_e: any) => {
    const c = decentClockMs(_e?.timestamp);
    // a shot across midnight
    return Number.isFinite(c) && c < t0Clock - DAY / 2 ? c + DAY : c;
  };
  // The first reading can still carry the last shot's timer ("7.10" before
  // the timer was reset to 0): anchor on what most readings say instead,
  // when the first one is more than a second and a half away from them
  const offsets: number[] = [];
  for (const [list] of _series) {
    for (const e of list ?? []) {
      const c = clock(e);
      const sec = decentTimerSecond(e?.brew_time);
      if (Number.isFinite(c) && Number.isFinite(sec)) {
        offsets.push(sec - (c - t0Clock) / 1000);
      }
    }
  }
  if (offsets.length >= 3) {
    offsets.sort((a, b) => a - b);
    const mid = offsets[Math.floor(offsets.length / 2)];
    if (Math.abs(t0Second - mid) > 1.5) t0Second = Math.max(0, Math.round(mid));
  }
  const out: IDecentRecordedSample[] = [];
  for (const [list, read] of _series) {
    for (const e of list ?? []) {
      const c = clock(e);
      const t =
        Number.isFinite(c) && Number.isFinite(t0Clock)
          ? t0Second + (c - t0Clock) / 1000
          : decentTimerSecond(e?.brew_time);
      if (Number.isFinite(t)) out.push({ t, ...read(e) });
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

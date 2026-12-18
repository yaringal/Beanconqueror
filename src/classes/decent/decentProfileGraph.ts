import { BrewFlow } from '../brew/brewFlow';
import { IDecentProfile } from './decentProfile';
import {
  DecentProfileTracker,
  IDecentTargetPoint,
  IDecentTrackerOptions,
} from './decentProfileTracker';

/**
 * Conversion helpers between Decent profile target curves and the data
 * structures Beanconqueror's charts already understand.
 */
export class DecentProfileGraph {
  /**
   * A static BrewFlow of the nominal profile, so a Decent profile stored as a
   * Graph shows up in every existing graph card / detail view.
   * Pressure = pressure target (or the pressure limit on flow steps),
   * flow = flow target (or the flow limit on pressure steps),
   * weight = estimated cup weight.
   */
  public static toPreviewBrewFlow(
    _profile: IDecentProfile,
    _options?: IDecentTrackerOptions,
  ): BrewFlow {
    const points = DecentProfileTracker.buildPreview(_profile, _options);
    const flow = new BrewFlow();
    for (const p of DecentProfileGraph.resample(points, 0.5)) {
      const timestamp = DecentProfileGraph.timestamp(p.t);
      const brewTime = p.t.toFixed(1);
      // Only the quantity the step controls is drawn; the other one is a
      // gap (null), so a pressure step shows no flow line and vice versa.
      flow.pressureFlow.push({
        actual_pressure: p.pressure,
        old_pressure: p.pressure,
        brew_time: brewTime,
        timestamp: timestamp,
      });
      const weight = p.estWeight ?? 0;
      flow.weight.push({
        timestamp: timestamp,
        brew_time: brewTime,
        actual_weight: weight,
        old_weight: weight,
        actual_smoothed_weight: weight,
        old_smoothed_weight: weight,
        calculated_real_flow: p.flow,
        not_mutated_weight: weight,
      });
      // Flow goes into the per-second flow line: that is the line the flow
      // axis is coloured for, so line and axis share a colour.
      flow.waterFlow.push({
        brew_time: brewTime,
        timestamp: timestamp,
        value: p.flow,
      });
    }
    return flow;
  }

  /**
   * Turn target points into plotly x/y arrays. x is a Date relative to the
   * start of today – the convention every Beanconqueror brew chart uses.
   * `null` y values break the line (e.g. pressure target during flow steps).
   */
  public static toXY(
    _points: IDecentTargetPoint[],
    _key: 'pressure' | 'flow' | 'pressureLimit' | 'flowLimit',
    _dayStart: number,
  ): { x: Date[]; y: (number | null)[] } {
    const x: Date[] = [];
    const y: (number | null)[] = [];
    let lastWasNull = true;
    for (const p of _points) {
      const v = p[_key];
      if (v === null || v === undefined) {
        if (!lastWasNull) {
          x.push(new Date(_dayStart + p.t * 1000));
          y.push(null);
        }
        lastWasNull = true;
        continue;
      }
      x.push(new Date(_dayStart + p.t * 1000));
      y.push(v);
      lastWasNull = false;
    }
    return { x, y };
  }

  /** Linear resampling of the piecewise-linear target curve. */
  public static resample(
    _points: IDecentTargetPoint[],
    _dt: number,
  ): IDecentTargetPoint[] {
    if (_points.length === 0) {
      return [];
    }
    const out: IDecentTargetPoint[] = [];
    const end = _points[_points.length - 1].t;
    let seg = 0;
    for (let t = _points[0].t; t <= end + 1e-9; t += _dt) {
      while (seg < _points.length - 2 && _points[seg + 1].t <= t) {
        // stay on the later of two points sharing a timestamp (step jump)
        seg++;
      }
      const a = _points[seg];
      const b = _points[Math.min(seg + 1, _points.length - 1)];
      const span = b.t - a.t;
      const f = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 1;
      const lerp = (k: keyof IDecentTargetPoint): number | null => {
        const va = a[k];
        const vb = b[k];
        if (va === null || va === undefined) {
          return f >= 1 && vb !== undefined ? vb : null;
        }
        if (vb === null || vb === undefined) {
          return f >= 1 ? null : va;
        }
        return Math.round((va + (vb - va) * f) * 100) / 100;
      };
      out.push({
        t: Math.round(t * 100) / 100,
        pressure: lerp('pressure'),
        flow: lerp('flow'),
        pressureLimit: lerp('pressureLimit'),
        flowLimit: lerp('flowLimit'),
        estWeight: lerp('estWeight') ?? undefined,
        step: a.step,
      });
    }
    return out;
  }

  private static timestamp(_seconds: number): string {
    const ms = Math.round(_seconds * 1000);
    const h = Math.floor(ms / 3600000);
    const m = Math.floor((ms % 3600000) / 60000);
    const s = Math.floor((ms % 60000) / 1000);
    const milli = ms % 1000;
    const pad = (n: number, l = 2) => String(n).padStart(l, '0');
    return `${pad(h)}:${pad(m)}:${pad(s)}.${pad(milli, 3)}`;
  }
}

import type { IDecentMachineSettings } from './decentMachine';

/**
 * The water before the pressure builds, by grind and dose: each saved shot's
 * measured fill (machine.learnedBy) with the grind setting, dose and bean of
 * its brew. A finer or coarser puck takes a different amount, so one average
 * cues the close-down early or late. Per bean: the average at each grind
 * shot, straight between them, the end slope carried a little beyond; a
 * slope shared by the beans for a bean shot at one grind. The settings show
 * the shots behind it, and where they are missing.
 */
export interface IDecentFillPoint {
  brewId: string;
  fill: number;
  /** grind setting as a number (NaN when the brew has none) */
  grind: number;
  /** dose in g (NaN when the brew has none) */
  dose: number;
  /** the brew's bean (uuid; '' when none): grind numbers mean different
   * pucks for different beans */
  bean: string;
}

export interface IDecentFillCell {
  bean: string;
  grind: number;
  dose: number;
  n: number;
  /** mean fill (ml) */
  fill: number;
  /** how much the fills at this cell vary (sample SD, 2 shots or more) */
  spread?: number;
}

/** A bean's average fill at each grind it was shot at (doses together). */
export interface IDecentFillLevel {
  grind: number;
  fill: number;
  n: number;
  spread?: number;
}

export interface IDecentFillPrediction {
  value: number;
  /**
   * model: the bean's curve at this grind (its averages, straight between
   * them, the end slope a little beyond); bean: the bean's own average (far
   * from its shots, or one grind and no shared slope); median: no shots of
   * this bean
   */
  source: 'model' | 'bean' | 'median';
}

export interface IDecentFillModel {
  /** points used (after dropping outliers) */
  n: number;
  /** points dropped as outliers */
  dropped: IDecentFillPoint[];
  median: number;
  /** ml per grind step (+: a higher setting number takes more), shared by
   * the beans */
  perGrind?: number;
  /** ml per g of dose, shared by the beans */
  perDose?: number;
  /** per bean: its shots' grind range */
  beans: {
    bean: string;
    n: number;
    grinds: [number, number];
    /** the averages the curve goes through, by grind */
    levels: IDecentFillLevel[];
  }[];
  cells: IDecentFillCell[];
  predict(
    _grind: number,
    _dose: number,
    _bean?: string,
  ): IDecentFillPrediction | undefined;
}

export interface IDecentBrewLike {
  grind_size?: string;
  grind_weight?: number;
  bean?: string;
}

/** A grind setting as a number: "8", "8.5", "8,5" (NaN otherwise). */
export function decentGrindNumber(_g: unknown): number {
  if (_g === undefined || _g === null) return NaN;
  const t = String(_g).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(t)) return NaN;
  return parseFloat(t);
}

/**
 * Each saved shot's measured fill (or another value learned per shot – the
 * puck's resistance at the start: `_key`), with its brew's grind, dose and
 * bean. (The value is in `fill`, whatever it measures.)
 */
export function decentFillPoints(
  _machine: IDecentMachineSettings,
  _brew: (_id: string) => IDecentBrewLike | undefined,
  _exclude?: string,
  _key: 'fillVolume' | 'earlyResistance' = 'fillVolume',
): IDecentFillPoint[] {
  const out: IDecentFillPoint[] = [];
  const by = _machine?.learnedBy ?? {};
  for (const id of Object.keys(by)) {
    if (id === _exclude) continue;
    const fills = ((by[id] as any)?.[_key] ?? []).filter(Number.isFinite);
    if (!fills.length) continue;
    let b: IDecentBrewLike | undefined;
    try {
      b = _brew(id);
    } catch {
      b = undefined;
    }
    const grind = decentGrindNumber(b?.grind_size);
    const dose = Number(b?.grind_weight) > 0 ? Number(b.grind_weight) : NaN;
    for (const f of fills) {
      out.push({
        brewId: id,
        fill: f,
        grind: grind,
        dose: dose,
        bean: b?.bean ?? '',
      });
    }
  }
  return out;
}

function median(_v: number[]): number {
  const v = _v.filter(Number.isFinite).sort((a, b) => a - b);
  if (!v.length) return NaN;
  const i = Math.floor(v.length / 2);
  return v.length % 2 ? v[i] : (v[i - 1] + v[i]) / 2;
}

/**
 * Fills far from the rest – under half or over twice the median – are
 * measurements gone wrong (a timer started late, a shot pulled twice), not
 * a puck: left out. Needs 3 or more to tell.
 */
export function decentRobustFills(_v: number[]): number[] {
  const v = _v.filter(Number.isFinite);
  if (v.length < 3) return v;
  const m = median(v);
  return v.filter((x) => x >= m * 0.5 && x <= m * 2);
}

const mean = (_v: number[]) => _v.reduce((s, x) => s + x, 0) / _v.length;
const spread = (_v: number[]) => {
  if (_v.length < 2) return undefined;
  const m = mean(_v);
  return Math.sqrt(_v.reduce((s, x) => s + (x - m) ** 2, 0) / (_v.length - 1));
};
/** how far past a bean's grinds its curve carries on */
export const DECENT_FILL_REACH = 2;

/**
 * Each bean has its own level, the change per grind step (and per g of
 * dose) is shared: compared within each bean (its shots about its own
 * mean), so a bean shot at 12–14 and another at 7–9 don't make a slope
 * between them. A slope needs 3 shots in beans shot at 2 grinds or more.
 */
export function decentFillModel(
  _points: IDecentFillPoint[],
  /**
   * direction: +1 – coarser never less (the fill); −1 – coarser never more
   * (the puck's resistance). robust: leave out values far from the rest
   * (a fill gone wrong; a resistance differs that much between grinds)
   */
  _opts: { direction?: 1 | -1; robust?: boolean } = {},
): IDecentFillModel | undefined {
  const dir = _opts.direction ?? 1;
  const all = (_points ?? []).filter((p) => Number.isFinite(p.fill));
  if (!all.length) return undefined;
  const keep = new Set(
    _opts.robust === false
      ? all.map((p) => p.fill)
      : decentRobustFills(all.map((p) => p.fill)),
  );
  const pts = all.filter((p) => keep.has(p.fill));
  const dropped = all.filter((p) => !keep.has(p.fill));
  const med = median(pts.map((p) => p.fill));

  const graded = pts.filter((p) => Number.isFinite(p.grind));
  const byBean = new Map<string, IDecentFillPoint[]>();
  for (const p of graded) {
    byBean.set(p.bean, [...(byBean.get(p.bean) ?? []), p]);
  }

  // the shots so far, by bean, grind and dose
  const cellMap = new Map<string, IDecentFillPoint[]>();
  for (const p of graded) {
    const k = [p.bean, p.grind, Number.isFinite(p.dose) ? p.dose : ''].join(
      '|',
    );
    cellMap.set(k, [...(cellMap.get(k) ?? []), p]);
  }
  const cells: IDecentFillCell[] = [...cellMap.values()]
    .map((c) => ({
      bean: c[0].bean,
      grind: c[0].grind,
      dose: c[0].dose,
      n: c.length,
      fill: mean(c.map((p) => p.fill)),
      spread: spread(c.map((p) => p.fill)),
    }))
    .sort(
      (a, b) =>
        a.bean.localeCompare(b.bean) || a.grind - b.grind || a.dose - b.dose,
    );
  const beans = [...byBean.entries()].map(([bean, ps]) => {
    const at = new Map<number, number[]>();
    for (const p of ps) at.set(p.grind, [...(at.get(p.grind) ?? []), p.fill]);
    const levels: IDecentFillLevel[] = [...at.entries()]
      .map(([g, f]) => ({
        grind: g,
        fill: mean(f),
        n: f.length,
        spread: spread(f),
      }))
      .sort((a, b) => a.grind - b.grind);
    return {
      bean: bean,
      n: ps.length,
      grinds: [levels[0].grind, levels[levels.length - 1].grind] as [
        number,
        number,
      ],
      levels: levels,
    };
  });

  // within-bean deviations: grind, dose, fill about each bean's means
  const multi = [...byBean.values()].filter(
    (ps) => new Set(ps.map((p) => p.grind)).size >= 2,
  );
  const dev: { g: number; d: number; f: number }[] = [];
  let doseKnown = true;
  for (const ps of multi) {
    const gm = mean(ps.map((p) => p.grind));
    const fm = mean(ps.map((p) => p.fill));
    const ds = ps.map((p) => p.dose);
    if (ds.some((d) => !Number.isFinite(d))) doseKnown = false;
    const dm = doseKnown ? mean(ds) : 0;
    for (const p of ps) {
      dev.push({
        g: p.grind - gm,
        d: doseKnown ? p.dose - dm : 0,
        f: p.fill - fm,
      });
    }
  }
  let perGrind: number | undefined;
  let perDose: number | undefined;
  if (dev.length >= 3) {
    const sgg = dev.reduce((s, x) => s + x.g * x.g, 0);
    const sgf = dev.reduce((s, x) => s + x.g * x.f, 0);
    const sdd = dev.reduce((s, x) => s + x.d * x.d, 0);
    const sgd = dev.reduce((s, x) => s + x.g * x.d, 0);
    const sdf = dev.reduce((s, x) => s + x.d * x.f, 0);
    // the dose once it varies within the beans (6 shots or more)
    const det = sgg * sdd - sgd * sgd;
    if (doseKnown && dev.length >= 6 && sdd > 0.01 && Math.abs(det) > 1e-9) {
      perGrind = (sgf * sdd - sdf * sgd) / det;
      perDose = (sdf * sgg - sgf * sgd) / det;
    } else if (sgg > 1e-9) {
      perGrind = sgf / sgg;
    }
  }

  const lo = Math.min(...pts.map((p) => p.fill));
  const hi = Math.max(...pts.map((p) => p.fill));
  return {
    n: pts.length,
    dropped: dropped,
    median: med,
    perGrind: perGrind,
    perDose: perDose,
    beans: beans,
    cells: cells,
    predict: (_grind: number, _dose: number, _bean?: string) => {
      if (!Number.isFinite(med)) return undefined;
      const b = beans.find((x) => x.bean === (_bean ?? ''));
      if (!b) return { value: med, source: 'median' };
      const lv = b.levels;
      const own = mean(byBean.get(b.bean).map((p) => p.fill));
      if (
        !Number.isFinite(_grind) ||
        _grind < b.grinds[0] - DECENT_FILL_REACH ||
        _grind > b.grinds[1] + DECENT_FILL_REACH
      ) {
        return { value: own, source: 'bean' };
      }
      // beyond the bean's grinds: the end segment's slope (or the shared
      // one, for a bean shot at one grind), never less water for coarser
      // and at most twice the shared slope – one noisy shot isn't carried
      const carry = (_seg: number | undefined) => {
        let k = _seg ?? perGrind;
        if (k === undefined) return undefined;
        // (along the direction: never the wrong way)
        k = dir * Math.max(0, dir * k);
        if (perGrind !== undefined && dir * perGrind > 0) {
          k = dir * Math.min(dir * k, 2 * dir * perGrind);
        }
        return k;
      };
      const seg = (_a: IDecentFillLevel, _b: IDecentFillLevel) =>
        (_b.fill - _a.fill) / (_b.grind - _a.grind);
      let v: number;
      if (_grind <= lv[0].grind) {
        const k = carry(lv.length > 1 ? seg(lv[0], lv[1]) : undefined);
        if (k === undefined && _grind !== lv[0].grind) {
          return { value: own, source: 'bean' };
        }
        v = lv[0].fill - (k ?? 0) * (lv[0].grind - _grind);
      } else if (_grind >= lv[lv.length - 1].grind) {
        const z = lv.length - 1;
        const k = carry(z > 0 ? seg(lv[z - 1], lv[z]) : undefined);
        if (k === undefined && _grind !== lv[z].grind) {
          return { value: own, source: 'bean' };
        }
        v = lv[z].fill + (k ?? 0) * (_grind - lv[z].grind);
      } else {
        // between two grinds shot: straight between their averages
        const z = lv.findIndex((x) => x.grind >= _grind);
        const a = lv[z - 1];
        const c = lv[z];
        v = a.fill + seg(a, c) * (_grind - a.grind);
      }
      // the dose, once its effect is known: from the bean's mean dose
      const ds = byBean
        .get(b.bean)
        .map((p) => p.dose)
        .filter(Number.isFinite);
      if (perDose !== undefined && Number.isFinite(_dose) && ds.length) {
        const dm = mean(ds);
        if (Math.abs(_dose - dm) <= 3) v += perDose * (_dose - dm);
      }
      // never far outside the fills measured
      v = Math.min(hi * 1.25, Math.max(lo * 0.75, v));
      return { value: v, source: 'model' };
    },
  };
}

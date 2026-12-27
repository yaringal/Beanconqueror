import type { IDecentMachineSettings } from './decentMachine';

/**
 * The water before the pressure builds, by grind and dose: each saved shot's
 * measured fill (machine.learnedBy) with the grind setting and dose of its
 * brew. A finer or coarser puck takes a different amount, so one average
 * cues the close-down early or late; a fit over grind (and dose, once it
 * varies) predicts it for the shot at hand, and shows where shots are
 * missing.
 */
export interface IDecentFillPoint {
  brewId: string;
  fill: number;
  /** grind setting as a number (NaN when the brew has none) */
  grind: number;
  /** dose in g (NaN when the brew has none) */
  dose: number;
}

export interface IDecentFillCell {
  grind: number;
  dose: number;
  n: number;
  /** median fill (ml) */
  fill: number;
}

export interface IDecentFillPrediction {
  value: number;
  /** model: from the fit; median: no fit, or outside the shots seen */
  source: 'model' | 'median';
}

export interface IDecentFillModel {
  /** points used (after dropping outliers) */
  n: number;
  /** points dropped as outliers */
  dropped: IDecentFillPoint[];
  median: number;
  /** ml per grind step (+: coarser setting number takes more) */
  perGrind?: number;
  /** ml per g of dose */
  perDose?: number;
  grindRange?: [number, number];
  doseRange?: [number, number];
  cells: IDecentFillCell[];
  predict(_grind: number, _dose: number): IDecentFillPrediction | undefined;
}

export interface IDecentBrewLike {
  grind_size?: string;
  grind_weight?: number;
}

/** A grind setting as a number: "8", "8.5", "8,5" (NaN otherwise). */
export function decentGrindNumber(_g: unknown): number {
  if (_g === undefined || _g === null) return NaN;
  const s = String(_g).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return NaN;
  return parseFloat(s);
}

/** Each saved shot's measured fill, with its brew's grind and dose. */
export function decentFillPoints(
  _machine: IDecentMachineSettings,
  _brew: (_id: string) => IDecentBrewLike | undefined,
  _exclude?: string,
): IDecentFillPoint[] {
  const out: IDecentFillPoint[] = [];
  const by = _machine?.learnedBy ?? {};
  for (const id of Object.keys(by)) {
    if (id === _exclude) continue;
    const fills = (by[id]?.fillVolume ?? []).filter(Number.isFinite);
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
      out.push({ brewId: id, fill: f, grind: grind, dose: dose });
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

/** Least squares for a small system (Gaussian elimination). */
function solve(_a: number[][], _b: number[]): number[] | undefined {
  const n = _b.length;
  const a = _a.map((r, i) => [...r, _b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let r = c + 1; r < n; r++) {
      if (Math.abs(a[r][c]) > Math.abs(a[p][c])) p = r;
    }
    if (Math.abs(a[p][c]) < 1e-9) return undefined;
    [a[c], a[p]] = [a[p], a[c]];
    for (let r = 0; r < n; r++) {
      if (r === c) continue;
      const f = a[r][c] / a[c][c];
      for (let k = c; k <= n; k++) a[r][k] -= f * a[c][k];
    }
  }
  return a.map((r, i) => r[n] / r[i]);
}

/** distinct values with at least 2 shots each */
function levels(_v: number[]): number {
  const n = new Map<number, number>();
  for (const x of _v) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.values()].filter((c) => c >= 2).length;
}

export function decentFillModel(
  _points: IDecentFillPoint[],
): IDecentFillModel | undefined {
  const all = (_points ?? []).filter((p) => Number.isFinite(p.fill));
  if (!all.length) return undefined;
  const keep = new Set(decentRobustFills(all.map((p) => p.fill)));
  const pts = all.filter((p) => keep.has(p.fill));
  const dropped = all.filter((p) => !keep.has(p.fill));
  const med = median(pts.map((p) => p.fill));

  // the shots so far, by grind and dose
  const cellMap = new Map<string, IDecentFillPoint[]>();
  for (const p of pts) {
    if (!Number.isFinite(p.grind)) continue;
    const k = p.grind + '|' + (Number.isFinite(p.dose) ? p.dose : '');
    cellMap.set(k, [...(cellMap.get(k) ?? []), p]);
  }
  const cells: IDecentFillCell[] = [...cellMap.values()]
    .map((c) => ({
      grind: c[0].grind,
      dose: c[0].dose,
      n: c.length,
      fill: median(c.map((p) => p.fill)),
    }))
    .sort((a, b) => a.grind - b.grind || a.dose - b.dose);

  // a fit over the factors that vary: a grind needs 2 settings with 2 shots
  // each; the dose likewise
  const withGrind = pts.filter((p) => Number.isFinite(p.grind));
  const useGrind =
    withGrind.length >= 4 && levels(withGrind.map((p) => p.grind)) >= 2;
  const fitPts = useGrind ? withGrind : [];
  const withDose = fitPts.filter((p) => Number.isFinite(p.dose));
  const useDose =
    useGrind &&
    withDose.length >= 6 &&
    withDose.length === fitPts.length &&
    levels(withDose.map((p) => p.dose)) >= 2;

  let perGrind: number | undefined;
  let perDose: number | undefined;
  let base = med;
  let g0 = 0;
  let d0 = 0;
  let grindRange: [number, number] | undefined;
  let doseRange: [number, number] | undefined;
  if (useGrind) {
    const gs = fitPts.map((p) => p.grind);
    g0 = gs.reduce((s, x) => s + x, 0) / gs.length;
    grindRange = [Math.min(...gs), Math.max(...gs)];
    const ds = fitPts.map((p) => p.dose).filter(Number.isFinite);
    if (ds.length) doseRange = [Math.min(...ds), Math.max(...ds)];
    if (useDose) d0 = ds.reduce((s, x) => s + x, 0) / ds.length;
    const rows = fitPts.map((p) =>
      useDose ? [1, p.grind - g0, p.dose - d0] : [1, p.grind - g0],
    );
    const k = rows[0].length;
    const ata = Array.from({ length: k }, (_, i) =>
      Array.from({ length: k }, (_, j) =>
        rows.reduce((s, r) => s + r[i] * r[j], 0),
      ),
    );
    const atb = Array.from({ length: k }, (_, i) =>
      rows.reduce((s, r, n) => s + r[i] * fitPts[n].fill, 0),
    );
    const x = solve(ata, atb);
    if (x) {
      base = x[0];
      perGrind = x[1];
      perDose = useDose ? x[2] : undefined;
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
    grindRange: grindRange,
    doseRange: doseRange,
    cells: cells,
    predict: (_grind: number, _dose: number) => {
      if (!Number.isFinite(med)) return undefined;
      // only near the shots seen: a step past them at most
      const inGrind =
        perGrind !== undefined &&
        Number.isFinite(_grind) &&
        _grind >= grindRange[0] - 1 &&
        _grind <= grindRange[1] + 1;
      if (!inGrind) return { value: med, source: 'median' };
      let v = base + perGrind * (_grind - g0);
      if (
        perDose !== undefined &&
        Number.isFinite(_dose) &&
        _dose >= doseRange[0] - 2 &&
        _dose <= doseRange[1] + 2
      ) {
        v += perDose * (_dose - d0);
      }
      // never far outside the fills measured
      v = Math.min(hi * 1.25, Math.max(lo * 0.75, v));
      return { value: v, source: 'model' };
    },
  };
}

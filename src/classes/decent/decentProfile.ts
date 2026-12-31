/**
 * Normalised representation of a Decent Espresso (DE1) profile.
 *
 * Every supported input format (de1app v2 JSON, legacy TCL incl. simple
 * pressure/flow profiles, visualizer / shot-file wrappers, D-Flow & A-Flow
 * generated profiles) is converted into this structure by
 * {@link DecentProfileParser}. Temperature is carried along for display only –
 * it is never used for tracking.
 */

export type DecentPumpMode = 'pressure' | 'flow';
export type DecentTransition = 'fast' | 'smooth';
export type DecentExitType = 'pressure' | 'flow';
export type DecentExitCondition = 'over' | 'under';

export interface IDecentExit {
  type: DecentExitType;
  condition: DecentExitCondition;
  value: number;
}

export interface IDecentLimiter {
  /**
   * On a pressure step this is the maximum flow (ml/s),
   * on a flow step this is the maximum pressure (bar).
   */
  value: number;
  range: number;
}

export interface IDecentStep {
  name: string;
  pump: DecentPumpMode;
  transition: DecentTransition;
  /** Target pressure in bar (only meaningful when pump === 'pressure'). */
  pressure: number;
  /** Target flow in ml/s (only meaningful when pump === 'flow'). */
  flow: number;
  /** Maximum step duration. 0 means the machine skips the step. */
  seconds: number;
  /** Maximum water volume for the step (ml, 0 = off). Not measurable without a machine – informational. */
  volume: number;
  /** Move on when the (cumulative) cup weight exceeds this value (g, 0 = off). */
  weight: number;
  exit?: IDecentExit;
  limiter?: IDecentLimiter;
  /** Kept for display only – ignored by the tracker. */
  temperature?: number;
  /** Set when the step uses a pump mode we can not represent (e.g. power). */
  unsupported?: string;
  /** what to tell the person in place of the action worked out from the step (calibration runs) */
  say?: string;
  /** calibration: the paddle position the step asks for (0 closed … 1 fully open), −1 pump off */
  calibrationAt?: number;
  /** calibration: a position held to measure (the puck run's pour) */
  calibrationMeasure?: boolean;
}

export type DecentProfileFamily = 'D-Flow' | 'A-Flow' | undefined;

export interface IDecentProfile {
  title: string;
  author: string;
  notes: string;
  beverage_type: string;
  steps: IDecentStep[];
  /** Stop-at-weight for the whole shot (g, 0 = off). */
  target_weight: number;
  /**
   * The dose (g) the stop weight is for, when the profile says (D-Flow's
   * taste presets: dose × ratio). A shot with another dose keeps the ratio:
   * see decentStopWeightForDose.
   */
  dose?: number;
  /** Stop-at-volume (ml, 0 = off) – informational, not measurable. */
  target_volume: number;
  /**
   * Number of leading steps that de1app treats as preinfusion.
   * Stop-at-weight is not evaluated while one of those steps is active.
   */
  target_volume_count_start: number;
  /** settings_2a (pressure), settings_2b (flow), settings_2c / 2c2 (advanced) */
  legacy_profile_type: string;
  type: 'advanced' | 'pressure' | 'flow';
  family?: DecentProfileFamily;
  /** Where we parsed the profile from. */
  source_format: 'json' | 'tcl';
  /** Set on profiles that come with Beanconqueror (see builtInDecentProfiles). */
  builtin_id?: string;
  /** a calibration run (decentCalibration), not a coffee profile */
  calibration?: 'water' | 'blind' | 'puck';
  /**
   * A D-Flow profile set up as one of Damian Brakel's own (the D-Flow
   * wizard's Q or La Pavoni preset): dialled in for a 6–9 bar peak rather
   * than for the pour's pressure limit. See DFlow.style().
   */
  dflow_style?: DFlowStyle;
}

export type DFlowStyle = 'q' | 'la_pavoni';

export function detectDecentProfileFamily(
  _title: string,
  _steps: IDecentStep[],
): DecentProfileFamily {
  const title = (_title || '').trim();
  if (/^D-Flow\s*\//i.test(title)) {
    return 'D-Flow';
  }
  if (/^A-Flow\s*\//i.test(title)) {
    return 'A-Flow';
  }
  // Renamed D-Flow profiles still have the very characteristic 3 step layout.
  if (
    _steps?.length === 3 &&
    /^fill/i.test(_steps[0].name) &&
    /^infus/i.test(_steps[1].name) &&
    /^pour/i.test(_steps[2].name) &&
    _steps[0].pump === 'pressure' &&
    _steps[1].pump === 'pressure' &&
    _steps[2].pump === 'flow'
  ) {
    return 'D-Flow';
  }
  return undefined;
}

/**
 * A limiter whose range is wide enough to show (≥ 0.5 g/s or bar, which
 * includes de1app's usual 0.6): where it starts easing off and the ceiling
 * it approaches. A narrower range (D-Flow's 0.2) is shown as the plain
 * limit – it can only go over by that little.
 */
/**
 * A flow limit with a range on a pressure step (de1app's usual 0.6 and
 * wider): the DE1 lowers the pressure the faster it flows (Extractamundo
 * Dos: "a flow-based pressure drop"). With one actuator – the DE1's pump,
 * the person's paddle – that is a rule for where to stop opening: open
 * until the pressure meets the value for the flow you have
 * (decentSoftPressure). A narrower range is a plain limit. Pressure limits
 * on flow steps are treated as plain limits too: you aim for the flow and
 * stop pushing at the cap.
 */
export function decentSoftFlowLimit(
  _step: Pick<IDecentStep, 'pump' | 'limiter'> | undefined,
): { limit: number; range: number } | undefined {
  const l = _step?.limiter;
  return _step?.pump === 'pressure' && l?.value > 0 && l.range >= 0.5
    ? { limit: l.value, range: l.range }
    : undefined;
}

/**
 * The pressure a soft flow limit allows at a flow: the step's pressure up
 * to the limit, then lower the faster it flows, reaching 0 at limit + range.
 * It doesn't depend on the puck. Derived from the limiter Decent's Decaid
 * simulator uses (DecentShotModel.applyLimiter): flow through a puck of
 * resistance r at pressure P, f = g(P / r) with g the squashing function,
 * so P_actual = f · r = P · f / g⁻¹(f).
 */
export function decentSoftPressure(
  _pressure: number,
  _flow: number,
  _soft: { limit: number; range: number },
): number {
  const { limit, range } = _soft;
  if (!(_flow > limit)) {
    return _pressure;
  }
  const over = _flow - limit;
  if (over >= range) {
    return 0;
  }
  const unlimited = limit + (range * over) / (range - over);
  return (_pressure * _flow) / unlimited;
}

/** "6 bar up to 1 g/s, about 4.8 at 2 g/s, 2.6 at 3 g/s" – a few points */
export function decentSoftCurvePoints(
  _pressure: number,
  _soft: { limit: number; range: number },
): { flow: number; pressure: number }[] {
  const { limit, range } = _soft;
  const step = range >= 1.5 ? Math.round((range / 3) * 2) / 2 || 0.5 : 0.25;
  const out: { flow: number; pressure: number }[] = [];
  for (const k of [1, 2]) {
    const f = Math.round((limit + step * k) * 100) / 100;
    if (f >= limit + range) {
      break;
    }
    out.push({ flow: f, pressure: decentSoftPressure(_pressure, f, _soft) });
  }
  return out;
}

/**
 * "Until the flow (or pressure) drops below 0" can never happen – neither
 * goes below zero – so on the DE1 such a step just runs until its time or
 * weight is up. Returns the profile without such exits (a copy only when
 * something changes). Used when reading a profile and again when following
 * one, for profiles stored before this rule.
 */
export function decentWithoutUnreachableExits(
  _profile: IDecentProfile,
): IDecentProfile {
  if (!_profile?.steps?.some((st) => decentExitUnreachable(st.exit))) {
    return _profile;
  }
  return {
    ..._profile,
    steps: _profile.steps.map((st) => {
      if (!decentExitUnreachable(st.exit)) {
        return st;
      }
      const copy = { ...st };
      delete copy.exit;
      return copy;
    }),
  };
}

export function decentExitUnreachable(_exit: IDecentExit | undefined): boolean {
  return !!_exit && _exit.condition === 'under' && !(_exit.value > 0);
}

/**
 * The profile as followed with a dose: when the profile says which dose its
 * stop weight is for, the stop weight keeps the ratio (whole grams). Other
 * profiles – Decent's own say no dose – are returned as they are.
 */
export function decentStopWeightForDose(
  _profile: IDecentProfile,
  _dose: number,
): IDecentProfile {
  if (
    !_profile ||
    !(_profile.dose > 0) ||
    !(_dose > 0) ||
    !(_profile.target_weight > 0) ||
    _dose === _profile.dose
  ) {
    return _profile;
  }
  return {
    ..._profile,
    target_weight: Math.round((_profile.target_weight * _dose) / _profile.dose),
    dose: _dose,
  };
}

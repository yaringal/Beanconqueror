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
}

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

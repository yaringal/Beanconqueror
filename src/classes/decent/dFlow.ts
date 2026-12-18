import { IDecentProfile, IDecentStep } from './decentProfile';

/**
 * The adjustable "dials" of Damian Brakel's D-Flow de1app plugin.
 *
 * D-Flow profiles are always three advanced steps:
 *   0 Filling   – pressure step, exits on pressure_over (derived from infuse pressure)
 *   1 Infusing  – pressure step, ends on time / volume / cup weight
 *   2 Pouring   – flow step with a pressure limiter
 *
 * Temperatures are kept untouched (Beanconqueror ignores temperature).
 */
export interface IDFlowParams {
  infusePressure: number; // bar   (1.2 – 12)
  infuseSeconds: number; // s     (1 – 127)   – maximum infuse time
  infuseVolume: number; // ml    (0 – 127)   – informational, not measurable
  infuseWeight: number; // g     (0 – 500)   – move on to pour at this cup weight
  pourFlow: number; // ml/s  (0.1 – 8)
  pourPressure: number; // bar   (1 – 12)    – pressure limit while pouring
  targetWeight: number; // g     – stop at weight
}

export const DFLOW_LIMITS: {
  [K in keyof IDFlowParams]: { min: number; max: number; step: number };
} = {
  infusePressure: { min: 1.2, max: 12, step: 0.1 },
  infuseSeconds: { min: 1, max: 127, step: 1 },
  infuseVolume: { min: 0, max: 127, step: 1 },
  infuseWeight: { min: 0, max: 500, step: 0.1 },
  pourFlow: { min: 0.1, max: 8, step: 0.1 },
  pourPressure: { min: 1, max: 12, step: 0.1 },
  targetWeight: { min: 0, max: 500, step: 0.1 },
};

export class DFlow {
  public static isDFlow(_profile: IDecentProfile): boolean {
    return _profile?.family === 'D-Flow' && _profile.steps?.length === 3;
  }

  public static getParams(_profile: IDecentProfile): IDFlowParams {
    const infusing = _profile.steps[1];
    const pouring = _profile.steps[2];
    return {
      infusePressure: infusing.pressure,
      infuseSeconds: Math.round(infusing.seconds * 10) / 10,
      infuseVolume: infusing.volume,
      infuseWeight: infusing.weight,
      pourFlow: Math.round(pouring.flow * 10) / 10,
      pourPressure: pouring.limiter?.value ?? 0,
      targetWeight: _profile.target_weight,
    };
  }

  /**
   * Faithful port of `update_D-Flow` from the D-Flow plugin (v3.1).
   * Returns a new profile, the input is not mutated.
   */
  public static applyParams(
    _profile: IDecentProfile,
    _params: IDFlowParams,
  ): IDecentProfile {
    const p = DFlow.clampParams(_params);
    const profile: IDecentProfile = JSON.parse(JSON.stringify(_profile));
    const filling = profile.steps[0];
    const soaking = profile.steps[1];
    const pouring = profile.steps[2];

    filling.pressure = p.infusePressure;
    let fillExit: number;
    if (p.infusePressure < 2.8) {
      fillExit = p.infusePressure;
    } else {
      fillExit = round1(p.infusePressure / 2 + 0.6);
    }
    if (fillExit < 1.2) {
      fillExit = 1.2;
    }
    filling.exit = { type: 'pressure', condition: 'over', value: fillExit };

    soaking.pressure = p.infusePressure;
    soaking.seconds = p.infuseSeconds;
    soaking.volume = p.infuseVolume;
    soaking.weight = p.infuseWeight;

    pouring.flow = p.pourFlow;
    pouring.limiter = {
      value: p.pourPressure,
      range: pouring.limiter?.range ?? 0.2,
    };

    profile.target_weight = p.targetWeight;
    return profile;
  }

  public static clampParams(_params: IDFlowParams): IDFlowParams {
    const out = { ..._params };
    for (const key of Object.keys(DFLOW_LIMITS) as (keyof IDFlowParams)[]) {
      const lim = DFLOW_LIMITS[key];
      let v = Number(out[key]);
      if (!Number.isFinite(v)) {
        v = lim.min;
      }
      out[key] = Math.min(lim.max, Math.max(lim.min, v));
    }
    return out;
  }

  /** The plugin's default D-Flow profile (`set_Dflow_default`). */
  public static defaultProfile(): IDecentProfile {
    const steps: IDecentStep[] = [
      {
        name: 'Filling',
        pump: 'pressure',
        transition: 'fast',
        pressure: 3.0,
        flow: 8,
        seconds: 25,
        volume: 100,
        weight: 5,
        temperature: 88,
        exit: { type: 'pressure', condition: 'over', value: 1.5 },
      },
      {
        name: 'Infusing',
        pump: 'pressure',
        transition: 'fast',
        pressure: 3.0,
        flow: 8,
        seconds: 60,
        volume: 100,
        weight: 4,
        temperature: 88,
      },
      {
        name: 'Pouring',
        pump: 'flow',
        transition: 'fast',
        pressure: 4.8,
        flow: 1.7,
        seconds: 127,
        volume: 0,
        weight: 0,
        temperature: 88,
        limiter: { value: 8.5, range: 0.2 },
      },
    ];
    return {
      title: 'D-Flow / default',
      author: 'Damian',
      notes:
        "A simple to use profiling system By Damian Brakel. D-Flow's Default profile is provided as an example profile for you to get started in creating your own",
      beverage_type: 'espresso',
      steps: steps,
      target_weight: 50,
      target_volume: 0,
      target_volume_count_start: 2,
      legacy_profile_type: 'settings_2c',
      type: 'advanced',
      family: 'D-Flow',
      source_format: 'tcl',
    };
  }
}

function round1(_n: number): number {
  return Math.round(_n * 10) / 10;
}

import { DFlowStyle, IDecentProfile, IDecentStep } from './decentProfile';

/**
 * Credits: D-Flow is a profile editor for the Decent DE1 by Damian Brakel
 * (https://github.com/Damian-AU/D_Flow_Espresso_Profile, bundled with de1app
 * as decentespresso/D_Flow_Espresso_Profile). This file re-implements its
 * behaviour – the default profile (`set_Dflow_default`), how the dials map
 * onto the steps (`update_D-Flow`) and the dial values of its two other
 * built-in profiles, "D-Flow / Q" and "D-Flow / La Pavoni" – so D-Flow
 * profiles made here behave as they do in de1app. No code is copied; the
 * values are reproduced, with credit, and the notes paraphrased. (The
 * plugin is GPL-3.0 since December 2026, as Beanconqueror is.) See
 * docs/decent-profiles.md.
 *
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
  // as the plugin: at least 1.2 bar ("to prevent unexpected behaviour
  // during high flow"). The fill is a pressure step at the soak pressure,
  // so 0 would let no water in at all; Decent's guide's "set it to 0" is
  // the lowest setting – the closest D-Flow gets to Adaptive's soak.
  infusePressure: { min: 1.2, max: 12, step: 0.1 },
  infuseSeconds: { min: 1, max: 127, step: 1 },
  infuseVolume: { min: 0, max: 127, step: 1 },
  infuseWeight: { min: 0, max: 500, step: 0.2 },
  pourFlow: { min: 0.1, max: 8, step: 0.1 },
  pourPressure: { min: 1, max: 12, step: 0.1 },
  targetWeight: { min: 0, max: 1000, step: 1 },
};

/**
 * Taste-oriented starting points. The direction of every change follows the
 * D-Flow plugin's help and Decent's D-Flow dial-in guide (paraphrased):
 *  - more pour pressure moves the cup from wine-like towards syrupy, and
 *    from clear and delicate towards more muddled flavours;
 *  - faster pour flow adds clarity in lighter roasts, slower flow adds
 *    intensity and body in darker roasts;
 *  - a longer soak adds body but lowers puck resistance;
 *  - typical values: max pressure 8.5–9 bar, max flow 1.7–2.2 ml/s, soak at
 *    ~3 bar until ~4 g.
 * And from a Decent live session with Damian and John Buckman, and John's
 * D-Flow video (paraphrased): for clarity Damian drops the limit to 7 bar
 * and raises the flow to 2.5–3 ml/s; very light roasts soak longer (to
 * ~10 g, or 0 bar like Adaptive); the ratio runs from about 1:2 for dark
 * roasts to 1:2.8–1:3 for very light ones.
 * The exact numbers are our interpolation of those ranges, not Decent's.
 */
/** the dials the flavour slider moves */
type DFlowFlavourDials = Pick<
  IDFlowParams,
  'infusePressure' | 'infuseWeight' | 'pourFlow' | 'pourPressure'
>;

export interface IDFlowFlavourPreset {
  id: 'chocolate' | 'balanced' | 'fruit' | 'light_roast' | 'q' | 'la_pavoni';
  /** translation key */
  label: string;
  /** what the preset is and how to dial it in (translation key) */
  info?: string;
  /** position on the chocolate (0) … fruit (100) slider, if on it */
  slider?: number;
  /**
   * brew ratio: the stop weight is set from the dose (dose × ratio); Damian's
   * own profiles set their stop weight instead
   */
  ratio?: number;
  /** the soak time and stop weight are set by Damian's own profiles only */
  params: DFlowFlavourDials &
    Partial<Pick<IDFlowParams, 'infuseSeconds' | 'targetWeight'>>;
}

/** the built-in D-Flow profiles made from the taste presets */
export const DFLOW_PRESET_TITLES = {
  chocolate: 'D-Flow / chocolate & body',
  balanced: 'D-Flow / balanced',
  fruit: 'D-Flow / fruit & clarity',
};

/** D-Flow's maximum soak time (`set_Dflow_default`) */
const DFLOW_DEFAULT_INFUSE_SECONDS = 60;

export const DFLOW_FLAVOUR_PRESETS: IDFlowFlavourPreset[] = [
  {
    id: 'chocolate',
    label: 'DFLOW_GUIDE.PRESET_CHOCOLATE',
    slider: 0,
    ratio: 2,
    params: {
      infusePressure: 3,
      infuseSeconds: DFLOW_DEFAULT_INFUSE_SECONDS,
      infuseWeight: 6,
      pourFlow: 1.5,
      pourPressure: 9,
    },
  },
  {
    id: 'balanced',
    label: 'DFLOW_GUIDE.PRESET_BALANCED',
    slider: 50,
    ratio: 2.4,
    params: {
      infusePressure: 3,
      infuseSeconds: DFLOW_DEFAULT_INFUSE_SECONDS,
      infuseWeight: 4,
      pourFlow: 1.7,
      pourPressure: 8.5,
    },
  },
  {
    id: 'fruit',
    label: 'DFLOW_GUIDE.PRESET_FRUIT',
    slider: 100,
    ratio: 2.8,
    // Damian's "for clarity": a 7 bar limit, a faster pour
    params: {
      infusePressure: 3,
      infuseSeconds: DFLOW_DEFAULT_INFUSE_SECONDS,
      infuseWeight: 2,
      pourFlow: 2.5,
      pourPressure: 7,
    },
  },
  {
    id: 'light_roast',
    label: 'DFLOW_GUIDE.PRESET_LIGHT_ROAST',
    // Decent: "set Infusion Pressure to 0 and increase Infusion Weight" –
    // 1.2 bar is the lowest D-Flow allows;
    // John Buckman: very light roasts drip to ~10 g instead of 4 g
    ratio: 3,
    params: {
      infusePressure: 1.2,
      infuseSeconds: DFLOW_DEFAULT_INFUSE_SECONDS,
      infuseWeight: 10,
      pourFlow: 2.2,
      pourPressure: 8.5,
    },
  },
  // Damian Brakel's own profiles, shipped with D-Flow ("D-Flow / Q" and
  // "D-Flow / La Pavoni", plugin v3.1): the dial values of their files.
  {
    id: 'q',
    label: 'DFLOW_GUIDE.PRESET_Q',
    info: 'DFLOW_GUIDE.INFO_Q',
    // no soak to speak of: a 1 s infuse, no weight to wait for
    params: {
      infusePressure: 6,
      infuseSeconds: 1,
      infuseWeight: 0,
      pourFlow: 1.8,
      pourPressure: 10,
      targetWeight: 36,
    },
  },
  {
    id: 'la_pavoni',
    label: 'DFLOW_GUIDE.PRESET_LA_PAVONI',
    info: 'DFLOW_GUIDE.INFO_LA_PAVONI',
    // the lever raised: the group fills and soaks at boiler pressure until
    // the first drops
    params: {
      infusePressure: 1.2,
      infuseSeconds: 60,
      infuseWeight: 0.2,
      pourFlow: 2.4,
      pourPressure: 9,
      targetWeight: 46,
    },
  },
];

export class DFlow {
  /**
   * Interpolate the dials along the chocolate (0) … fruit (100) slider
   * between the chocolate, balanced and fruit presets.
   */
  public static flavourParams(_slider: number): DFlowFlavourDials {
    const onSlider = DFLOW_FLAVOUR_PRESETS.filter(
      (p) => p.slider !== undefined,
    ).sort((a, b) => a.slider - b.slider);
    const x = Math.min(100, Math.max(0, _slider));
    let a = onSlider[0];
    let b = onSlider[onSlider.length - 1];
    for (let i = 1; i < onSlider.length; i++) {
      if (x <= onSlider[i].slider) {
        a = onSlider[i - 1];
        b = onSlider[i];
        break;
      }
    }
    const f = b.slider > a.slider ? (x - a.slider) / (b.slider - a.slider) : 0;
    const lerp = (k: keyof DFlowFlavourDials, step: number) =>
      Math.round((a.params[k] + (b.params[k] - a.params[k]) * f) / step) * step;
    return {
      infusePressure: round1(lerp('infusePressure', 0.1)),
      infuseWeight: round1(lerp('infuseWeight', 0.1)),
      pourFlow: round1(lerp('pourFlow', 0.1)),
      pourPressure: round1(lerp('pourPressure', 0.1)),
    };
  }

  /**
   * The brew ratio along the slider (1:2 chocolate … 1:2.8 fruit), one
   * decimal, between the presets on it.
   */
  public static flavourRatio(_slider: number): number {
    const onSlider = DFLOW_FLAVOUR_PRESETS.filter(
      (p) => p.slider !== undefined && p.ratio > 0,
    ).sort((a, b) => a.slider - b.slider);
    const x = Math.min(100, Math.max(0, _slider));
    for (let i = 1; i < onSlider.length; i++) {
      const a = onSlider[i - 1];
      const b = onSlider[i];
      if (x <= b.slider) {
        const f = (x - a.slider) / (b.slider - a.slider);
        return round1(a.ratio + (b.ratio - a.ratio) * f);
      }
    }
    return onSlider[onSlider.length - 1].ratio;
  }

  /**
   * A D-Flow profile from a taste preset: Damian's default with the preset's
   * dials, its stop weight from an 18 g dose and the ratio
   * ("D-Flow / balanced": 43 g).
   */
  public static presetProfile(
    _id: 'chocolate' | 'balanced' | 'fruit',
    _dose = 18,
  ): IDecentProfile {
    const preset = DFLOW_FLAVOUR_PRESETS.find((p) => p.id === _id);
    const base = DFlow.defaultProfile();
    const out = DFlow.applyParams(base, {
      ...DFlow.getParams(base),
      ...preset.params,
      targetWeight: DFlow.stopWeightFor(_dose, preset.ratio),
    });
    out.title = DFLOW_PRESET_TITLES[_id];
    // the stop weight is for this dose: another dose keeps the ratio
    out.dose = _dose;
    return out;
  }

  /** The stop weight for a dose and ratio: whole grams. */
  public static stopWeightFor(_dose: number, _ratio: number): number {
    return Math.round(_dose * _ratio);
  }

  /**
   * Where the current dials sit on the slider (closest match), 0–100 – by
   * the pour (pressure = body, flow = clarity). The soak is a lever of its
   * own: the light-roast preset's long soak with a faster pour belongs on
   * the fruit side, not with chocolate's 6 g soak.
   */
  public static sliderPosition(_params: IDFlowParams): number {
    let best = 50;
    let bestDist = Infinity;
    for (let x = 0; x <= 100; x += 5) {
      const p = DFlow.flavourParams(x);
      const d =
        Math.abs(p.pourFlow - _params.pourFlow) / 0.7 +
        Math.abs(p.pourPressure - _params.pourPressure) / 2;
      if (d < bestDist) {
        bestDist = d;
        best = x;
      }
    }
    return best;
  }

  /**
   * Which of Damian's own profiles a D-Flow profile follows: set by the
   * wizard's Q / La Pavoni preset, or the titles de1app gives them.
   */
  public static style(_profile: IDecentProfile): DFlowStyle | undefined {
    if (!DFlow.isDFlow(_profile)) {
      return undefined;
    }
    if (_profile.dflow_style) {
      return _profile.dflow_style;
    }
    const title = (_profile.title || '').trim();
    if (/^D-Flow\s*\/\s*Q$/i.test(title)) {
      return 'q';
    }
    if (/^D-Flow\s*\/\s*La Pavoni$/i.test(title)) {
      return 'la_pavoni';
    }
    return undefined;
  }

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

  /**
   * Like the plugin's save: a D-Flow profile is titled "D-Flow / <name>".
   * Other profiles keep their title.
   */
  public static applyProfileName(
    _profile: IDecentProfile | undefined,
    _name: string,
  ) {
    // a descriptive name ("D-Flow / default · Damian Brakel · …") keeps
    // only its first part as the profile title
    const name = (_name || '').split(' · ')[0].trim();
    if (
      !_profile ||
      !name ||
      _profile.family !== 'D-Flow' ||
      !(_profile.title || '').startsWith('D-Flow /')
    ) {
      return;
    }
    _profile.title = name.startsWith('D-Flow /') ? name : 'D-Flow / ' + name;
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
        'The default D-Flow profile, created in Beanconqueror. D-Flow is a profile editor by Damian Brakel.',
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

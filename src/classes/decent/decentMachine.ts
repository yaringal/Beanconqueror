import { decentRobustFills } from './decentFillModel';
import { decentLearnedValue } from './decentLearning';

/**
 * Machine settings used when following a Decent profile on a machine.
 * Stored on the Beanconqueror preparation (the machine), because they are
 * properties of the machine and do not change from shot to shot.
 */
export interface IDecentMachineSettings {
  /** Preset id this was based on ('custom' once edited). */
  preset: string;
  /**
   * 'manual': a person follows the profile with a paddle / lever, so cues
   * are given ahead of time and the actuation delay applies – always the
   * case for a machine you follow a profile on in Beanconqueror.
   * 'automatic': only for drawing a profile as designed (as a DE1 would
   * run it), e.g. in the profile editor's preview.
   */
  control: 'automatic' | 'manual';
  /** Flow with the flow control fully open into an empty group (ml/s). */
  maxFlow: number;
  /** Flow with the flow control closed (ml/s) – informational. */
  minFlow: number;
  /** Highest pressure the pump / OPV delivers (bar). */
  maxPressure: number;
  /**
   * Water needed before pressure starts to build: headspace above the puck
   * plus the group's dead volume (ml); beyond it the trapped air compresses
   * (DecentShotModel). Learned from shots with a pressure sensor
   * (`learnedFillVolume`).
   */
  fillVolume: number;
  /** Seconds between a cue and the machine actually changing (human + valve). */
  actuationDelay: number;
  /**
   * Flow with no puck at named paddle / valve positions (g/s),
   * used to say how far to open before the first drops.
   */
  positions?: IDecentPosition[];
  /** 'paddle' (Lelit) or 'valve' (E61 flow control) – for the wording */
  control_noun?: 'paddle' | 'valve';
  positionsSource?: string;
  /** Fill volume observed with a pressure sensor (ml), overrides fillVolume. */
  learnedFillVolume?: number;
  /**
   * Measured on this machine (decentLearning), the last 8 of each:
   * delay – the person's seconds from a cue to the water changing;
   * ventTau – how long the cup drips once the water is shut (s);
   * flowLag – how long the flow takes to follow the paddle (s);
   * maxFlow – flow with the paddle fully open, no puck (g/s);
   * maxPressure – the pump's maximum, blind basket (bar).
   * Used in place of the settings / the model's defaults (decentEffectiveMachine).
   */
  learned?: Partial<Record<DecentLearnedKey, number[]>>;
  /**
   * What each saved brew added to `learned`, by its id – so deleting the
   * brew takes its measurements out again (decentForgetBrew).
   */
  learnedBy?: Record<string, Partial<Record<DecentLearnedKey, number[]>>>;
  /** Off: keep the learned values but use the set ones. */
  useLearned?: boolean;
  /**
   * Which shot model the fill volumes were set for (DECENT_FILL_MODEL).
   * Missing: saved before the model learned from real shots.
   */
  fillModel?: number;
}

/**
 * The shot model the fill volumes belong to. 2: the headspace holds water
 * until the trapped air compresses (DecentShotModel) – a fill is the water
 * before that, 10–20 ml. Before (1) it was everything pumped before the
 * pressure showed, 40 ml by default.
 */
export const DECENT_FILL_MODEL = 2;
/** The fill volume every preset had before DECENT_FILL_MODEL 2. */
const FILL_VOLUME_BEFORE_MODEL_2 = 40;

export interface IDecentPosition {
  label: string;
  flow: number;
  /** how far along the control's travel (0 = closed … 1 = fully open) */
  at: number;
}

export interface IDecentMachinePreset {
  id: string;
  /** translation key */
  label: string;
  settings: Omit<IDecentMachineSettings, 'preset'>;
  /** Where the numbers come from (shown in the UI). */
  source: string;
  /** Not offered for preparations (used for previews only). */
  previewOnly?: boolean;
}

/**
 * Presets. Numbers for third-party machines come from owners' measurements
 * and manufacturer statements found online – see `source`.
 */
export const DECENT_MACHINE_PRESETS: IDecentMachinePreset[] = [
  {
    id: 'lelit_bianca',
    label: 'DECENT_MACHINE.PRESET_LELIT_BIANCA',
    settings: {
      control: 'manual',
      // Fully open: ~6.5 ml/s at the stock 10 bar, ~5.2 with the pump at
      // 9 bar (home-barista), 5.8 (175 ml in 30 s, home-barista), 6–7
      // (Whole Latte Love); Lelit: 100–110 ml in 20 s at 10 bar.
      maxFlow: 6,
      // As shipped the paddle closes to ~1.5 ml/s; 1/8 open measured 1.6.
      minFlow: 1.5,
      // Lelit's factory pump setting (some dealers ship 11 bar).
      maxPressure: 10,
      // a real Bianca shot fully open from the start (visualizer.coffee)
      // builds pressure at 4.4 s and drips at 6.7 s: ~10 ml before the air
      // compresses (DecentShotModel)
      fillVolume: 10,
      actuationDelay: 1,
      control_noun: 'paddle',
      // One owner's measurement, 30 s per position (home-barista.com,
      // Graham J). Paddles are calibrated differently: others measure e.g.
      // 0 / 3.8 / 5 / 5.5 / 6 g/s at the same positions.
      // One owner's measurement over the paddle's ~210° travel (home-barista
      // .com, Graham J, 30 s per position): hard left 0.6, 90° 3.6, hard
      // right 6.4 g/s; ¼ and ¾ interpolated between his 45° positions.
      positions: [
        { label: 'closed', flow: 1.5, at: 0 },
        { label: '¼ open', flow: 2.2, at: 0.25 },
        { label: '½ open', flow: 3.6, at: 0.5 },
        { label: '¾ open', flow: 4.9, at: 0.75 },
        { label: 'fully open', flow: 6, at: 1 },
      ],
      positionsSource:
        'one owner’s measurement on home-barista.com (Graham J; ½ open measured, ¼ and ¾ between his measured positions). Paddles are calibrated differently',
    },
    source:
      'home-barista.com owner measurements (5.2–6.5 g/s fully open, ~1.5 g/s closed), Whole Latte Love (6–7 g/s fully open), Lelit (100–110 ml in 20 s at 10 bar; pump set to 10 bar)',
  },
  {
    id: 'lelit_bianca_low_flow',
    label: 'DECENT_MACHINE.PRESET_LELIT_BIANCA_LOW_FLOW',
    settings: {
      control: 'manual',
      // Low Flow mode, paddle fully open: 3 ml/s measured on a Bianca with
      // the pump turned down to 9 bar ("a bit more on a stock Bianca"),
      // ~4 ml/s (coffeeblog.co.uk) – 3.5 for a stock 10 bar machine.
      maxFlow: 3.5,
      // Lowest measured value (paddle half closed).
      minFlow: 1.6,
      maxPressure: 10,
      // a real Bianca shot fully open from the start (visualizer.coffee)
      // builds pressure at 4.4 s and drips at 6.7 s: ~10 ml before the air
      // compresses (DecentShotModel)
      fillVolume: 10,
      actuationDelay: 1,
      control_noun: 'paddle',
      positions: [
        { label: '½ open', flow: 1.6, at: 0.5 },
        { label: 'fully open', flow: 3.5, at: 1 },
      ],
      positionsSource: 'home-barista.com Bianca V3 review: 1.6 g/s half closed',
    },
    source:
      'home-barista.com Bianca V3 review (Low Flow mode: 3 g/s fully open with the pump at 9 bar, 1.6 g/s half closed) and coffeeblog.co.uk (about 4 g/s)',
  },
  {
    id: 'e61_flow_control',
    label: 'DECENT_MACHINE.PRESET_E61_FLOW_CONTROL',
    settings: {
      control: 'manual',
      // Rotary E61s measure ~11–13.6 ml/s fully open (home-barista owners,
      // Whole Latte Love: 11 g/s stock); the gicleur limits it.
      maxFlow: 12,
      // An E61 flow control valve closes completely.
      minFlow: 0,
      maxPressure: 9,
      // a real Bianca shot fully open from the start (visualizer.coffee)
      // builds pressure at 4.4 s and drips at 6.7 s: ~10 ml before the air
      // compresses (DecentShotModel)
      fillVolume: 10,
      actuationDelay: 1,
      control_noun: 'valve',
      positions: [
        { label: '⅛ turn', flow: 1.5, at: 0.125 / 1.5 },
        { label: '1¼ turns', flow: 11, at: 1.25 / 1.5 },
        { label: '1½ turns', flow: 12, at: 1 },
      ],
      positionsSource:
        'Whole Latte Love (1.5 g/s at ⅛ turn, 11 g/s ≈ 1¼ turns); home-barista.com owners (Pro 700: 11.9 g/s at 1¼ turns; Synchronika: 9.4 at 1¼, 11.5 at 1½)',
    },
    source:
      'home-barista.com owner measurements (11–13.6 g/s fully open, 0 g/s with the valve shut) and Whole Latte Love (11 g/s stock flow)',
  },
  {
    id: 'e61_flow_control_vibe',
    label: 'DECENT_MACHINE.PRESET_E61_FLOW_CONTROL_VIBE',
    settings: {
      control: 'manual',
      // Vibration-pump E61s: ~7.5–8 ml/s stock (home-barista), Bezzera Aria
      // spec 8.2 g/s.
      maxFlow: 7.5,
      minFlow: 0,
      maxPressure: 9,
      // a real Bianca shot fully open from the start (visualizer.coffee)
      // builds pressure at 4.4 s and drips at 6.7 s: ~10 ml before the air
      // compresses (DecentShotModel)
      fillVolume: 10,
      actuationDelay: 1,
      control_noun: 'valve',
      positions: [
        { label: '¼ turn', flow: 1.5, at: 0.25 / 1.5 },
        { label: '½ turn', flow: 4, at: 0.5 / 1.5 },
        { label: '1¼ turns', flow: 7.5, at: 1.25 / 1.5 },
        { label: '1½ turns', flow: 7.5, at: 1 },
      ],
      positionsSource:
        'home-barista.com: ECM/Profitec vibration pump with the flow control kit, about 1.5 / 4 / 7.5 ml/s at ¼ / ½ / 1¼ turns',
    },
    source:
      'home-barista.com (7.5–8 g/s stock, 0 g/s with the valve shut) and Bezzera’s specification for the Aria (8.2 g/s)',
  },
  {
    id: 'decent_de1',
    label: 'DECENT_MACHINE.PRESET_DECENT_DE1',
    settings: {
      control: 'automatic',
      // D-Flow and A-Flow fill at 8 ml/s.
      maxFlow: 8,
      minFlow: 0,
      maxPressure: 12,
      // real DE1 shots (visualizer.coffee) hold ~1 bar – the shower screen –
      // for the first ~20 ml before the puck's pressure builds
      fillVolume: 20,
      actuationDelay: 0,
    },
    source: 'D-Flow / A-Flow fill steps (8 g/s)',
    previewOnly: true,
  },
];

export const DEFAULT_DECENT_MACHINE: IDecentMachineSettings = {
  preset: 'lelit_bianca',
  ...DECENT_MACHINE_PRESETS[0].settings,
};

export function decentMachineFromPreset(_id: string): IDecentMachineSettings {
  const preset =
    DECENT_MACHINE_PRESETS.find((p) => p.id === _id) ||
    DECENT_MACHINE_PRESETS[0];
  return {
    preset: preset.id,
    ...preset.settings,
    fillModel: DECENT_FILL_MODEL,
  };
}

/** Presets a person can pick for their machine. */
export const DECENT_MACHINE_USER_PRESETS = DECENT_MACHINE_PRESETS.filter(
  (p) => !p.previewOnly,
);

/** Preset to start from for a Beanconqueror preparation type. */
export function defaultDecentMachinePreset(_preparationType?: string): string {
  return 'lelit_bianca';
}

export function normaliseDecentMachine(
  _settings: Partial<IDecentMachineSettings> | undefined,
  _preparationType?: string,
): IDecentMachineSettings {
  const presetId = DECENT_MACHINE_USER_PRESETS.some(
    (p) => p.id === _settings?.preset,
  )
    ? _settings.preset
    : defaultDecentMachinePreset(_preparationType);
  const base = decentMachineFromPreset(presetId);
  const merged = {
    ...base,
    ...(_settings || {}),
    preset: _settings?.preset === 'custom' ? 'custom' : presetId,
  };
  const clamp = (v: number, min: number, max: number, fallback: number) =>
    Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
  merged.maxFlow = clamp(merged.maxFlow, 0.5, 30, base.maxFlow);
  merged.minFlow = clamp(merged.minFlow, 0, merged.maxFlow, base.minFlow);
  merged.maxPressure = clamp(merged.maxPressure, 1, 16, base.maxPressure);
  if (merged.fillModel !== DECENT_FILL_MODEL) {
    // saved for the earlier shot model: the old default fill is the old
    // model's, and a learned fill was measured the old way
    if (merged.fillVolume === FILL_VOLUME_BEFORE_MODEL_2) {
      merged.fillVolume = base.fillVolume;
    }
    delete merged.learnedFillVolume;
    merged.fillModel = DECENT_FILL_MODEL;
  }
  merged.fillVolume = clamp(merged.fillVolume, 0, 200, base.fillVolume);
  // closed and fully open are the machine's own closed / fully-open flows,
  // so there is one number for each; the positions in between are edited
  // on their own
  if (merged.positions?.length) {
    merged.positions = merged.positions.map((p) =>
      p.at <= 0
        ? { ...p, flow: merged.minFlow }
        : p.at >= 1
          ? { ...p, flow: merged.maxFlow }
          : { ...p, flow: clamp(p.flow, 0, merged.maxFlow, p.flow) },
    );
  }
  merged.actuationDelay = clamp(
    merged.actuationDelay,
    0,
    5,
    base.actuationDelay,
  );
  // Beanconqueror does not drive machines: a person follows the profile.
  merged.control = 'manual';
  return merged;
}

/**
 * How far to open for a flow: the nearest of the machine's positions.
 * `kind` "fully" / "little" (just cracked open) / "about" (+ the position's
 * label, e.g. "¾" or "1¼ turns"); `fraction` draws the dial.
 */
/** The positions a pressure hold starts from: ¼, ½, ¾, fully open. */
export const DECENT_HOLD_POSITIONS = [0.25, 0.5, 0.75, 1];

/**
 * A pressure-mode fill (D-Flow's): the DE1 pumps as hard as it can until the
 * pressure starts to build, then backs off on its own at the step's
 * pressure. A paddle has no such ceiling – fully open drives on towards the
 * pump's pressure – so by hand it fills at the position nearest the flow
 * most Decent profiles fill at (DECENT_PRESSURE_FILL_FLOW ml/s): still
 * fast, slow enough to ease off in time as the pressure builds.
 */
export const DECENT_PRESSURE_FILL_FLOW = 4;

/** A step that fills in pressure mode: pressure pump, on past a pressure. */
export function decentIsPressureFill(_step: {
  pump?: string;
  exit?: { type?: string; condition?: string };
}): boolean {
  return (
    _step?.pump === 'pressure' &&
    _step.exit?.type === 'pressure' &&
    _step.exit?.condition === 'over'
  );
}

/** Where a pressure-mode fill sets the paddle (1: fully open). */
export function decentFillPosition(_machine: IDecentMachineSettings): number {
  if (_machine?.control !== 'manual') return 1;
  let best = 1;
  let bestD = Infinity;
  for (const at of DECENT_HOLD_POSITIONS) {
    const d = Math.abs(
      decentPositionFlowAt(_machine, at, 0) - DECENT_PRESSURE_FILL_FLOW,
    );
    if (d < bestD) {
      best = at;
      bestD = d;
    }
  }
  return best;
}
/** Before the first drops, until learned: ¼ (the puck only soaks). */
export const DECENT_PRE_HOLD_POSITION = 0.25;

/** To the nearest of the hold positions (¼ … fully open). */
export function decentQuarter(_at: number): number {
  if (!Number.isFinite(_at)) return DECENT_PRE_HOLD_POSITION;
  return Math.min(1, Math.max(0.25, Math.round(_at * 4) / 4));
}

/**
 * Flow through the paddle at a position against `_p` bar in the group: the
 * calibrated flow (no puck, the pump's full pressure across the valve),
 * less as the group's pressure pushes back – like an orifice, with the
 * square root of the pressure across it; with the puck calibration run, its
 * measured power in place of the square root (learnedValveExp).
 */
export function decentPositionFlowAt(
  _machine: IDecentMachineSettings & { learnedValveExp?: number },
  _at: number,
  _p: number,
): number {
  const row = (_machine.positions ?? []).find((r) => r.at === _at);
  const open =
    row?.flow ??
    (_at >= 1 ? _machine.maxFlow : _machine.maxFlow * Math.max(0, _at));
  const top = _machine.maxPressure > 0 ? _machine.maxPressure : 9;
  const across = Math.max(0, top - Math.max(0, _p)) / top;
  const n = _machine.learnedValveExp > 0 ? _machine.learnedValveExp : 0.5;
  return open * Math.pow(across, n);
}

/**
 * Where to set the paddle for a pour by hand (a flow step), from ¼ … fully
 * open, once the puck's resistance is measured (after the first drops): the
 * pressure that flow takes through the puck – or the step's pressure limit,
 * if that comes first – and the position that passes what the puck takes at
 * that pressure (decentHoldPosition). The person steers from there by the
 * flow. Undefined before the resistance is known, or for a step that isn't
 * a steady flow.
 */
export function decentPourPosition(
  _machine: IDecentMachineSettings & { learnedValveExp?: number },
  _step:
    | {
        pump?: string;
        flow?: number;
        limiter?: { value?: number };
      }
    | undefined,
  _puckResistance: number | undefined,
): number | undefined {
  if (
    _machine?.control !== 'manual' ||
    _step?.pump !== 'flow' ||
    !(_step.flow > 0) ||
    !(_puckResistance > 0)
  ) {
    return undefined;
  }
  const top = _machine.maxPressure > 0 ? _machine.maxPressure : 9;
  const cap = Math.min(
    _step.limiter?.value > 0 ? _step.limiter.value : Infinity,
    top - 0.5,
  );
  const pressure = Math.min(_step.flow * _puckResistance, cap);
  return decentHoldPosition(_machine, pressure, _puckResistance);
}

/**
 * Where to set the paddle to hold `_pressure` bar, from ¼, ½, ¾, fully open.
 * With the puck's resistance measured (after the first drops): the position
 * whose flow at that pressure is nearest what the puck takes at it. Before:
 * what was learned for holds before the first drops, else ¼. The person
 * tunes from there, watching the pressure.
 */
export function decentHoldPosition(
  _machine: IDecentMachineSettings & { learnedPreHoldPos?: number },
  _pressure: number,
  _puckResistance?: number,
): number {
  if (!(_puckResistance > 0) || !(_pressure > 0)) {
    return decentQuarter(
      _machine.learnedPreHoldPos ?? DECENT_PRE_HOLD_POSITION,
    );
  }
  const need = _pressure / _puckResistance;
  let best = DECENT_HOLD_POSITIONS[0];
  for (const at of DECENT_HOLD_POSITIONS) {
    const d = Math.abs(decentPositionFlowAt(_machine, at, _pressure) - need);
    if (
      d <
      Math.abs(decentPositionFlowAt(_machine, best, _pressure) - need) - 1e-9
    ) {
      best = at;
    }
  }
  return best;
}

export interface IDecentPositionHint {
  kind: 'fully' | 'little' | 'about';
  label?: string;
  fraction: number;
}

export function describeDecentPosition(
  _machine: IDecentMachineSettings,
  _flow: number,
): IDecentPositionHint {
  const rows = [...(_machine.positions ?? [])].sort((a, b) => a.flow - b.flow);
  if (!rows.length) {
    const f = Math.min(1, _flow / _machine.maxFlow);
    return f >= 0.9
      ? { kind: 'fully', fraction: 1 }
      : { kind: 'about', label: Math.round(f * 4) + '/4', fraction: f };
  }
  const top = rows[rows.length - 1];
  if (_flow >= top.flow * 0.95 || _flow >= _machine.maxFlow) {
    return { kind: 'fully', fraction: 1 };
  }
  let best = rows[0];
  for (const r of rows) {
    if (Math.abs(r.flow - _flow) < Math.abs(best.flow - _flow)) {
      best = r;
    }
  }
  if (best.at === 0) {
    return { kind: 'little', fraction: 0.05 };
  }
  return {
    kind: 'about',
    label: best.label.replace(/ open$/, ''),
    fraction: best.at,
  };
}

/**
 * The machine as a shot runs with it: the person's learned delay in place of
 * the set one, the learned venting (`learnedVentTau`) – unless switched off.
 */
export type DecentLearnedKey =
  | 'delay'
  | 'ventTau'
  | 'flowLag'
  | 'flowCutLag'
  | 'maxFlow'
  | 'minFlow'
  | 'pos25'
  | 'pos50'
  | 'pos75'
  | 'maxPressure'
  | 'airVolume'
  | 'deadVolume'
  | 'groupVent'
  | 'fillVolume'
  | 'preHoldPos'
  /** the position given for the pre-infusion hold, and how it went (+1 too
   * open, 0 right, −1 too closed): the history shown in the settings */
  | 'preHoldTold'
  | 'preHoldOutcome'
  /** the puck calibration (decentLearning): how the paddle's flow falls
   * with the puck's pressure, how well that fits, and how far apart the
   * same position came out on a tighter and a looser puck */
  | 'valveExp'
  | 'valveRms'
  | 'valveRepeat';

/**
 * What each calibration run measures (its own; the reaction time comes
 * from every run and every shot). A run's values are recognised by these.
 */
export const DECENT_CALIBRATION_KEYS: Record<
  'water' | 'blind' | 'puck',
  DecentLearnedKey[]
> = {
  water: [
    'maxFlow',
    'minFlow',
    'pos25',
    'pos50',
    'pos75',
    'flowLag',
    'flowCutLag',
  ],
  blind: ['maxPressure', 'airVolume', 'deadVolume', 'groupVent'],
  puck: ['valveExp', 'valveRms', 'valveRepeat'],
};

/** The machine with what was learned that has no setting of its own. */
export type IDecentEffectiveMachine = IDecentMachineSettings & {
  learnedVentTau?: number;
  learnedFlowLag?: number;
  learnedFlowCutLag?: number;
  learnedAirVolume?: number;
  /** paddle position to start a pressure hold before the first drops */
  learnedPreHoldPos?: number;
  /** the puck calibration: q = free flow · ((Pmax − p)/Pmax)^n */
  learnedValveExp?: number;
};

export function decentEffectiveMachine(
  _machine: IDecentMachineSettings,
): IDecentEffectiveMachine {
  const m: IDecentEffectiveMachine = { ..._machine };
  const l = m.learned;
  if (m.useLearned === false || !l) {
    return m;
  }
  const clamp = (v: number, lo: number, hi: number) =>
    Math.min(hi, Math.max(lo, v));
  if (l.delay?.length) {
    m.actuationDelay = clamp(
      decentLearnedValue(l.delay, m.actuationDelay),
      0,
      4,
    );
  }
  if (l.maxFlow?.length) {
    m.maxFlow = clamp(decentLearnedValue(l.maxFlow, m.maxFlow), 0.5, 30);
  }
  if (l.maxPressure?.length) {
    m.maxPressure = clamp(
      decentLearnedValue(l.maxPressure, m.maxPressure),
      1,
      16,
    );
  }
  if (l.ventTau?.length) {
    m.learnedVentTau = clamp(decentLearnedValue(l.ventTau, 0.65), 0.2, 3);
  }
  if (l.flowLag?.length) {
    m.learnedFlowLag = clamp(decentLearnedValue(l.flowLag, 1.3), 0.2, 4);
  }
  if (l.flowCutLag?.length) {
    m.learnedFlowCutLag = clamp(decentLearnedValue(l.flowCutLag, 1.3), 0.05, 4);
  }
  if (l.minFlow?.length) {
    m.minFlow = clamp(decentLearnedValue(l.minFlow, m.minFlow), 0, m.maxFlow);
  }
  if (l.airVolume?.length) {
    m.learnedAirVolume = clamp(decentLearnedValue(l.airVolume, 10), 1, 80);
  }
  // the water before pressure builds in a real shot (pressure sensor), from
  // saved brews; an older measurement (kept on the machine) is the base
  if (l.fillVolume?.length) {
    m.learnedFillVolume = clamp(
      // (a measurement gone wrong – a timer started late – left out)
      decentLearnedValue(
        decentRobustFills(l.fillVolume.slice(-8)),
        m.learnedFillVolume ?? m.fillVolume,
      ),
      0,
      200,
    );
  }
  if (l.valveExp?.length) {
    m.learnedValveExp = clamp(decentLearnedValue(l.valveExp, NaN), 0.2, 1.5);
  }
  if (l.preHoldPos?.length) {
    m.learnedPreHoldPos = decentQuarter(
      decentLearnedValue(l.preHoldPos, DECENT_PRE_HOLD_POSITION),
    );
  }
  // the paddle positions: measured flows (closed / fully open as above)
  if (m.positions?.length) {
    const at: Record<string, DecentLearnedKey> = {
      '0.25': 'pos25',
      '0.5': 'pos50',
      '0.75': 'pos75',
    };
    m.positions = m.positions.map((p) => {
      if (p.at <= 0) return { ...p, flow: m.minFlow };
      if (p.at >= 1) return { ...p, flow: m.maxFlow };
      const k = at[String(p.at)];
      return k && l[k]?.length
        ? { ...p, flow: clamp(decentLearnedValue(l[k], p.flow), 0, m.maxFlow) }
        : p;
    });
  }
  return m;
}

/**
 * A saved brew's measurements added to the machine (the last 8 of each kept),
 * remembered by the brew's id.
 */
export function decentAddLearning(
  _machine: IDecentMachineSettings,
  _brewId: string,
  _values: Partial<Record<string, number[]>>,
): boolean {
  const keys = Object.keys(_values ?? {}).filter(
    (k) => k !== 'skipped' && _values[k]?.length,
  ) as DecentLearnedKey[];
  if (!keys.length) return false;
  const learned = { ...(_machine.learned ?? {}) };
  const mine: Partial<Record<DecentLearnedKey, number[]>> = {};
  for (const k of keys) {
    learned[k] = [...(learned[k] ?? []), ..._values[k]].slice(-8);
    mine[k] = [..._values[k]];
  }
  _machine.learned = learned;
  if (_brewId) {
    const by = { ...(_machine.learnedBy ?? {}), [_brewId]: mine };
    // only brews whose values can still be in the last 8 are worth keeping
    const ids = Object.keys(by);
    for (const id of ids.slice(0, Math.max(0, ids.length - 40))) delete by[id];
    _machine.learnedBy = by;
  }
  return true;
}

/** Take a deleted brew's measurements back out of the machine. */
export function decentForgetBrew(
  _machine: IDecentMachineSettings,
  _brewId: string,
  /** only these measurements (the rest of the brew's stay) */
  _keys?: DecentLearnedKey[],
): boolean {
  const mine = _machine?.learnedBy?.[_brewId];
  if (!mine) return false;
  const learned = { ...(_machine.learned ?? {}) };
  const keys = (Object.keys(mine) as DecentLearnedKey[]).filter(
    (k) => !_keys || _keys.includes(k),
  );
  if (!keys.length) return false;
  for (const k of keys) {
    const list = [...(learned[k] ?? [])];
    for (const v of mine[k] ?? []) {
      // the most recent equal value (it may already have dropped out)
      const i = list.lastIndexOf(v);
      if (i >= 0) list.splice(i, 1);
    }
    if (list.length) learned[k] = list;
    else delete learned[k];
  }
  _machine.learned = learned;
  const by = { ..._machine.learnedBy };
  const rest = { ...mine };
  for (const k of keys) delete rest[k];
  if (Object.keys(rest).length) by[_brewId] = rest;
  else delete by[_brewId];
  _machine.learnedBy = by;
  return true;
}

/**
 * Forget what a bean's shots taught that belongs to the bean (the water
 * before the pressure builds), keeping what belongs to the machine and the
 * person (reaction time, paddle flows …). A bag that is finished, or that
 * behaves differently next time. Returns how many shots it touched.
 */
export function decentForgetBean(
  _machine: IDecentMachineSettings,
  _bean: string,
  _brew: (_id: string) => { bean?: string } | undefined,
): number {
  let n = 0;
  for (const id of Object.keys(_machine?.learnedBy ?? {})) {
    let b: { bean?: string } | undefined;
    try {
      b = _brew(id);
    } catch {
      b = undefined;
    }
    if ((b?.bean ?? '') !== _bean) continue;
    if (decentForgetBrew(_machine, id, ['fillVolume'])) n++;
  }
  return n;
}

/**
 * Forget single measurements (a row of the settings' list): their values,
 * and each remembered brew's share of them – the rest stays.
 */
export function decentForgetKeys(
  _machine: IDecentMachineSettings,
  _keys: DecentLearnedKey[],
): boolean {
  let changed = false;
  for (const id of Object.keys(_machine?.learnedBy ?? {})) {
    changed = decentForgetBrew(_machine, id, _keys) || changed;
  }
  const learned = { ...(_machine.learned ?? {}) };
  for (const k of _keys) {
    if (learned[k]) {
      delete learned[k];
      changed = true;
    }
  }
  _machine.learned = learned;
  return changed;
}

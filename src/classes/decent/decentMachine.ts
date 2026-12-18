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
   * plus the group's dead volume (ml). Learned from shots with a pressure
   * sensor (`learnedFillVolume`).
   */
  fillVolume: number;
  /** Seconds between a cue and the machine actually changing (human + valve). */
  actuationDelay: number;
  /** Fill volume observed with a pressure sensor (ml), overrides fillVolume. */
  learnedFillVolume?: number;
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
      // Owners measure ~5.2–6.5 ml/s fully open (stock pump 10 bar ≈ 6.5,
      // pump set to 9 bar ≈ 5.2); Lelit: 100–110 ml in 20 s at 10 bar.
      maxFlow: 6,
      // As shipped the paddle closes to ~1.5 ml/s.
      minFlow: 1.5,
      maxPressure: 10,
      fillVolume: 40,
      actuationDelay: 1,
    },
    source:
      'home-barista.com owner measurements (5.2–6.5 ml/s fully open, ~1.5 ml/s closed) and Lelit’s statement of 100–110 ml in 20 s at 10 bar',
  },
  {
    id: 'lelit_bianca_low_flow',
    label: 'DECENT_MACHINE.PRESET_LELIT_BIANCA_LOW_FLOW',
    settings: {
      control: 'manual',
      // Bianca V3 Low Flow mode: 3 ml/s fully open, 1.6 ml/s half closed.
      maxFlow: 3,
      minFlow: 1.6,
      maxPressure: 10,
      fillVolume: 40,
      actuationDelay: 1,
    },
    source:
      'home-barista.com Bianca V3 review: Low Flow mode 3 ml/s with the paddle fully open, 1.6 ml/s half closed',
  },
  {
    id: 'e61_flow_control',
    label: 'DECENT_MACHINE.PRESET_E61_FLOW_CONTROL',
    settings: {
      control: 'manual',
      // Most E61s restrict a rotary pump to ~12 ml/s with the gicleur.
      maxFlow: 12,
      minFlow: 1.5,
      maxPressure: 9,
      fillVolume: 40,
      actuationDelay: 1,
    },
    source:
      'home-barista.com: most E61 machines restrict the rotary pump to around 12 ml/s',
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
      fillVolume: 40,
      actuationDelay: 0,
    },
    source: 'D-Flow / A-Flow fill steps (8 ml/s)',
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
  return { preset: preset.id, ...preset.settings };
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
  merged.fillVolume = clamp(merged.fillVolume, 0, 200, base.fillVolume);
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

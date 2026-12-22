import { IDecentProfile, IDecentStep } from './decentProfile';
import { DecentProfileParser } from './decentProfileParser';

/**
 * Calibration runs, followed like any profile on the brew screen – with no
 * coffee. On each ding the person moves the paddle (or the lever) as asked,
 * as quickly as they can; the recording is then fitted (decentLearning) for
 * what belongs to the machine and to the person, so that on real shots only
 * the puck is left to work out.
 *
 * water: no portafilter, a large cup (300 ml or more) on the scale under
 *   the group – the flow at each paddle position, how fast the flow follows
 *   the paddle both ways, the person's reaction time. Needs the scale.
 * blind: a blind basket in the portafilter, the pressure sensor on the
 *   group – the pump's pressure, the water the group takes before pressure
 *   builds and the air trapped in it, how fast the group vents when the
 *   pump stops. Needs the pressure sensor (and the water run first, for the
 *   flow and the reaction time).
 */
export type DecentCalibrationKind = 'water' | 'blind';

export const DECENT_CALIBRATION_IDS: Record<DecentCalibrationKind, string> = {
  water: 'calibrate-water',
  blind: 'calibrate-blind',
};

/** The sensor each run needs. */
export const DECENT_CALIBRATION_NEEDS: Record<
  DecentCalibrationKind,
  'scale' | 'pressure'
> = { water: 'scale', blind: 'pressure' };

interface ICalStep {
  name: string;
  say: string;
  /** 0 closed … 1 fully open; −1 pump off */
  at: number;
  seconds: number;
}

const WATER: ICalStep[] = [
  {
    name: 'Ready',
    say: 'No coffee, no portafilter – big cup on the scale. Pump off',
    at: -1,
    seconds: 5,
  },
  {
    name: 'Pump on, closed',
    say: 'Lift the lever, paddle closed',
    at: 0,
    seconds: 5,
  },
  { name: 'Fully open', say: 'Open the paddle fully', at: 1, seconds: 5 },
  { name: 'Closed', say: 'Close the paddle', at: 0, seconds: 4 },
  { name: '½ open', say: 'Paddle to ½ open', at: 0.5, seconds: 5 },
  { name: '¼ open', say: 'Paddle to ¼ open', at: 0.25, seconds: 5 },
  { name: '¾ open', say: 'Paddle to ¾ open', at: 0.75, seconds: 5 },
  { name: 'Fully open again', say: 'Open the paddle fully', at: 1, seconds: 5 },
  { name: 'Closed again', say: 'Close the paddle', at: 0, seconds: 4 },
  { name: 'Pump off', say: 'Lower the lever', at: -1, seconds: 6 },
];

const BLIND: ICalStep[] = [
  {
    name: 'Ready',
    say: 'No coffee: blind basket in, pressure sensor on. Pump off',
    at: -1,
    seconds: 5,
  },
  {
    name: 'Pump on, fully open',
    say: 'Paddle fully open, lift the lever',
    at: 1,
    seconds: 12,
  },
  { name: 'Pump off', say: 'Lower the lever', at: -1, seconds: 8 },
  {
    name: 'Pump on, ½ open',
    say: 'Paddle to ½ open, lift the lever',
    at: 0.5,
    seconds: 15,
  },
  { name: 'Pump off again', say: 'Lower the lever', at: -1, seconds: 8 },
];

function build(_title: string, _notes: string, _steps: ICalStep[]) {
  // parse one plain step for the full shape, then set each from the list
  const base = DecentProfileParser.parseText(
    'advanced_shot {{exit_if 0 flow 0 volume 500 transition fast exit_flow_under 0 ' +
      'temperature 93 weight 0.0 name {x} pressure 0 sensor coffee pump flow ' +
      'exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 seconds 5}}\n' +
      `author Beanconqueror\nread_only 1\nprofile_title {${_title}}\n` +
      `profile_notes {${_notes}}\nfinal_desired_shot_weight_advanced 0\n` +
      'beverage_type calibrate\nsettings_profile_type settings_2c\n',
  );
  const template = base.steps[0];
  base.steps = _steps.map(
    (s): IDecentStep => ({
      ...template,
      name: s.name,
      say: s.say,
      calibrationAt: s.at,
      // for the chart: roughly the flow of that position (no puck)
      flow: s.at < 0 ? 0 : 1.5 + 6.5 * s.at,
      seconds: s.seconds,
      exit: undefined,
      limiter: undefined,
    }),
  );
  return base;
}

export function decentCalibrationProfile(
  _kind: DecentCalibrationKind,
): IDecentProfile {
  const p =
    _kind === 'water'
      ? build(
          'Calibrate · water (no coffee, no portafilter)',
          'No coffee and no portafilter: a large cup (300 ml or more) on the scale under the group. Needs the scale. On each ding move the paddle or the lever as asked, as quickly as you can. Measures the flow at each paddle position, how fast the flow follows the paddle, and your reaction time.',
          WATER,
        )
      : build(
          'Calibrate · blind basket (no coffee)',
          'No coffee: a blind basket in the portafilter. Needs the pressure sensor; run the water calibration first. On each ding move the paddle or the lever as asked, as quickly as you can. Measures the pump pressure, the water and air in the group, and how fast it vents.',
          BLIND,
        );
  p.calibration = _kind;
  p.builtin_id = DECENT_CALIBRATION_IDS[_kind];
  p.target_weight = 0;
  return p;
}

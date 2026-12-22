import { IDecentProfile } from './decentProfile';
import { DecentProfileParser } from './decentProfileParser';

/**
 * Calibration runs, followed like any profile on the brew screen: the paddle
 * opened fully and closed again on each ding, twice. What the scale and the
 * pressure sensor record is then fitted (decentLearnCalibration) for the
 * machine's flow, lag and pump maximum and the person's delay.
 *
 * water: no portafilter, a large cup (≥ 250 ml) on the scale under the group.
 * blind: a blind basket in the portafilter, the pressure sensor on the group.
 */
export type DecentCalibrationKind = 'water' | 'blind';

export const DECENT_CALIBRATION_IDS: Record<DecentCalibrationKind, string> = {
  water: 'calibrate-water',
  blind: 'calibrate-blind',
};

const step = (_name: string, _flow: number, _seconds: number) =>
  `{exit_if 0 flow ${_flow} volume 500 transition fast exit_flow_under 0 ` +
  `temperature 93 weight 0.0 name {${_name}} pressure 0 sensor coffee ` +
  `pump flow exit_flow_over 6 exit_pressure_over 11 exit_pressure_under 0 ` +
  `seconds ${_seconds}}`;

function tcl(_title: string, _open: number, _notes: string): string {
  const steps = [
    step('Ready', 0, 4),
    step('Open fully', 8, _open),
    step('Close', 0, 5),
    step('Open fully again', 8, _open),
    step('Close again', 0, 6),
  ].join(' ');
  return (
    `advanced_shot {${steps}}\nauthor Beanconqueror\nread_only 1\n` +
    `profile_title {${_title}}\nprofile_notes {${_notes}}\n` +
    `final_desired_shot_weight_advanced 0\nfinal_desired_shot_volume_advanced 0\n` +
    `beverage_type calibrate\nsettings_profile_type settings_2c\n`
  );
}

export function decentCalibrationProfile(
  _kind: DecentCalibrationKind,
): IDecentProfile {
  const p =
    _kind === 'water'
      ? DecentProfileParser.parseText(
          tcl(
            'Calibrate · water, no portafilter',
            5,
            'No portafilter: a large cup (250 ml or more) on the scale under the group. On each ding open the paddle fully, or close it, as quickly as you can. Measures the flow with the paddle fully open, how fast it follows the paddle, and your reaction time.',
          ),
        )
      : DecentProfileParser.parseText(
          tcl(
            'Calibrate · blind basket',
            10,
            'A blind basket in the portafilter, the pressure sensor connected. On each ding open the paddle fully, or close it, as quickly as you can. Measures the pump pressure and your reaction time.',
          ),
        );
  p.calibration = _kind;
  p.builtin_id = DECENT_CALIBRATION_IDS[_kind];
  p.target_weight = 0;
  return p;
}

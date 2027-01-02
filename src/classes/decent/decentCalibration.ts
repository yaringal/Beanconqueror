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
 * puck: a real shot (coffee to throw away) – after a gentle fill and soak,
 *   the pour holds the paddle at ¼, ½, ¾, fully open, then ¾, ½ and ¼
 *   again: the flow each passes with the puck's pressure behind it. The paddle is a valve before the puck:
 *   its flow depends on its opening and the pressure across it, the puck
 *   only sets where the pressure sits – so one curve per position, which
 *   the puck walks along as it loosens (each position but fully open comes
 *   twice, on a tighter and a looser puck: the check). Needs the scale and the pressure sensor (and
 *   both runs above first, for the free flows and the pump's pressure).
 */
export type DecentCalibrationKind = 'water' | 'blind' | 'puck';

export const DECENT_CALIBRATION_IDS: Record<DecentCalibrationKind, string> = {
  water: 'calibrate-water',
  blind: 'calibrate-blind',
  puck: 'calibrate-puck',
};

/** The sensors each run needs. */
export const DECENT_CALIBRATION_NEEDS: Record<
  DecentCalibrationKind,
  ('scale' | 'pressure')[]
> = { water: ['scale'], blind: ['pressure'], puck: ['scale', 'pressure'] };

interface ICalStep {
  name: string;
  say: string;
  /** 0 closed … 1 fully open; −1 pump off */
  at: number;
  seconds: number;
  /** ends early: as the pressure passes this (bar) */
  pressureOver?: number;
  /** ends early: at this weight in the cup (g) */
  weight?: number;
  /** a position held to measure (the puck run's pour) */
  measure?: boolean;
}

const WATER: ICalStep[] = [
  {
    name: 'Ready',
    say: 'No coffee, no portafilter – big cup on the scale. Paddle closed, pump off',
    at: -1,
    seconds: 5,
  },
  {
    name: 'Pump on, closed',
    say: 'Lift the lever (the paddle stays closed)',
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
    say: 'No coffee: blind basket in, pressure sensor on. Paddle fully open, pump off',
    at: -1,
    seconds: 5,
  },
  {
    name: 'Pump on, fully open',
    say: 'Lift the lever (the paddle stays fully open)',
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

/**
 * The puck run's holds (s): long enough for the flow and the pressure to
 * settle after each move (4 s was not – the cup's flow was still moving);
 * only a hold that settled is used (decentLearnPuckValve).
 */
const PUCK_HOLD = 8;

const PUCK: ICalStep[] = [
  {
    name: 'Ready',
    say: 'A shot: 15 g of coffee you can throw away, a big cup. Paddle ¾ open, pump off',
    at: -1,
    seconds: 5,
  },
  {
    name: 'Fill',
    say: 'Lift the lever (the paddle stays ¾ open)',
    at: 0.75,
    seconds: 15,
    pressureOver: 0.5,
  },
  {
    name: 'Soak',
    say: 'Close to ¼ – let it soak until the first drops',
    at: 0.25,
    seconds: 20,
    weight: 1,
  },
  ...(
    [
      ['¼ open', 'Paddle to ¼ open – keep it there if it already is', 0.25],
      ['½ open', 'Paddle to ½ open', 0.5],
      ['¾ open', 'Paddle to ¾ open', 0.75],
      ['Fully open', 'Open the paddle fully', 1],
      ['¾ open again', 'Paddle to ¾ open', 0.75],
      ['½ open again', 'Paddle to ½ open', 0.5],
      ['¼ open again', 'Paddle to ¼ open', 0.25],
    ] as [string, string, number][]
  ).map(
    ([name, say, at]): ICalStep => ({
      name,
      say,
      at,
      seconds: PUCK_HOLD,
      measure: true,
    }),
  ),
  { name: 'Pump off', say: 'Lower the lever', at: -1, seconds: 5 },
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
      exit:
        s.pressureOver > 0
          ? { type: 'pressure', condition: 'over', value: s.pressureOver }
          : undefined,
      weight: s.weight ?? 0,
      calibrationMeasure: s.measure || undefined,
      limiter: undefined,
    }),
  );
  return base;
}

export function decentCalibrationProfile(
  _kind: DecentCalibrationKind,
): IDecentProfile {
  const p =
    _kind === 'puck'
      ? build(
          'Calibrate (paddle with a puck)',
          'A real shot: 15 g of coffee, the scale and the pressure sensor; run the flow and the pressure calibrations first. On each ding move the paddle as asked, as quickly as you can. After a gentle fill and soak, the pour holds the paddle at ¼, ½, ¾, fully open, then ¾, ½ and ¼ again, 8 s each: how much each position lets through with the puck behind it (each on a tighter and a looser puck), so that pours can say where to set the paddle. About 170 g comes out: use coffee you can throw away, and a big cup.',
          PUCK,
        )
      : _kind === 'water'
        ? build(
            'Calibrate (flow)',
            'No coffee and no portafilter: a large cup (300 ml or more) on the scale under the group. Needs the scale. On each ding move the paddle or the lever as asked, as quickly as you can. Measures the flow at each paddle position, how fast the flow follows the paddle, and your reaction time.',
            WATER,
          )
        : build(
            'Calibrate (pressure)',
            'No coffee: a blind basket in the portafilter. Needs the pressure sensor; run the water calibration first. On each ding move the paddle or the lever as asked, as quickly as you can. Measures the pump pressure, the water and air in the group, and how fast it vents.',
            BLIND,
          );
  p.calibration = _kind;
  p.builtin_id = DECENT_CALIBRATION_IDS[_kind];
  p.target_weight = 0;
  return p;
}

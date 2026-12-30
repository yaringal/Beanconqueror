import { decentDialInId } from './decentDialIn';
import { IDecentMachineSettings } from './decentMachine';
import {
  decentSoftFlowLimit,
  decentWithoutUnreachableExits,
  IDecentProfile,
  IDecentStep,
} from './decentProfile';
import { DecentShotModel, IDecentPuckParams } from './decentShotModel';
import { DFlow } from './dFlow';

/** One live measurement. Leave a value undefined when the sensor has no new data. */
export interface IDecentSample {
  /** bar – e.g. from a Bluetooth pressure monitor */
  pressure?: number;
  /** g/s – from the smart scale. NB: this is *cup* flow, not pump flow. */
  flow?: number;
  /** g – cumulative cup weight from the smart scale */
  weight?: number;
}

export interface IDecentTargetPoint {
  /** seconds since the shot started */
  t: number;
  /** target pressure (bar) when the step controls pressure, else null */
  pressure: number | null;
  /** target flow (ml/s) when the step controls flow, else null */
  flow: number | null;
  /** pressure ceiling (bar) on flow steps with a limiter, else null */
  pressureLimit: number | null;
  /** flow ceiling (ml/s) on pressure steps with a limiter, else null */
  flowLimit: number | null;
  /**
   * a soft flow limit's range (decentSoftFlowLimit): the model lowers the
   * pressure the faster it flows (DecentShotModel.applyLimiter); unset for
   * a plain limit
   */
  flowLimitRange?: number;
  /** the flow limit line to draw: null for a soft limit, which shows as the
   * curved pressure target instead */
  flowLimitDrawn?: number | null;
  /** predicted cup weight (g) – only set on projected points */
  estWeight?: number;
  /** index of the step this point belongs to */
  step?: number;
}

export type DecentStepEndReason =
  | 'time'
  | 'exit'
  | 'weight'
  | 'volume'
  | 'skipped'
  | 'manual'
  | 'target_weight'
  /** ended on a value no sensor measures – the shot model estimated it */
  | 'estimated';

export interface IDecentTransition {
  t: number;
  fromStep: number;
  /** -1 when the profile finished */
  toStep: number;
  reason: DecentStepEndReason;
}

export type DecentConditionKind =
  | 'time'
  | 'exit'
  | 'weight'
  | 'volume'
  | 'target_weight';

export interface IDecentConditionState {
  kind: DecentConditionKind;
  /** pressure / flow for exit conditions */
  type?: 'pressure' | 'flow';
  condition?: 'over' | 'under';
  value: number;
  /** current value – measured, or estimated by the shot model */
  current?: number;
  /** true when `current` is a model estimate */
  estimated?: boolean;
  /** false when no sensor delivers the measurement (the shot model stands in) */
  tracked: boolean;
  /** manual machines: exit is paused while the person reacts to the step */
  waiting?: boolean;
}

export interface IDecentTrackerState {
  started: boolean;
  finished: boolean;
  finishReason?: DecentStepEndReason | 'steps';
  stepIndex: number;
  stepCount: number;
  step?: IDecentStep;
  nextStep?: IDecentStep;
  stepElapsed: number;
  /** seconds until the step's time limit */
  stepRemaining: number;
  /** predicted seconds until the next step starts */
  nextStepEta?: number;
  /** predicted seconds until the profile ends (stop at weight / last step) */
  finishEta?: number;
  /**
   * The shot is predicted to end at the stop weight; false when its steps
   * run out first (e.g. Blooming Espresso: its 60 g is only a cap).
   */
  finishByWeight?: boolean;
  /**
   * The plan: current and upcoming steps that will run, with their
   * (predicted) start in seconds since the shot started.
   */
  plan: { step: number; startsAt: number }[];
  target: IDecentTargetPoint;
  conditions: IDecentConditionState[];
  measured: { pressure?: number; flow?: number; weight?: number };
  /**
   * Which of the step's limits is in charge instead of its target (set by
   * the live session): 'pressure' – a flow step at its pressure limit.
   */
  limitInCharge?: 'pressure' | 'flow';
  /**
   * By hand (set by the live session): the step whose phase the screen
   * shows ahead of the step running – its move was cued (the ding is "do
   * this now", so the screen says the same).
   */
  aheadStep?: number;
  /**
   * By hand: a fill that waits for a pressure is in its second move – the
   * puck is (about to be) full, close down and let the pressure reach the
   * step's exit.
   */
  fillClosing?: boolean;
  /** By hand: seconds until that second move is due (before it is cued) */
  closeEta?: number;
  /**
   * By hand, a pressure held before the first drops (the step on the
   * screen): nothing leaves the puck yet, so it climbs at any opening –
   * 'keep' (the paddle stays where it was) or 'set' while it climbs, until
   * the close-down is cued (holdClosing).
   */
  holdRising?: 'keep' | 'set';
  /** By hand: that hold's close-down was cued – close almost fully */
  holdClosing?: boolean;
  /** By hand: seconds until the hold's close-down is due (while it climbs) */
  holdCloseEta?: number;
  /** By hand: the next phase's step, when it is such a hold (and how) */
  riseNext?: { step: number; keep: boolean };
  /**
   * By hand: the next phase's step, when it is a pour whose pressure limit
   * the model expects to be in charge from its start (limitInCharge)
   */
  limitNext?: number;
  /** the puck's resistance as measured this shot (bar per g/s), if it was */
  puckResistance?: number;
}

/** What the shot model expects the sensors to show (the idealised shot). */
export interface IDecentCurvePoint {
  t: number;
  pressure: number;
  /** flow into the cup (g/s), like a scale measures it */
  flow: number;
  weight: number;
}

export interface IDecentPrediction {
  points: IDecentTargetPoint[];
  /** expected pressure / cup flow / weight, sampled every CURVE_DT seconds */
  curve?: IDecentCurvePoint[];
  events: IDecentTransition[];
  /** absolute time the profile is predicted to end */
  finishAt?: number;
}

export interface IDecentTrackerOptions {
  /** EMA time constant for the flow signal (s). Scale flow is noisy. */
  flowSmoothingSeconds?: number;
  /** EMA time constant for the pressure signal (s). */
  pressureSmoothingSeconds?: number;
  /** de1app ignores stop-at-weight in the first seconds of the shot. */
  ignoreTargetWeightFirstSeconds?: number;
  /** The machine the profile is followed on (from the preparation). */
  machine?: Partial<IDecentMachineSettings>;
  /** Puck properties – usually only the dose; the rest are defaults. */
  puck?: Partial<IDecentPuckParams>;
  /** How far ahead the prediction simulates (s). */
  maxPredictionSeconds?: number;
  /** Minimum time between two recorded history points (s). */
  historyResolution?: number;
}

const DEFAULT_OPTIONS: Required<IDecentTrackerOptions> = {
  flowSmoothingSeconds: 0.8,
  pressureSmoothingSeconds: 0.3,
  ignoreTargetWeightFirstSeconds: 5,
  machine: {},
  puck: {},
  maxPredictionSeconds: 240,
  historyResolution: 0.1,
};

const MAX_STEP_ADVANCES_PER_UPDATE = 64;
const SIMULATION_DT = 0.1;

interface IEndCheckValues {
  pressure?: number;
  flow?: number;
  weight?: number;
  stepVolume?: number;
}

/**
 * Live state machine that follows a Decent profile from external sensor data
 * (smart scale + pressure monitor) the way a DE1 follows it from its
 * internal sensors:
 *
 *  - a step ends when its time limit is reached, when its exit condition is
 *    met (pressure/flow over/under), when the cup weight passes the step's
 *    "move on at weight" value (de1app semantics: cumulative scale weight) or
 *    when the step's water volume is used up
 *  - steps with 0 seconds are skipped (A-Flow uses this to toggle stages)
 *  - "smooth" steps ramp the setpoint over the step's time, like the DE1
 *    firmware's Interpolate flag; an earlier exit cuts the ramp short
 *  - the shot finishes at the profile's stop-at-weight (not during
 *    preinfusion steps, not in the first seconds) or after the last step
 *
 * A {@link DecentShotModel} runs alongside. It stands in for sensors that are
 * missing (pump flow, pumped volume, pressure without a gauge…) and
 * predicts when every upcoming step will start.
 */
export class DecentProfileTracker {
  public readonly profile: IDecentProfile;
  private readonly options: Required<IDecentTrackerOptions>;

  public history: IDecentTargetPoint[] = [];
  public transitions: IDecentTransition[] = [];

  private started = false;
  private finished = false;
  private finishReason: IDecentTrackerState['finishReason'];
  private stepIndex = 0;
  private stepStart = 0;
  private lastT = 0;
  private stepEntryPressure: number = undefined;
  private stepEntryFlow: number = undefined;

  private pressure: number = undefined;
  private flow: number = undefined;
  private weight: number = undefined;
  private sampleT: { pressure?: number; flow?: number } = {};
  private sensors = { pressure: false, flow: false, weight: false };

  private stepStarts: number[] = [];
  private stepEnds: number[] = [];

  private model: DecentShotModel;
  private predictionCache: { t: number; prediction: IDecentPrediction } =
    undefined;

  constructor(_profile: IDecentProfile, _options?: IDecentTrackerOptions) {
    _profile = decentWithoutUnreachableExits(_profile);
    this.profile = _profile;
    this.options = DecentProfileTracker.withDialledInPuck(_profile, {
      ...DEFAULT_OPTIONS,
      ...(_options || {}),
    });
    this.model = this.newModel();
  }

  /** Weight in the cup: measured, or the shot model's estimate (g). */
  public cupWeight(): number | undefined {
    if (isNum(this.weight)) {
      return this.weight;
    }
    return this.started ? this.model.state.weight : undefined;
  }

  /** Puck parameters in use (after dialling in for the profile). */
  public get puck(): Partial<IDecentPuckParams> {
    return this.options.puck;
  }

  /**
   * The idealised shot assumes a puck ground *for this profile*: when the
   * pour holds a flow under a pressure limit (D-Flow, A-Flow …), the puck's
   * resistance is chosen so the target flow is reached at ~85 % of the limit
   * – the way a barista would dial the grind in. Without this, a profile
   * asking for more flow than a "default" puck allows (e.g. D-Flow fruit:
   * 2.2 ml/s under 7 bar) would show the limit capping the flow.
   * An explicitly given puck resistance always wins; during the shot the
   * model follows the real measurements anyway.
   */
  public static dialledInResistance(
    _profile: IDecentProfile,
  ): number | undefined {
    const steps = _profile.steps || [];
    const countStart = _profile.target_volume_count_start || 0;
    let best: IDecentStep | undefined;
    steps.forEach((step, index) => {
      if (
        step.seconds > 0 &&
        step.pump === 'flow' &&
        step.flow > 0 &&
        step.limiter?.value > 0 &&
        index >= countStart &&
        (!best || step.seconds > best.seconds)
      ) {
        best = step;
      }
    });
    if (!best) {
      return undefined;
    }
    const r = (0.85 * best.limiter.value) / best.flow;
    return Math.min(12, Math.max(1.5, Math.round(r * 100) / 100));
  }

  private static dialCache = new Map<string, number>();

  /**
   * The grind each built-in profile's guide aims for, as a target on the
   * idealised shot (see decentDialIn.ts for the sources):
   * – D-Flow and Rao Allongé: the pressure just touches the limit (D-Flow's
   *   "right" shot; Allongé's 8–9 bar peak under its 8.6 bar cap),
   * – Adaptive v3: a peak around 8.5 bar, under its 8.6 bar limit,
   * – the milk-drink flow profile and Blooming Espresso: a peak in the
   *   middle of 6–9 bar,
   * – Extractamundo Dos: about 2.5 g/s at the end (2.5–4), a peak near 4 bar,
   * – LRv3: about 32 s (30–35); Gentle and sweet: about 35 s (the mellower,
   *   sweeter of its two styles).
   */
  private static dialTarget(_profile: IDecentProfile):
    | {
        metric: 'peak' | 'endFlow' | 'finish';
        value: number;
        /** a peak counts from this step on (the pour, not the fill) */
        fromStep?: number;
      }
    | undefined {
    const id = decentDialInId(_profile);
    const limitOf = () =>
      Math.max(
        0,
        ...(_profile.steps || []).map((st) => st.limiter?.value || 0),
      );
    switch (id) {
      case 'dflow':
        // Damian's Q and La Pavoni: a peak in the middle of 6–9 bar
        if (DFlow.style(_profile)) {
          return { metric: 'peak', value: 7.5, fromStep: 2 };
        }
        return _profile.steps[2]?.limiter?.value > 0
          ? {
              metric: 'peak',
              value: 0.98 * _profile.steps[2].limiter.value,
              fromStep: 2,
            }
          : undefined;
      case 'allonge':
        return { metric: 'peak', value: 0.98 * (limitOf() || 8.6) };
      case 'blooming': {
        // Decent's guide: a 6–9 bar peak, after the bloom
        const ramp = (_profile.steps || []).findIndex(
          (st) => (st.name || '').toLowerCase() === 'ramp',
        );
        return {
          metric: 'peak',
          value: 7.5,
          fromStep: ramp >= 0 ? ramp : undefined,
        };
      }
      case 'adaptive': {
        // the pour's peak: from Pressurize (the first high-pressure step)
        const pour = (_profile.steps || []).findIndex(
          (st) => st.pump === 'pressure' && st.pressure >= 6,
        );
        return {
          metric: 'peak',
          value: Math.min(8.5, 0.98 * (limitOf() || 9)),
          fromStep: pour >= 0 ? pour : undefined,
        };
      }
      case 'milky':
        // the guide's 6–9 bar peak is the end of the fast fill: a real
        // Milky shot peaks at 7 bar there, then pours at ~2 bar
        return { metric: 'peak', value: 7.5 };
      case 'extractamundo':
        // the bottom of the guide's 2.5–4 g/s: with a puck that barely
        // changes during the shot, aiming higher pulls the peak pressure
        // down to ~2.7 bar, where owners report peaks of 4–6 bar
        return { metric: 'endFlow', value: 2.5 };
      case 'lrv3':
        return { metric: 'finish', value: 32 };
      case 'gentle':
        return { metric: 'finish', value: 35 };
    }
    return undefined;
  }

  /** Puck resistance that gives the guide's target (undefined: no target). */
  private static guideResistance(
    _profile: IDecentProfile,
    _options: Required<IDecentTrackerOptions>,
  ): number | undefined {
    const target = DecentProfileTracker.dialTarget(_profile);
    if (!target) {
      return undefined;
    }
    const key = JSON.stringify([
      _profile.steps,
      _profile.target_weight,
      _options.machine,
      _options.puck,
    ]);
    const cached = DecentProfileTracker.dialCache.get(key);
    if (cached !== undefined) {
      return cached;
    }
    const measure = (_r: number): number => {
      const opts = {
        ..._options,
        puck: { ...(_options.puck || {}), resistance: _r },
      };
      const model = new DecentShotModel(opts.machine, opts.puck);
      model.reset(0);
      model.onStepChange(0, _profile.steps[0]?.pump);
      const pred = DecentProfileTracker.simulate(_profile, opts, model, 0, 0, {
        pressure: 0,
        flow: 0,
      });
      const curve = pred.curve || [];
      if (target.metric === 'finish') {
        return pred.finishAt ?? Infinity;
      }
      if (target.metric === 'endFlow') {
        const end = pred.finishAt ?? curve[curve.length - 1]?.t ?? 0;
        const tail = curve.filter((c) => c.t >= end - 4 && c.t <= end - 0.5);
        return tail.length
          ? tail.reduce((a, c) => a + c.flow, 0) / tail.length
          : 0;
      }
      // the peak once the first drops are in the cup (not the fill's jump),
      // and from the pour step on where the target names one
      const from =
        target.fromStep !== undefined
          ? (pred.events.find((e) => e.toStep >= target.fromStep)?.t ??
            Infinity)
          : 0;
      return Math.max(
        0,
        ...curve
          .filter((c) => c.weight >= 0.5 && c.t >= from)
          .map((c) => c.pressure),
      );
    };
    // a finer grind (higher resistance) raises the peak and the shot time
    // and lowers the flow
    const rising = target.metric !== 'endFlow';
    let lo = 0.3;
    let hi = 20;
    for (let i = 0; i < 16; i++) {
      const mid = Math.sqrt(lo * hi);
      const v = measure(mid);
      if (v >= target.value === rising) {
        hi = mid;
      } else {
        lo = mid;
      }
    }
    const r = Math.round(hi * 100) / 100;
    if (DecentProfileTracker.dialCache.size > 50) {
      DecentProfileTracker.dialCache.clear();
    }
    DecentProfileTracker.dialCache.set(key, r);
    return r;
  }

  private static withDialledInPuck(
    _profile: IDecentProfile,
    _options: Required<IDecentTrackerOptions>,
  ): Required<IDecentTrackerOptions> {
    if (_options.puck?.resistance !== undefined) {
      return _options;
    }
    const r =
      DecentProfileTracker.guideResistance(_profile, _options) ??
      DecentProfileTracker.dialledInResistance(_profile);
    return r === undefined
      ? _options
      : { ..._options, puck: { ...(_options.puck || {}), resistance: r } };
  }

  public get steps(): IDecentStep[] {
    return this.profile.steps || [];
  }

  public get machine(): IDecentMachineSettings {
    return this.model.machine;
  }

  /** A pressure sensor is (said to be) connected. */
  public get hasPressure(): boolean {
    return this.sensors.pressure;
  }

  /** Tell the tracker which sensors exist, before the first data arrives. */
  public setSensorAvailability(_sensors: {
    pressure?: boolean;
    flow?: boolean;
    weight?: boolean;
  }) {
    this.sensors.pressure = !!_sensors.pressure;
    this.sensors.flow = !!_sensors.flow;
    this.sensors.weight = !!_sensors.weight;
    this.predictionCache = undefined;
  }

  /** Fill volume measured this shot (pressure sensor), for the machine settings. */
  /** Seconds until that part of the fill is in (see DecentShotModel). */
  public fillEta(_fraction = 1): number {
    return this.model.fillEta(_fraction);
  }

  public getObservedFillVolume(): number | undefined {
    return this.model.observedFillVolume;
  }

  public isStarted(): boolean {
    return this.started;
  }

  public isFinished(): boolean {
    return this.finished;
  }

  public reset() {
    this.history = [];
    this.transitions = [];
    this.started = false;
    this.finished = false;
    this.finishReason = undefined;
    this.stepIndex = 0;
    this.stepStart = 0;
    this.lastT = 0;
    this.pressure = undefined;
    this.flow = undefined;
    this.weight = undefined;
    this.sampleT = {};
    this.stepStarts = [];
    this.stepEnds = [];
    this.stepEntryPressure = undefined;
    this.stepEntryFlow = undefined;
    this.model = this.newModel();
    this.predictionCache = undefined;
  }

  public start(_t = 0) {
    this.reset();
    this.started = true;
    this.lastT = _t;
    this.model.reset(_t);
    this.enterStep(0, _t);
    this.skipZeroLengthSteps(_t);
    this.recordHistory(_t, true);
  }

  /** Feed a new sample and advance the state machine. */
  public update(_t: number, _sample: IDecentSample = {}): IDecentTrackerState {
    if (!this.started) {
      this.start(_t);
    }
    if (_t < this.lastT) {
      _t = this.lastT;
    }
    // 1. let the model run up to now with the current step …
    const dt = _t - this.model.state.t;
    if (dt > 0) {
      this.model.advance(
        dt,
        this.finished ? undefined : this.steps[this.stepIndex],
        this.targetAt(_t),
      );
    }
    // 2. … then correct it with what the sensors say.
    this.ingest(_t, _sample);
    this.lastT = _t;

    if (!this.finished) {
      let guard = 0;
      while (!this.finished && guard < MAX_STEP_ADVANCES_PER_UPDATE) {
        guard++;
        const reason = this.checkStepEnd(_t);
        if (
          !reason ||
          (reason === 'time' &&
            DecentProfileTracker.holdsForWeight(this.profile, this.stepIndex))
        ) {
          break;
        }
        this.advance(_t, reason);
      }
      if (!this.finished) {
        const tw = this.checkTargetWeight(_t);
        if (tw) {
          this.finish(_t, tw);
        }
      }
    }
    this.recordHistory(_t, false);
    this.predictionCache = undefined;
    return this.getState(_t);
  }

  /** User tapped "next step" – mirrors tapping the DE1 group head button. */
  public skipStep(_t: number): IDecentTrackerState {
    if (!this.started) {
      this.start(_t);
    }
    if (!this.finished) {
      this.advance(Math.max(_t, this.lastT), 'manual');
      this.recordHistory(Math.max(_t, this.lastT), true);
    }
    this.predictionCache = undefined;
    return this.getState(_t);
  }

  public getState(_t: number = this.lastT): IDecentTrackerState {
    const step = this.finished ? undefined : this.steps[this.stepIndex];
    const elapsed = this.started ? Math.max(0, _t - this.stepStart) : 0;
    const target = this.targetAt(_t);
    const values = this.currentValues();
    const waiting = this.inActuationGrace(_t);
    const conditions: IDecentConditionState[] = [];
    if (step) {
      conditions.push({
        kind: 'time',
        value: step.seconds,
        current: elapsed,
        tracked: true,
      });
      if (step.exit) {
        const v = values[step.exit.type];
        conditions.push({
          kind: 'exit',
          type: step.exit.type,
          condition: step.exit.condition,
          value: step.exit.value,
          current: v.value,
          estimated: v.estimated,
          tracked: this.sensorFor(step.exit.type),
          waiting: waiting && !v.estimated,
        });
      }
      if (step.weight > 0) {
        conditions.push({
          kind: 'weight',
          value: step.weight,
          current: values.weight.value,
          estimated: values.weight.estimated,
          tracked: this.sensorFor('weight'),
        });
      }
      if (step.volume > 0) {
        conditions.push({
          kind: 'volume',
          value: step.volume,
          current: round1(this.model.state.stepPumped),
          estimated: true,
          tracked: false,
        });
      }
    }
    if (this.profile.target_weight > 0) {
      conditions.push({
        kind: 'target_weight',
        value: this.profile.target_weight,
        current: values.weight.value,
        estimated: values.weight.estimated,
        tracked: this.sensorFor('weight'),
      });
    }

    let nextStepEta: number;
    let finishEta: number;
    let finishByWeight: boolean;
    const plan: { step: number; startsAt: number }[] = [];
    if (!this.finished) {
      const prediction = this.getPrediction(_t);
      const now = this.started ? _t : 0;
      const firstStep = this.started
        ? this.stepIndex
        : DecentProfileTracker.firstRunnable(this.steps, 0);
      if (firstStep >= 0) {
        plan.push({
          step: firstStep,
          startsAt: this.started ? this.stepStart : 0,
        });
      }
      for (const e of prediction.events) {
        if (e.toStep >= 0 && this.steps[e.toStep]?.seconds > 0) {
          plan.push({ step: e.toStep, startsAt: round1(e.t) });
        }
      }
      const firstEvent = prediction.events[0];
      if (firstEvent && firstEvent.toStep !== -1) {
        const next = prediction.events.find(
          (e) => e.toStep !== -1 && this.steps[e.toStep]?.seconds > 0,
        );
        if (next) {
          nextStepEta = round1(Math.max(0, next.t - now));
        }
      }
      if (prediction.finishAt !== undefined) {
        finishEta = round1(Math.max(0, prediction.finishAt - now));
        const last = prediction.events[prediction.events.length - 1];
        finishByWeight = last?.reason === 'target_weight';
      }
    }

    return {
      started: this.started,
      finished: this.finished,
      finishReason: this.finishReason,
      stepIndex: this.stepIndex,
      stepCount: this.steps.length,
      step: step,
      nextStep: step ? this.nextRunnableStep(this.stepIndex) : undefined,
      stepElapsed: elapsed,
      stepRemaining: step ? Math.max(0, step.seconds - elapsed) : 0,
      nextStepEta: nextStepEta,
      finishEta: finishEta,
      finishByWeight: finishByWeight,
      plan: plan,
      target: target,
      conditions: conditions,
      measured: {
        pressure: this.pressure,
        flow: this.flow,
        weight: this.weight,
      },
      puckResistance: this.started ? this.model.liveResistance() : undefined,
    };
  }

  /** Actual duration per step of the current/last shot (null = not reached). */
  public getStepDurations(_completedOnly = false): (number | null)[] {
    return this.steps.map((_s, i) => {
      const start = this.stepStarts[i];
      if (start === undefined) {
        return null;
      }
      const end =
        this.stepEnds[i] ??
        (this.finished || _completedOnly ? undefined : this.lastT);
      if (end === undefined) {
        return null;
      }
      return Math.round((end - start) * 100) / 100;
    });
  }

  /** The predicted remaining target curve from `_t` onwards. */
  public getProjection(_t: number = this.lastT): IDecentTargetPoint[] {
    if (this.finished) {
      return [];
    }
    return this.getPrediction(_t).points;
  }

  public getPrediction(_t: number = this.lastT): IDecentPrediction {
    if (this.finished) {
      return { points: [], events: [] };
    }
    if (this.predictionCache?.t === _t) {
      return this.predictionCache.prediction;
    }
    let prediction: IDecentPrediction;
    if (!this.started) {
      prediction = DecentProfileTracker.buildPrediction(
        this.profile,
        this.options,
      );
    } else {
      prediction = DecentProfileTracker.simulate(
        this.profile,
        this.options,
        this.model.forPrediction(),
        this.stepIndex,
        this.stepStart,
        { pressure: this.stepEntryPressure, flow: this.stepEntryFlow },
      );
    }
    this.predictionCache = { t: _t, prediction: prediction };
    return prediction;
  }

  /** Nominal curve of the whole profile before the shot starts. */
  public static buildPreview(
    _profile: IDecentProfile,
    _options?: IDecentTrackerOptions,
  ): IDecentTargetPoint[] {
    return DecentProfileTracker.buildPrediction(_profile, _options).points;
  }

  public static buildPrediction(
    _profile: IDecentProfile,
    _options?: IDecentTrackerOptions,
  ): IDecentPrediction {
    _profile = decentWithoutUnreachableExits(_profile);
    const options = DecentProfileTracker.withDialledInPuck(_profile, {
      ...DEFAULT_OPTIONS,
      ...(_options || {}),
    });
    const model = new DecentShotModel(options.machine, options.puck);
    model.reset(0);
    model.onStepChange(0, _profile.steps?.[0]?.pump);
    return DecentProfileTracker.simulate(_profile, options, model, 0, 0, {
      pressure: 0,
      flow: 0,
    });
  }

  // ---------------------------------------------------------------------------
  // internals
  // ---------------------------------------------------------------------------

  private newModel(): DecentShotModel {
    return new DecentShotModel(this.options.machine, this.options.puck);
  }

  private ingest(_t: number, _sample: IDecentSample) {
    const observed: IDecentSample = {};
    if (isNum(_sample.pressure)) {
      this.sensors.pressure = true;
      this.pressure = this.ema(
        this.pressure,
        _sample.pressure,
        _t - (this.sampleT.pressure ?? _t),
        this.options.pressureSmoothingSeconds,
      );
      this.sampleT.pressure = _t;
      observed.pressure = this.pressure;
    }
    if (isNum(_sample.flow)) {
      this.sensors.flow = true;
      this.flow = this.ema(
        this.flow,
        Math.max(0, _sample.flow),
        _t - (this.sampleT.flow ?? _t),
        this.options.flowSmoothingSeconds,
      );
      this.sampleT.flow = _t;
      observed.flow = this.flow;
    }
    if (isNum(_sample.weight)) {
      this.sensors.weight = true;
      this.weight = _sample.weight;
      observed.weight = this.weight;
    }
    this.model.observe(observed);
  }

  private ema(
    _prev: number,
    _value: number,
    _dt: number,
    _tau: number,
  ): number {
    if (!isNum(_prev) || _tau <= 0) {
      return _value;
    }
    const dt = Math.max(0, _dt);
    if (dt === 0) {
      return _prev + (_value - _prev) * 0.5;
    }
    const alpha = 1 - Math.exp(-dt / _tau);
    return _prev + (_value - _prev) * alpha;
  }

  private sensorFor(_type: 'pressure' | 'flow' | 'weight'): boolean {
    if (_type === 'pressure') {
      return this.sensors.pressure || isNum(this.pressure);
    }
    if (_type === 'flow') {
      return this.sensors.flow || isNum(this.flow);
    }
    return this.sensors.weight || isNum(this.weight);
  }

  /**
   * Values the step rules compare against: measured when a sensor reports
   * it, otherwise the shot model's estimate. Flow is the flow a DE1 would
   * measure (into the group): the scale's cup flow once the puck drips,
   * the model's pump flow before that.
   */
  /** Flow into the puck now: from the scale, else the model's estimate. */
  public flowNow(): number {
    return this.currentValues().flow.value;
  }

  private currentValues(): Record<
    'pressure' | 'flow' | 'weight',
    { value: number; estimated: boolean }
  > {
    const m = this.model.state;
    const pick = (measured: number, modelled: number) =>
      isNum(measured)
        ? { value: measured, estimated: false }
        : { value: round2(modelled), estimated: true };
    return {
      pressure: pick(this.pressure, m.pressure),
      flow: this.model.machineFlow(this.flow),
      weight: pick(this.weight, m.weight),
    };
  }

  /** Manual machines: the person needs a moment to react to a new step. */
  private inActuationGrace(_t: number): boolean {
    const m = this.model.machine;
    return (
      m.control === 'manual' &&
      m.actuationDelay > 0 &&
      this.started &&
      _t - this.stepStart < m.actuationDelay &&
      DecentProfileTracker.asksNewAction(this.steps, this.stepIndex)
    );
  }

  /**
   * The step asks the person for something else than the step before it –
   * only then do its measured exits wait while they react. A step doing the
   * same (Adaptive's Prefill → Fill, both 8 ml/s) needs no reaction.
   */
  private static asksNewAction(_steps: IDecentStep[], _index: number) {
    const step = _steps[_index];
    let k = _index - 1;
    while (k >= 0 && !(_steps[k].seconds > 0)) {
      k--;
    }
    const prev = k >= 0 ? _steps[k] : undefined;
    if (!prev || !step || prev.pump !== step.pump) {
      return true;
    }
    const target = (st: IDecentStep) =>
      st.pump === 'pressure' ? st.pressure : st.flow;
    return Math.abs(target(prev) - target(step)) > 0.3;
  }

  private checkStepEnd(_t: number): DecentStepEndReason | undefined {
    const step = this.steps[this.stepIndex];
    if (!step) {
      return 'time';
    }
    const values = this.currentValues();
    const exitValue = step.exit ? values[step.exit.type] : undefined;
    // No pressure/flow exit before any time has passed in the step (neither
    // the model nor a real machine has moved yet), and on manual machines
    // measured exits wait while the person reacts to the step change.
    const holdExit =
      !!step.exit &&
      (_t - this.stepStart <= 0 ||
        (this.inActuationGrace(_t) && !exitValue.estimated) ||
        DecentProfileTracker.spinningUpUnder(step, this.model, exitValue));
    const reason = DecentProfileTracker.evaluateStepEnd(
      step,
      _t - this.stepStart,
      {
        pressure:
          holdExit && step.exit.type === 'pressure'
            ? undefined
            : values.pressure.value,
        flow:
          holdExit && step.exit.type === 'flow' ? undefined : values.flow.value,
        weight: values.weight.value,
        stepVolume: this.model.state.stepPumped,
      },
    );
    if (reason === 'exit' && exitValue?.estimated) {
      return 'estimated';
    }
    if (reason === 'weight' && values.weight.estimated) {
      return 'estimated';
    }
    if (reason === 'volume') {
      return 'estimated';
    }
    if (reason) {
      return reason;
    }
    // Our exit is only estimated (sensor missing) but the cup already
    // reached the weight at which a following step moves on: that step must
    // have started by now – e.g. D-Flow without a pressure sensor:
    // "fill until 1.5 bar" is unknown, "pour at 4 g" is not.
    if (
      step.exit &&
      exitValue.estimated &&
      !values.weight.estimated &&
      step.exit.type === 'pressure'
    ) {
      const next = DecentProfileTracker.firstRunnable(
        this.steps,
        this.stepIndex + 1,
      );
      const nextStep = next >= 0 ? this.steps[next] : undefined;
      if (nextStep?.weight > 0 && values.weight.value >= nextStep.weight) {
        return 'estimated';
      }
    }
    return undefined;
  }

  private static evaluateStepEnd(
    _step: IDecentStep,
    _elapsed: number,
    _values: IEndCheckValues,
  ): DecentStepEndReason | undefined {
    if (_step.seconds <= 0) {
      return 'skipped';
    }
    if (_step.exit) {
      const v = _values[_step.exit.type];
      if (isNum(v)) {
        if (_step.exit.condition === 'over' && v > _step.exit.value) {
          return 'exit';
        }
        if (_step.exit.condition === 'under' && v < _step.exit.value) {
          return 'exit';
        }
      }
    }
    if (
      _step.weight > 0 &&
      isNum(_values.weight) &&
      _values.weight >= _step.weight
    ) {
      return 'weight';
    }
    if (
      _step.volume > 0 &&
      isNum(_values.stepVolume) &&
      _values.stepVolume >= _step.volume
    ) {
      return 'volume';
    }
    if (_elapsed >= _step.seconds - 1e-9) {
      return 'time';
    }
    return undefined;
  }

  private checkTargetWeight(_t: number): DecentStepEndReason | undefined {
    const target = this.profile.target_weight;
    const w = this.currentValues().weight;
    // ding early enough that the cup ends on the stop weight: what still
    // comes while the person reacts and once the water is shut
    const cupFlow = isNum(this.flow) ? this.flow : this.model.state.cupFlow;
    const coming =
      Math.max(0, cupFlow ?? 0) * DecentShotModel.stopLead(this.model.machine);
    if (
      target > 0 &&
      _t >= this.options.ignoreTargetWeightFirstSeconds &&
      this.stepIndex >= (this.profile.target_volume_count_start || 0) &&
      w.value + coming >= target
    ) {
      return w.estimated ? 'estimated' : 'target_weight';
    }
    return undefined;
  }

  private advance(_t: number, _reason: DecentStepEndReason) {
    const from = this.stepIndex;
    if (this.steps[from]?.seconds > 0) {
      this.recordHistory(_t, true);
    }
    this.stepEnds[from] = _t;
    const next = from + 1;
    if (next >= this.steps.length) {
      this.transitions.push({
        t: _t,
        fromStep: from,
        toStep: -1,
        reason: _reason,
      });
      this.finished = true;
      this.finishReason = 'steps';
      this.pushGap(_t);
      return;
    }
    this.transitions.push({
      t: _t,
      fromStep: from,
      toStep: next,
      reason: _reason,
    });
    this.enterStep(next, _t);
  }

  private finish(_t: number, _reason: DecentStepEndReason) {
    this.recordHistory(_t, true);
    this.stepEnds[this.stepIndex] = _t;
    this.transitions.push({
      t: _t,
      fromStep: this.stepIndex,
      toStep: -1,
      reason: _reason,
    });
    this.finished = true;
    this.finishReason = _reason;
    this.pushGap(_t);
  }

  private enterStep(_index: number, _t: number) {
    const prevTarget =
      this.history.length > 0
        ? this.history[this.history.length - 1]
        : undefined;
    const prevStep = _index > 0 ? this.steps[_index - 1] : undefined;
    const step = this.steps[_index];
    this.stepIndex = _index;
    this.stepStart = _t;
    this.stepStarts[_index] = _t;
    const values = this.currentValues();
    // Smooth transitions start from where the previous step's setpoint was
    // when it controlled the same quantity, otherwise from the current value.
    this.stepEntryPressure =
      prevStep?.pump === 'pressure' && isNum(prevTarget?.pressure)
        ? prevTarget.pressure
        : values.pressure.value;
    this.stepEntryFlow =
      prevStep?.pump === 'flow' && isNum(prevTarget?.flow)
        ? prevTarget.flow
        : values.flow.value;
    if (step?.seconds > 0) {
      this.model.onStepChange(_t, step.pump);
    }
  }

  private skipZeroLengthSteps(_t: number) {
    let guard = 0;
    while (
      !this.finished &&
      this.steps[this.stepIndex] &&
      this.steps[this.stepIndex].seconds <= 0 &&
      guard < MAX_STEP_ADVANCES_PER_UPDATE
    ) {
      guard++;
      this.advance(_t, 'skipped');
    }
    if (this.steps.length === 0) {
      this.finished = true;
      this.finishReason = 'steps';
    }
  }

  private targetAt(_t: number): IDecentTargetPoint {
    const step = this.finished ? undefined : this.steps[this.stepIndex];
    if (!step || !this.started) {
      return emptyPoint(_t);
    }
    const p = DecentProfileTracker.targetForStep(
      step,
      _t,
      this.stepStart,
      this.stepEntryPressure,
      this.stepEntryFlow,
    );
    p.step = this.stepIndex;
    return p;
  }

  public static targetForStep(
    _step: IDecentStep,
    _t: number,
    _stepStart: number,
    _entryPressure: number,
    _entryFlow: number,
  ): IDecentTargetPoint {
    const elapsed = Math.max(0, _t - _stepStart);
    const frac =
      _step.transition === 'smooth' && _step.seconds > 0
        ? Math.min(1, elapsed / _step.seconds)
        : 1;
    const point = emptyPoint(_t);
    if (_step.pump === 'pressure') {
      const from = isNum(_entryPressure) ? _entryPressure : _step.pressure;
      point.pressure = round2(from + (_step.pressure - from) * frac);
      if (_step.limiter?.value > 0) {
        point.flowLimit = _step.limiter.value;
        const soft = decentSoftFlowLimit(_step);
        if (soft) {
          point.flowLimitRange = soft.range;
        }
        point.flowLimitDrawn = soft ? null : _step.limiter.value;
      }
    } else {
      const from = isNum(_entryFlow) ? _entryFlow : _step.flow;
      point.flow = round2(from + (_step.flow - from) * frac);
      if (_step.limiter?.value > 0) {
        point.pressureLimit = _step.limiter.value;
      }
    }
    return point;
  }

  private recordHistory(_t: number, _force: boolean) {
    if (!this.started || this.finished) {
      return;
    }
    const last = this.history[this.history.length - 1];
    if (!_force && last && _t - last.t < this.options.historyResolution) {
      return;
    }
    this.history.push(this.targetAt(_t));
  }

  private pushGap(_t: number) {
    this.history.push(emptyPoint(_t));
  }

  private nextRunnableStep(_index: number): IDecentStep | undefined {
    const next = DecentProfileTracker.firstRunnable(this.steps, _index + 1);
    return next >= 0 ? this.steps[next] : undefined;
  }

  /**
   * A shot with a stop weight ends at that weight, not when the time of its
   * last step runs out: that step carries on (at its final target) until
   * the cup reaches the stop weight – measured, or estimated without a
   * scale. On a DE1 with a scale that is how these shots end in practice:
   * "Flow profile for milky drinks" holds 1.2 ml/s for 30 s, and shots
   * shared on visualizer.coffee reach its 36 g in 21–31 s, well before the
   * hold runs out. Only the time gives way: the step's exits still end the
   * shot, a last step that pours nothing (Blooming's 1 s "reset
   * temperature" at 0 ml/s) ends it as on the machine, and tapping "Next"
   * ends it too.
   */
  private static holdsForWeight(
    _profile: IDecentProfile,
    _index: number,
  ): boolean {
    const steps = _profile.steps || [];
    const step = steps[_index];
    const pours =
      step?.pump === 'pressure' ? step.pressure > 0 : step?.flow > 0;
    return (
      _profile.target_weight > 0 &&
      step?.seconds > 0 &&
      pours &&
      DecentProfileTracker.firstRunnable(steps, _index + 1) < 0
    );
  }

  /**
   * An estimated "flow under" exit while the pump is still speeding up: the
   * flow is rising, not falling below the value – it can't fire yet.
   */
  private static spinningUpUnder(
    _step: IDecentStep,
    _model: DecentShotModel,
    _flow: { estimated: boolean } | undefined,
  ): boolean {
    return (
      _step.exit?.type === 'flow' &&
      _step.exit.condition === 'under' &&
      !!_flow?.estimated &&
      _model.isSpinningUp()
    );
  }

  private static firstRunnable(_steps: IDecentStep[], _from: number): number {
    for (let i = _from; i < (_steps?.length || 0); i++) {
      if (_steps[i].seconds > 0) {
        return i;
      }
    }
    return -1;
  }

  /**
   * Run the shot model through the remaining steps with exactly the same
   * step rules as the live tracker. Produces the projected target curve and
   * the predicted step transitions.
   */
  private static simulate(
    _profile: IDecentProfile,
    _options: Required<IDecentTrackerOptions>,
    _model: DecentShotModel,
    _stepIndex: number,
    _stepStart: number,
    _entry: { pressure?: number; flow?: number },
  ): IDecentPrediction {
    const steps = _profile.steps || [];
    const countStart = _profile.target_volume_count_start || 0;
    const targetWeight = _profile.target_weight || 0;
    const points: IDecentTargetPoint[] = [];
    const events: IDecentTransition[] = [];
    const m = _model;
    const now = m.state.t;
    const end = now + _options.maxPredictionSeconds;
    const manual =
      m.machine.control === 'manual' && m.machine.actuationDelay > 0;
    let i = _stepIndex;
    let start = _stepStart;
    let entryP = _entry.pressure;
    let entryF = _entry.flow;
    let finishAt: number;
    // the step and target running at the double ding
    let finishStep: IDecentStep;
    let finishTarget: IDecentTargetPoint;
    let lastTarget: IDecentTargetPoint;
    let guard = 0;

    const curve: IDecentCurvePoint[] = [];
    let nextCurveT = now;
    const sampleCurve = () => {
      if (m.state.t + 1e-9 >= nextCurveT) {
        curve.push({
          t: round2(m.state.t),
          pressure: round2(m.state.pressure),
          flow: round2(m.state.cupFlow),
          weight: round2(m.state.weight),
        });
        nextCurveT = m.state.t + CURVE_DT;
      }
    };
    const push = (p: IDecentTargetPoint, stepIndex: number) => {
      p.estWeight = round2(m.state.weight);
      p.t = round2(p.t);
      p.step = stepIndex;
      points.push(p);
    };

    while (m.state.t <= end && guard < 100000) {
      guard++;
      sampleCurve();
      const t = m.state.t;
      const step = steps[i];
      if (!step) {
        finishAt = t;
        break;
      }
      const target =
        step.seconds > 0
          ? DecentProfileTracker.targetForStep(step, t, start, entryP, entryF)
          : undefined;
      if (target && points.length === 0) {
        push({ ...target }, i);
      }
      const grace =
        t - start <= 0 ||
        (manual &&
          t - start < m.machine.actuationDelay &&
          DecentProfileTracker.asksNewAction(steps, i));
      const machineFlow = m.machineFlow();
      const flow = DecentProfileTracker.spinningUpUnder(step, m, machineFlow)
        ? undefined
        : machineFlow.value;
      let reason = DecentProfileTracker.evaluateStepEnd(step, t - start, {
        pressure: grace ? undefined : m.state.pressure,
        flow: grace ? undefined : flow,
        weight: m.state.weight,
        stepVolume: m.state.stepPumped,
      });
      if (
        reason === 'time' &&
        DecentProfileTracker.holdsForWeight(_profile, i)
      ) {
        reason = undefined;
      }
      if (reason) {
        if (target) {
          push({ ...target }, i);
          lastTarget = target;
        }
        const next = i + 1 < steps.length ? i + 1 : -1;
        events.push({ t: round2(t), fromStep: i, toStep: next, reason });
        if (next === -1) {
          finishAt = t;
          break;
        }
        const nextStep = steps[next];
        if (step.seconds > 0) {
          entryP =
            step.pump === 'pressure' && lastTarget
              ? lastTarget.pressure
              : m.state.pressure;
          entryF =
            step.pump === 'flow' && lastTarget
              ? lastTarget.flow
              : m.machineFlow().value;
        }
        i = next;
        start = t;
        if (nextStep.seconds > 0) {
          m.onStepChange(t, nextStep.pump);
          push(
            DecentProfileTracker.targetForStep(
              nextStep,
              t,
              start,
              entryP,
              entryF,
            ),
            i,
          );
        }
        continue;
      }
      if (
        targetWeight > 0 &&
        t >= _options.ignoreTargetWeightFirstSeconds &&
        i >= countStart &&
        m.state.weight +
          m.state.cupFlow * DecentShotModel.stopLead(m.machine) >=
          targetWeight
      ) {
        if (target) {
          push({ ...target }, i);
        }
        finishStep = step;
        finishTarget = target;
        events.push({
          t: round2(t),
          fromStep: i,
          toStep: -1,
          reason: 'target_weight',
        });
        finishAt = t;
        break;
      }
      m.advance(SIMULATION_DT, step, target ?? emptyPoint(t));
      lastTarget = target;
    }
    if (finishAt === undefined && lastTarget) {
      push({ ...lastTarget, t: m.state.t }, i);
    }
    if (finishAt !== undefined) {
      // the double ding: on a machine followed by hand the water runs on for
      // the person's reaction time, then the machine stops – pressure bleeds
      // off, the last drops fall
      const dingAt = m.state.t;
      const shutAt = dingAt + (manual ? m.machine.actuationDelay : 0);
      nextCurveT = Math.min(nextCurveT, dingAt);
      while (m.state.t < shutAt + CURVE_TAIL_SECONDS) {
        sampleCurve();
        const open = m.state.t < shutAt && finishStep;
        m.advance(
          SIMULATION_DT,
          open ? finishStep : undefined,
          open
            ? (finishTarget ?? emptyPoint(m.state.t))
            : emptyPoint(m.state.t),
        );
      }
      sampleCurve();
    }
    return {
      points: points,
      curve: curve,
      events: events,
      finishAt: finishAt !== undefined ? round2(finishAt) : undefined,
    };
  }
}

const CURVE_DT = 0.2;
const CURVE_TAIL_SECONDS = 3;

function emptyPoint(_t: number): IDecentTargetPoint {
  return {
    t: _t,
    pressure: null,
    flow: null,
    pressureLimit: null,
    flowLimit: null,
  };
}

function isNum(_v: unknown): _v is number {
  return typeof _v === 'number' && Number.isFinite(_v);
}

function round1(_n: number): number {
  return Math.round(_n * 10) / 10;
}

function round2(_n: number): number {
  return Math.round(_n * 100) / 100;
}

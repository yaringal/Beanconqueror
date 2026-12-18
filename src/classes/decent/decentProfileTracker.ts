import { IDecentProfile, IDecentStep } from './decentProfile';
import {
  DecentShotModel,
  IDecentLearnedModel,
  IDecentShotModelParams,
} from './decentShotModel';

/** One live measurement. Leave a value undefined when the sensor has no new data. */
export interface IDecentSample {
  /** bar – e.g. from a Bluetooth pressure monitor */
  pressure?: number;
  /** g/s (≈ ml/s) – from the smart scale. NB: this is *cup* flow, not pump flow. */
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
  /** predicted cup weight (g) – only set on projected points */
  estWeight?: number;
}

export type DecentStepEndReason =
  | 'time'
  | 'exit'
  | 'weight'
  | 'skipped'
  | 'manual'
  | 'target_weight'
  /** ended on a condition whose sensor is missing – value came from the shot model */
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
  /** true when `current` is a model estimate because no sensor reports it */
  estimated?: boolean;
  /** false when no sensor delivers the measurement (the shot model stands in) */
  tracked: boolean;
  /** for under-exits on flow: true once the condition is armed */
  armed?: boolean;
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
  target: IDecentTargetPoint;
  conditions: IDecentConditionState[];
  measured: { pressure?: number; flow?: number; weight?: number };
}

export interface IDecentPrediction {
  points: IDecentTargetPoint[];
  events: IDecentTransition[];
  /** absolute time the profile is predicted to end */
  finishAt?: number;
}

export interface IDecentTrackerOptions {
  /** EMA time constant for the flow signal (s). Scale flow is noisy. */
  flowSmoothingSeconds?: number;
  /** EMA time constant for the pressure signal (s). */
  pressureSmoothingSeconds?: number;
  /**
   * Cup flow from a scale lags far behind pump flow (it is 0 until the first
   * drops). A flow_under exit would therefore fire instantly. When enabled,
   * a flow_under exit only arms once flow was at/above the threshold during
   * the step.
   */
  armFlowUnderExits?: boolean;
  /** de1app ignores stop-at-weight in the first seconds of the shot. */
  ignoreTargetWeightFirstSeconds?: number;
  /** Setup specific values learned from earlier shots with this profile. */
  learnedModel?: IDecentLearnedModel;
  /** Override the shot model defaults. */
  modelParams?: Partial<IDecentShotModelParams>;
  /** How far ahead the prediction simulates (s). */
  maxPredictionSeconds?: number;
  /** Minimum time between two recorded history points (s). */
  historyResolution?: number;
}

const DEFAULT_OPTIONS: Required<IDecentTrackerOptions> = {
  flowSmoothingSeconds: 0.8,
  pressureSmoothingSeconds: 0.3,
  armFlowUnderExits: true,
  ignoreTargetWeightFirstSeconds: 5,
  learnedModel: {},
  modelParams: {},
  maxPredictionSeconds: 240,
  historyResolution: 0.1,
};

const MAX_STEP_ADVANCES_PER_UPDATE = 64;
const SIMULATION_DT = 0.1;

interface IEndCheckValues {
  pressure?: number;
  flow?: number;
  weight?: number;
}

/**
 * Live state machine that follows a Decent profile from external sensor data
 * (smart scale + pressure monitor) the way a DE1 follows it from its
 * internal sensors:
 *
 *  - a step ends when its time limit is reached, when its exit condition is
 *    met (pressure/flow over/under), or when the cup weight passes the step's
 *    "move on at weight" value (de1app semantics: cumulative scale weight)
 *  - steps with 0 seconds are skipped (A-Flow uses this to toggle stages)
 *  - smooth transitions ramp linearly over the step's full time limit
 *  - the shot finishes at the profile's stop-at-weight (not during
 *    preinfusion steps, not in the first seconds) or after the last step
 *
 * A {@link DecentShotModel} runs alongside. It stands in for sensors that are
 * not connected (so e.g. "fill until 1.5 bar" ends at the predicted fill time
 * instead of the 25 s time limit) and it predicts when every upcoming step
 * will start, so the projected curve does not jump when an exit fires.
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
  private flowUnderArmed = false;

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
    this.profile = _profile;
    this.options = { ...DEFAULT_OPTIONS, ...(_options || {}) };
    this.model = this.newModel();
  }

  public get steps(): IDecentStep[] {
    return this.profile.steps || [];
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

  public setLearnedModel(_learned: IDecentLearnedModel) {
    this.options.learnedModel = { ...(_learned || {}) };
    this.model.learned = { ...this.options.learnedModel };
    this.predictionCache = undefined;
  }

  /** What this shot taught us about the user's setup (observed values only). */
  public getLearnedModel(): IDecentLearnedModel {
    return this.model.learnedFromShot();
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
    this.flowUnderArmed = false;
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
      // Time went backwards (timer reset without tracker reset) – ignore.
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
        if (!reason) {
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
          armed:
            step.exit.type === 'flow' && step.exit.condition === 'under'
              ? this.flowUnderArmed || !this.options.armFlowUnderExits
              : true,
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
    if (!this.finished) {
      const prediction = this.getPrediction(_t);
      const now = this.started ? _t : 0;
      const next = prediction.events.find((e) => e.toStep !== -1);
      const firstEvent = prediction.events[0];
      if (firstEvent && firstEvent.toStep !== -1 && next) {
        nextStepEta = round1(Math.max(0, next.t - now));
      }
      if (prediction.finishAt !== undefined) {
        finishEta = round1(Math.max(0, prediction.finishAt - now));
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
      target: target,
      conditions: conditions,
      measured: {
        pressure: this.pressure,
        flow: this.flow,
        weight: this.weight,
      },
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

  /**
   * The remaining target curve from `_t` onwards, predicted by simulating
   * the shot model through the remaining steps (live state as starting
   * point). Before the shot this is the full preview.
   */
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
    if (this.predictionCache && this.predictionCache.t === _t) {
      return this.predictionCache.prediction;
    }
    let prediction: IDecentPrediction;
    if (!this.started) {
      prediction = DecentProfileTracker.buildPrediction(
        this.profile,
        this.options,
      );
    } else {
      const model = this.model.forPrediction();
      prediction = DecentProfileTracker.simulate(
        this.profile,
        this.options,
        model,
        this.stepIndex,
        this.stepStart,
        { pressure: this.stepEntryPressure, flow: this.stepEntryFlow },
        this.flowUnderArmed,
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
    const options = { ...DEFAULT_OPTIONS, ...(_options || {}) };
    const model = new DecentShotModel(
      options.modelParams,
      options.learnedModel,
    );
    model.reset(0);
    return DecentProfileTracker.simulate(
      _profile,
      options,
      model,
      0,
      0,
      { pressure: 0, flow: 0 },
      false,
    );
  }

  // ---------------------------------------------------------------------------
  // internals
  // ---------------------------------------------------------------------------

  private newModel(): DecentShotModel {
    return new DecentShotModel(
      this.options.modelParams,
      this.options.learnedModel,
    );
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
    const step = this.steps[this.stepIndex];
    const flowValue = this.currentValues().flow.value;
    if (
      step?.exit?.type === 'flow' &&
      step.exit.condition === 'under' &&
      isNum(flowValue) &&
      flowValue >= step.exit.value
    ) {
      this.flowUnderArmed = true;
    }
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
      // multiple samples at the same timestamp – average lightly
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

  /** Measured value when available, otherwise the shot model's estimate. */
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
      flow: pick(this.flow, m.cupFlow),
      weight: pick(this.weight, m.weight),
    };
  }

  private checkStepEnd(_t: number): DecentStepEndReason | undefined {
    const step = this.steps[this.stepIndex];
    if (!step) {
      return 'time';
    }
    const values = this.currentValues();
    const reason = DecentProfileTracker.evaluateStepEnd(
      step,
      _t - this.stepStart,
      {
        pressure: values.pressure.value,
        flow: values.flow.value,
        weight: values.weight.value,
      },
      this.flowUnderArmed,
      this.options.armFlowUnderExits,
    );
    if (reason === 'exit' && step.exit && values[step.exit.type].estimated) {
      return 'estimated';
    }
    if (reason === 'weight' && values.weight.estimated) {
      return 'estimated';
    }
    if (reason) {
      return reason;
    }
    // Our exit is only estimated (sensor missing) but the cup already
    // reached the weight at which a following step moves on: that following
    // step must have started by now – e.g. D-Flow without a pressure
    // sensor: "fill until 1.5 bar" is unknown, "pour at 4 g" is not.
    if (
      step.exit &&
      values[step.exit.type].estimated &&
      !values.weight.estimated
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
    _flowUnderArmed: boolean,
    _armFlowUnderExits: boolean,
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
          const needsArming = _step.exit.type === 'flow' && _armFlowUnderExits;
          if (!needsArming || _flowUnderArmed) {
            return 'exit';
          }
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
    if (_elapsed >= _step.seconds - 1e-9) {
      return 'time';
    }
    return undefined;
  }

  private checkTargetWeight(_t: number): DecentStepEndReason | undefined {
    const target = this.profile.target_weight;
    const w = this.currentValues().weight;
    if (
      target > 0 &&
      _t >= this.options.ignoreTargetWeightFirstSeconds &&
      this.stepIndex >= (this.profile.target_volume_count_start || 0) &&
      w.value >= target
    ) {
      return w.estimated ? 'estimated' : 'target_weight';
    }
    return undefined;
  }

  private advance(_t: number, _reason: DecentStepEndReason) {
    const from = this.stepIndex;
    // Close the old step in the history with its final target value
    // (0 second steps never ran, so they must not leave a point behind).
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
    this.flowUnderArmed = false;
    const values = this.currentValues();
    // Smooth transitions start from where the previous step's setpoint was
    // when it controlled the same quantity, otherwise from the measurement.
    this.stepEntryPressure =
      prevStep?.pump === 'pressure' && isNum(prevTarget?.pressure)
        ? prevTarget.pressure
        : values.pressure.value;
    this.stepEntryFlow =
      prevStep?.pump === 'flow' && isNum(prevTarget?.flow)
        ? prevTarget.flow
        : values.flow.value;
    if (
      step?.exit?.type === 'flow' &&
      step.exit.condition === 'under' &&
      values.flow.value >= step.exit.value
    ) {
      this.flowUnderArmed = true;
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
    return DecentProfileTracker.targetForStep(
      step,
      _t,
      this.stepStart,
      this.stepEntryPressure,
      this.stepEntryFlow,
    );
  }

  private static targetForStep(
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
    _flowUnderArmed: boolean,
  ): IDecentPrediction {
    const steps = _profile.steps || [];
    const countStart = _profile.target_volume_count_start || 0;
    const targetWeight = _profile.target_weight || 0;
    const points: IDecentTargetPoint[] = [];
    const events: IDecentTransition[] = [];
    const m = _model;
    const now = m.state.t;
    const end = now + _options.maxPredictionSeconds;
    let i = _stepIndex;
    let start = _stepStart;
    let entryP = _entry.pressure;
    let entryF = _entry.flow;
    let armed = _flowUnderArmed;
    let finishAt: number;
    let lastTarget: IDecentTargetPoint;
    let guard = 0;

    const push = (p: IDecentTargetPoint) => {
      p.estWeight = round2(m.state.weight);
      p.t = round2(p.t);
      points.push(p);
    };

    while (m.state.t <= end && guard < 100000) {
      guard++;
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
        push({ ...target });
      }
      if (
        step.exit?.type === 'flow' &&
        step.exit.condition === 'under' &&
        m.state.cupFlow >= step.exit.value
      ) {
        armed = true;
      }
      const reason = DecentProfileTracker.evaluateStepEnd(
        step,
        t - start,
        {
          pressure: m.state.pressure,
          flow: m.state.cupFlow,
          weight: m.state.weight,
        },
        armed,
        _options.armFlowUnderExits,
      );
      if (reason) {
        if (target) {
          push({ ...target });
          lastTarget = target;
        }
        const next = i + 1 < steps.length ? i + 1 : -1;
        events.push({ t: round2(t), fromStep: i, toStep: next, reason });
        if (next === -1) {
          finishAt = t;
          break;
        }
        // entry values for smooth transitions – same rule as live
        const nextStep = steps[next];
        if (step.seconds > 0) {
          entryP =
            step.pump === 'pressure' && lastTarget
              ? lastTarget.pressure
              : m.state.pressure;
          entryF =
            step.pump === 'flow' && lastTarget
              ? lastTarget.flow
              : m.state.cupFlow;
        }
        i = next;
        start = t;
        armed =
          nextStep.exit?.type === 'flow' &&
          nextStep.exit.condition === 'under' &&
          m.state.cupFlow >= nextStep.exit.value;
        if (nextStep.seconds > 0) {
          push(
            DecentProfileTracker.targetForStep(
              nextStep,
              t,
              start,
              entryP,
              entryF,
            ),
          );
        }
        continue;
      }
      if (
        targetWeight > 0 &&
        t >= _options.ignoreTargetWeightFirstSeconds &&
        i >= countStart &&
        m.state.weight >= targetWeight
      ) {
        if (target) {
          push({ ...target });
        }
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
      // keep smooth ramps piecewise exact: endpoints are enough
      lastTarget = target;
    }
    if (finishAt === undefined && lastTarget) {
      push({ ...lastTarget, t: m.state.t });
    }
    return {
      points: points,
      events: events,
      finishAt: finishAt !== undefined ? round2(finishAt) : undefined,
    };
  }
}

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

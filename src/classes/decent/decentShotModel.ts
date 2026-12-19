import {
  DEFAULT_DECENT_MACHINE,
  IDecentMachineSettings,
} from './decentMachine';
import { IDecentStep } from './decentProfile';

/**
 * Properties of the coffee puck. They depend on grind, dose, bean and
 * humidity, so they are NOT learned per profile: the model starts from
 * these defaults and corrects them live from the sensors during a shot.
 */
export interface IDecentPuckParams {
  /** Dose in grams (from the brew; 18 g if unknown). */
  dose: number;
  /**
   * Water a dry puck takes up before the first drops reach the cup, per gram
   * of coffee (ml/g). An assumption, not a measurement: with the other
   * defaults it puts D-Flow's default pour at ~20 s on a DE1 (D-Flow's own
   * preview chart draws it at ~16 s).
   */
  wettingVolumePerGram: number;
  /** Resistance while the wetting front moves through the dry puck (bar per ml/s). */
  dryResistance: number;
  /** Resistance of the saturated puck at the start of the pour (bar per ml/s). */
  resistance: number;
  /** Fraction of resistance lost per second once the puck is saturated. */
  erosionPerSecond: number;
  /** Lowest resistance relative to the start value. */
  minResistanceFactor: number;
}

export const DEFAULT_PUCK: IDecentPuckParams = {
  dose: 18,
  wettingVolumePerGram: 0.7,
  dryResistance: 1,
  resistance: 5,
  erosionPerSecond: 0.006,
  minResistanceFactor: 0.4,
};

export interface IDecentModelTarget {
  pressure: number | null;
  flow: number | null;
  pressureLimit: number | null;
  flowLimit: number | null;
  /** a soft flow limit's range (see IDecentTargetPoint) */
  flowLimitRange?: number;
}

export interface IDecentShotModelState {
  t: number;
  /** total water pumped into the group (ml) */
  pumped: number;
  /** water pumped since the current step started (ml) – for volume exits */
  stepPumped: number;
  /** water taken up by the puck so far (ml) */
  absorbed: number;
  filledAt?: number;
  dripStartAt?: number;
  /** pressure above the puck (bar) */
  pressure: number;
  /** flow the pump pushes into the group (ml/s) – what a DE1 calls flow */
  pumpFlow: number;
  /** flow reaching the cup (g/s) – what a scale measures */
  cupFlow: number;
  weight: number;
  /** saturated-puck resistance before erosion (bar per ml/s) */
  resistance0: number;
}

/**
 * Simple lumped hydraulic model of an espresso shot:
 *
 *  1. Fill: the pump fills the headspace + group dead volume
 *     (`machine.fillVolume`) at the commanded flow, limited by the pump.
 *     Pressure stays ~0.
 *  2. Wetting: water soaks into the dry puck. Resistance rises from
 *     `dryResistance` to `resistance` as the puck saturates. No drops yet.
 *  3. Extraction: once `wettingVolumePerGram × dose` has been absorbed the
 *     cup receives the puck flow. Flow through the puck = pressure /
 *     resistance (Darcy), and the puck slowly erodes.
 *
 * Pressure follows its target with a first-order lag. The target is the
 * pressure setpoint (pressure steps) or the pressure needed for the flow
 * setpoint (flow steps), capped by limiters and by the pump curve (full flow
 * up to 1 bar below the pump's maximum pressure, then falling to zero).
 *
 * Manual machines: the person reacts `machine.actuationDelay` seconds after
 * a step change, so the previous step's target is held that long.
 *
 * Live measurements overwrite the state (`observe`), so the model only fills
 * in what no sensor reports and predicts what has not happened yet.
 */
export class DecentShotModel {
  public readonly machine: IDecentMachineSettings;
  public readonly puck: IDecentPuckParams;
  public readonly pressureTau = 0.8;
  public state: IDecentShotModelState;
  public scaleObserved = false;
  public pressureObserved = false;
  /** Fill volume measured this shot (pressure sensor saw pressure build). */
  public observedFillVolume: number = undefined;

  private stepChangeAt = 0;
  private heldTarget: IDecentModelTarget = undefined;
  private lastTarget: IDecentModelTarget = undefined;
  private lastStepPump: 'pressure' | 'flow' = undefined;
  private heldStepPump: 'pressure' | 'flow' = undefined;

  constructor(
    _machine?: Partial<IDecentMachineSettings>,
    _puck?: Partial<IDecentPuckParams>,
  ) {
    this.machine = { ...DEFAULT_DECENT_MACHINE, ...(_machine || {}) };
    this.puck = { ...DEFAULT_PUCK, ...(_puck || {}) };
    this.reset(0);
  }

  public get fillVolume(): number {
    return this.machine.learnedFillVolume ?? this.machine.fillVolume;
  }

  public get wettingVolume(): number {
    return Math.max(0, this.puck.wettingVolumePerGram * this.puck.dose);
  }

  public reset(_t: number) {
    this.state = {
      t: _t,
      pumped: 0,
      stepPumped: 0,
      absorbed: 0,
      pressure: 0,
      pumpFlow: 0,
      cupFlow: 0,
      weight: 0,
      resistance0: this.puck.resistance,
    };
    this.scaleObserved = false;
    this.pressureObserved = false;
    this.observedFillVolume = undefined;
    this.stepChangeAt = _t;
    this.heldTarget = undefined;
    this.lastTarget = undefined;
    this.lastStepPump = undefined;
    this.heldStepPump = undefined;
  }

  public clone(): DecentShotModel {
    const copy = new DecentShotModel(this.machine, this.puck);
    copy.state = { ...this.state };
    copy.scaleObserved = this.scaleObserved;
    copy.pressureObserved = this.pressureObserved;
    copy.observedFillVolume = this.observedFillVolume;
    copy.stepChangeAt = this.stepChangeAt;
    copy.heldTarget = this.heldTarget;
    copy.lastTarget = this.lastTarget;
    copy.lastStepPump = this.lastStepPump;
    copy.heldStepPump = this.heldStepPump;
    return copy;
  }

  /**
   * Copy for looking ahead from the live state: everything not observed is
   * modelled. If the scale has not seen drops yet although the model
   * expected them, the drops are predicted to come "soon" instead of having
   * happened already.
   */
  public forPrediction(): DecentShotModel {
    const copy = this.clone();
    copy.scaleObserved = false;
    copy.pressureObserved = false;
    if (!copy.isDripping() && copy.state.absorbed > copy.wettingVolume * 0.97) {
      copy.state.absorbed = copy.wettingVolume * 0.97;
    }
    return copy;
  }

  public isFilled(): boolean {
    return this.state.filledAt !== undefined;
  }

  public isDripping(): boolean {
    return this.state.dripStartAt !== undefined;
  }

  /**
   * A soft flow limit on a pressure step (decentSoftFlowLimit). The limit
   * is soft over its range: nothing happens up to the
   * limit, then the excess is squashed so the value approaches, but never
   * passes, limit + range. Same form as the simulated DE1 in Decent's Decaid
   * app (mock_de1.dart `_applyLimiter`), itself an approximation of the
   * firmware. Decent's example: a 2 ml/s limit with a 4 ml/s range lets the
   * flow go up to about 6 ml/s. Range 0 is a hard limit.
   */
  public static applyLimiter(
    _value: number,
    _limit: number,
    _range: number,
  ): number {
    if (!(_limit > 0) || _value <= _limit) {
      return _value;
    }
    if (!(_range > 0)) {
      return _limit;
    }
    const excess = _value - _limit;
    return _limit + (_range * excess) / (_range + excess);
  }

  /** Current resistance of the puck (bar per ml/s). */
  public resistance(): number {
    const s = this.state;
    const wet = this.wettingVolume;
    const sat = wet > 0 ? Math.min(1, s.absorbed / wet) : 1;
    const since =
      s.dripStartAt !== undefined ? Math.max(0, s.t - s.dripStartAt) : 0;
    const eroded =
      s.resistance0 *
      Math.max(
        this.puck.minResistanceFactor,
        1 - this.puck.erosionPerSecond * since,
      );
    if (sat >= 1) {
      return eroded;
    }
    return (
      this.puck.dryResistance +
      (eroded - this.puck.dryResistance) * sat * sat * sat
    );
  }

  /** Flow the pump can deliver against `_p` bar (ml/s). */
  public pumpCapacity(_p: number): number {
    const m = this.machine;
    const knee = Math.max(0, m.maxPressure - 1);
    if (_p <= knee) {
      return m.maxFlow;
    }
    return Math.max(0, m.maxFlow * (1 - (_p - knee) / (m.maxPressure - knee)));
  }

  /** A step started: a person needs `actuationDelay` s to follow it. */
  public onStepChange(_t: number, _pump?: 'pressure' | 'flow') {
    this.stepChangeAt = _t;
    this.heldTarget = this.lastTarget;
    this.heldStepPump = this.lastStepPump;
    this.lastStepPump = _pump;
    this.state.stepPumped = 0;
  }

  /** Advance the model by `_dt` seconds with the given step and target. */
  public advance(
    _dt: number,
    _step: IDecentStep | undefined,
    _target: IDecentModelTarget,
  ) {
    const s = this.state;
    if (_dt <= 0) {
      return;
    }
    s.t += _dt;
    if (!_step) {
      s.pressure = Math.max(0, s.pressure * Math.exp(-_dt / 0.5));
      s.pumpFlow = 0;
      s.cupFlow = 0;
      return;
    }
    this.lastTarget = _target;
    this.lastStepPump = _step.pump;
    let target = _target;
    let pump = _step.pump;
    if (
      this.machine.actuationDelay > 0 &&
      this.heldTarget &&
      s.t - this.stepChangeAt < this.machine.actuationDelay
    ) {
      target = this.heldTarget;
      pump = this.heldStepPump ?? pump;
    }

    if (!this.isFilled()) {
      let demand: number;
      if (pump === 'flow') {
        demand = Math.max(0, target.flow ?? 0);
      } else {
        demand =
          (target.pressure ?? 0) > 0
            ? target.flowLimit !== null && target.flowLimit > 0
              ? target.flowLimit
              : Infinity
            : 0;
      }
      s.pumpFlow = Math.min(demand, this.pumpCapacity(0));
      s.pressure = Math.max(0, s.pressure * Math.exp(-_dt / 0.5));
      s.pumped += s.pumpFlow * _dt;
      s.stepPumped += s.pumpFlow * _dt;
      if (!this.pressureObserved && s.pumped >= this.fillVolume) {
        s.filledAt = s.t;
      }
    } else {
      const r = this.resistance();
      let pressureTarget: number;
      if (pump === 'pressure') {
        pressureTarget = Math.max(0, target.pressure ?? 0);
        if (target.flowLimit !== null && target.flowLimit > 0 && r > 0) {
          // the flow this pressure would push, limited, back to a pressure
          pressureTarget =
            DecentShotModel.applyLimiter(
              pressureTarget / r,
              target.flowLimit,
              target.flowLimitRange ?? 0,
            ) * r;
        }
      } else {
        pressureTarget = Math.max(0, (target.flow ?? 0) * r);
        if (target.pressureLimit !== null && target.pressureLimit > 0) {
          // a cap: you aim for the flow and stop pushing at it
          pressureTarget = Math.min(pressureTarget, target.pressureLimit);
        }
      }
      pressureTarget = Math.min(pressureTarget, this.maxAchievablePressure(r));
      const alpha = 1 - Math.exp(-_dt / this.pressureTau);
      s.pressure += (pressureTarget - s.pressure) * alpha;
      s.pumpFlow = r > 0 ? s.pressure / r : 0;
      s.pumped += s.pumpFlow * _dt;
      s.stepPumped += s.pumpFlow * _dt;
      if (!this.isDripping()) {
        s.absorbed += s.pumpFlow * _dt;
        const wet = this.wettingVolume;
        if (this.scaleObserved) {
          // the scale decides when the drops come – the model waits
          s.absorbed = Math.min(s.absorbed, wet * 0.999);
        } else if (s.absorbed >= wet) {
          s.dripStartAt = s.t;
        }
      }
    }
    s.cupFlow = this.isDripping() ? s.pumpFlow : 0;
    s.weight += s.cupFlow * _dt;
  }

  /** Overwrite the model with what the sensors measured. */
  public observe(_m: { pressure?: number; flow?: number; weight?: number }) {
    const s = this.state;
    if (isNum(_m.pressure)) {
      this.pressureObserved = true;
      s.pressure = Math.max(0, _m.pressure);
      if (!this.isFilled() && _m.pressure >= 0.8) {
        this.observedFillVolume = s.pumped;
        s.filledAt = s.t;
      }
    }
    if (isNum(_m.weight)) {
      this.scaleObserved = true;
      s.weight = _m.weight;
      if (!this.isDripping() && _m.weight >= 0.3) {
        s.dripStartAt = s.t;
        s.absorbed = Math.max(s.absorbed, this.wettingVolume);
        if (!this.isFilled()) {
          s.filledAt = s.t;
        }
      }
    }
    if (isNum(_m.flow) && this.isDripping()) {
      s.cupFlow = Math.max(0, _m.flow);
      // With pressure and flow measured, estimate the puck's resistance.
      if (this.pressureObserved && s.cupFlow > 0.3 && s.pressure > 0.5) {
        const since = Math.max(0, s.t - s.dripStartAt);
        const factor = Math.max(
          this.puck.minResistanceFactor,
          1 - this.puck.erosionPerSecond * since,
        );
        const r0 = s.pressure / s.cupFlow / factor;
        s.resistance0 += (r0 - s.resistance0) * 0.05;
      }
    }
  }

  /**
   * The flow a DE1 would measure (water pumped into the group). Uses the
   * scale's cup flow once the drops come (puck saturated, so pump flow ≈ cup
   * flow), the model's pump flow before that.
   */
  public machineFlow(_measuredCupFlow?: number): {
    value: number;
    estimated: boolean;
  } {
    if (this.isDripping() && isNum(_measuredCupFlow)) {
      return { value: _measuredCupFlow, estimated: false };
    }
    return { value: round2(this.state.pumpFlow), estimated: true };
  }

  /** Highest pressure the pump can hold against resistance `_r`. */
  private maxAchievablePressure(_r: number): number {
    let lo = 0;
    let hi = this.machine.maxPressure;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (this.pumpCapacity(mid) >= mid / Math.max(_r, 1e-6)) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    return lo;
  }
}

function isNum(_v: unknown): _v is number {
  return typeof _v === 'number' && Number.isFinite(_v);
}

function round2(_n: number): number {
  return Math.round(_n * 100) / 100;
}

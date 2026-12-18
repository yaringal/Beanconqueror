import { IDecentStep } from './decentProfile';

/**
 * Parameters of the simple espresso machine + puck model used to predict
 * when the steps of a Decent profile will end.
 *
 * The defaults are calibrated so that D-Flow's default profile reaches its
 * pour stage at ~16 s, the same point D-Flow's own preview chart assumes.
 */
export interface IDecentShotModelParams {
  /** Volume above the puck that must be filled before pressure builds (ml). */
  headspaceMl: number;
  /** Pump flow while filling a pressure step without a flow limiter (ml/s). */
  maxPumpFlow: number;
  /** Seconds from "headspace full" until the first drops reach the cup. */
  firstDropDelay: number;
  /** Puck resistance: bar per ml/s of flow at the start of the shot. */
  resistance: number;
  /** Fraction of resistance lost per second once water flows (puck erosion). */
  erosionPerSecond: number;
  /** Lowest resistance relative to the start value. */
  minResistanceFactor: number;
  /** Time constant with which pressure follows its target (s). */
  pressureTau: number;
}

/**
 * Values learned from earlier shots with a profile (all optional). They
 * describe the user's setup, so they remain valid when profile dials change.
 */
export interface IDecentLearnedModel {
  /** Seconds after start when pressure started to build (headspace full). */
  fillSeconds?: number;
  /** Seconds after start when the first drops reached the cup. */
  firstDropSeconds?: number;
  /** Puck resistance at the start of the pour (bar per ml/s). */
  resistance?: number;
}

export const DEFAULT_SHOT_MODEL_PARAMS: IDecentShotModelParams = {
  headspaceMl: 40,
  maxPumpFlow: 8,
  firstDropDelay: 4,
  resistance: 5,
  erosionPerSecond: 0.006,
  minResistanceFactor: 0.4,
  pressureTau: 0.8,
};

export interface IDecentShotModelState {
  t: number;
  filledMl: number;
  filledAt?: number;
  dripStartAt?: number;
  pressure: number;
  pumpFlow: number;
  cupFlow: number;
  weight: number;
  /** Puck resistance before erosion (bar per ml/s). */
  resistance0: number;
}

export interface IDecentModelTarget {
  pressure: number | null;
  flow: number | null;
  pressureLimit: number | null;
  flowLimit: number | null;
}

/**
 * A deliberately simple, deterministic model:
 *  1. The pump fills the headspace (pressure stays ~0).
 *  2. Pressure then follows the pressure target (pressure steps) or the
 *     pressure needed for the flow target (flow steps), respecting limiters.
 *     Flow through the puck = pressure / resistance.
 *  3. After the first-drop delay the cup receives the puck flow.
 *  4. The puck erodes slowly (resistance decreases) once water flows.
 *
 * Live measurements overwrite the model state (`observe`) so the model only
 * fills in what no sensor reports and predicts what has not happened yet.
 */
export class DecentShotModel {
  public readonly params: IDecentShotModelParams;
  public learned: IDecentLearnedModel;
  public state: IDecentShotModelState;
  /** true when the scale reports – first drops are then observed, not modelled */
  public scaleObserved = false;
  /** true when a pressure sensor reports – fill end is then observed */
  public pressureObserved = false;
  /** In prediction mode: drops expected no earlier than this. */
  private predictedFirstDropAt: number = undefined;

  constructor(
    _params?: Partial<IDecentShotModelParams>,
    _learned?: IDecentLearnedModel,
  ) {
    this.params = { ...DEFAULT_SHOT_MODEL_PARAMS, ...(_params || {}) };
    this.learned = { ...(_learned || {}) };
    this.reset(0);
  }

  public reset(_t: number) {
    this.state = {
      t: _t,
      filledMl: 0,
      pressure: 0,
      pumpFlow: 0,
      cupFlow: 0,
      weight: 0,
      resistance0: this.learned.resistance ?? this.params.resistance,
    };
  }

  public clone(): DecentShotModel {
    const copy = new DecentShotModel(this.params, this.learned);
    copy.state = { ...this.state };
    copy.scaleObserved = this.scaleObserved;
    copy.pressureObserved = this.pressureObserved;
    copy.predictedFirstDropAt = this.predictedFirstDropAt;
    return copy;
  }

  /**
   * Copy for looking ahead from the live state: everything that has not been
   * observed yet is modelled, and events the model expected earlier but that
   * did not happen yet (e.g. first drops) are moved to "soon".
   */
  public forPrediction(): DecentShotModel {
    const copy = this.clone();
    copy.scaleObserved = false;
    copy.pressureObserved = false;
    const now = copy.state.t;
    if (!copy.isFilled() && copy.learned.fillSeconds !== undefined) {
      if (copy.learned.fillSeconds < now) {
        copy.learned = { ...copy.learned, fillSeconds: now + 0.5 };
      }
    }
    if (!copy.isDripping()) {
      const expected = copy.expectedFirstDropAt();
      if (expected !== undefined && expected < now + 0.5) {
        copy.predictedFirstDropAt = now + 0.5;
      }
    }
    return copy;
  }

  public resistance(): number {
    const s = this.state;
    if (s.dripStartAt === undefined && s.filledAt === undefined) {
      return s.resistance0;
    }
    const since = Math.max(0, s.t - (s.filledAt ?? s.t));
    const factor = Math.max(
      this.params.minResistanceFactor,
      1 - this.params.erosionPerSecond * since,
    );
    return s.resistance0 * factor;
  }

  public isFilled(): boolean {
    return this.state.filledAt !== undefined;
  }

  public isDripping(): boolean {
    return this.state.dripStartAt !== undefined;
  }

  /** When the model expects the first drops (absolute seconds). */
  public expectedFirstDropAt(): number | undefined {
    let expected: number;
    if (this.learned.firstDropSeconds !== undefined) {
      expected = this.learned.firstDropSeconds;
    } else if (this.state.filledAt !== undefined) {
      expected = this.state.filledAt + this.params.firstDropDelay;
    }
    if (this.predictedFirstDropAt !== undefined) {
      expected = Math.max(expected ?? 0, this.predictedFirstDropAt);
    }
    return expected;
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
      // profile finished: pressure releases, no more flow
      s.pressure = Math.max(0, s.pressure * Math.exp(-_dt / 0.5));
      s.pumpFlow = 0;
      s.cupFlow = 0;
      return;
    }

    if (!this.isFilled()) {
      let demand: number;
      if (_step.pump === 'flow') {
        demand = Math.max(0, _target.flow ?? 0);
      } else {
        demand =
          _target.flowLimit !== null && _target.flowLimit > 0
            ? Math.min(_target.flowLimit, this.params.maxPumpFlow)
            : this.params.maxPumpFlow;
        if ((_target.pressure ?? 0) <= 0) {
          demand = 0;
        }
      }
      s.pumpFlow = demand;
      s.filledMl += demand * _dt;
      const learnedFill = this.learned.fillSeconds;
      const filled =
        !this.pressureObserved &&
        (learnedFill !== undefined
          ? s.t >= learnedFill
          : s.filledMl >= this.params.headspaceMl);
      if (filled) {
        s.filledAt = s.t;
      }
    } else {
      const r = this.resistance();
      let pressureTarget: number;
      if (_step.pump === 'pressure') {
        pressureTarget = Math.max(0, _target.pressure ?? 0);
        if (_target.flowLimit !== null && _target.flowLimit > 0) {
          pressureTarget = Math.min(pressureTarget, _target.flowLimit * r);
        }
      } else {
        pressureTarget = Math.max(0, (_target.flow ?? 0) * r);
        if (_target.pressureLimit !== null && _target.pressureLimit > 0) {
          pressureTarget = Math.min(pressureTarget, _target.pressureLimit);
        }
      }
      const alpha = 1 - Math.exp(-_dt / this.params.pressureTau);
      s.pressure += (pressureTarget - s.pressure) * alpha;
      s.pumpFlow = r > 0 ? s.pressure / r : 0;
    }

    if (!this.isDripping() && !this.scaleObserved) {
      const firstDrop = this.expectedFirstDropAt();
      if (firstDrop !== undefined && s.t >= firstDrop && this.isFilled()) {
        s.dripStartAt = s.t;
      }
    }
    s.cupFlow = this.isDripping() ? s.pumpFlow : 0;
    s.weight += s.cupFlow * _dt;
  }

  /** Overwrite the model with what sensors actually measured. */
  public observe(_m: { pressure?: number; flow?: number; weight?: number }) {
    const s = this.state;
    if (isNum(_m.pressure)) {
      this.pressureObserved = true;
      s.pressure = _m.pressure;
      if (!this.isFilled() && _m.pressure >= 0.8) {
        s.filledAt = s.t;
      }
    }
    if (isNum(_m.weight)) {
      this.scaleObserved = true;
      s.weight = _m.weight;
      if (!this.isDripping() && _m.weight >= 0.3) {
        s.dripStartAt = s.t;
        if (!this.isFilled()) {
          // drops can not come before the headspace is full
          s.filledAt = s.t;
        }
      }
    }
    if (isNum(_m.flow)) {
      s.cupFlow = Math.max(0, _m.flow);
      // With pressure and puck flow measured we can estimate resistance.
      if (
        this.isDripping() &&
        s.cupFlow > 0.3 &&
        s.pressure > 0.5 &&
        this.pressureObserved
      ) {
        const observed = s.pressure / s.cupFlow;
        const factor = this.resistance() / s.resistance0;
        const r0 = factor > 0 ? observed / factor : observed;
        s.resistance0 += (r0 - s.resistance0) * 0.05;
      }
    }
  }

  /** Values worth remembering for the next shot (only what was observed). */
  public learnedFromShot(): IDecentLearnedModel {
    const out: IDecentLearnedModel = {};
    if (this.pressureObserved && this.state.filledAt !== undefined) {
      out.fillSeconds = round1(this.state.filledAt);
    }
    if (this.scaleObserved && this.state.dripStartAt !== undefined) {
      out.firstDropSeconds = round1(this.state.dripStartAt);
    }
    if (
      this.pressureObserved &&
      this.scaleObserved &&
      this.state.dripStartAt !== undefined
    ) {
      out.resistance = round1(this.state.resistance0);
    }
    return out;
  }
}

function isNum(_v: unknown): _v is number {
  return typeof _v === 'number' && Number.isFinite(_v);
}

function round1(_n: number): number {
  return Math.round(_n * 10) / 10;
}

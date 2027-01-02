import {
  decentFillPosition,
  decentIsPressureFill,
  decentPositionFlowAt,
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
   * of coffee (ml/g). Fitted to real DE1 shots (see DecentShotModel).
   */
  wettingVolumePerGram: number;
  /** Resistance of the dry puck, which takes water up freely (bar per ml/s). */
  dryResistance: number;
  /**
   * Resistance of the saturated puck at the start of the pour (bar per
   * ml/s). Real shots pour at about 1.4–2: 6 bar pushes 3–4.5 g/s.
   */
  resistance: number;
  /**
   * Erosion: the resistance falls with the water pushed through the puck
   * since the drops started (the grams in the cup), towards
   * `minResistanceFactor` of its start, over this many grams (e-folding).
   * Fast first, then flattening – as in real flow-held pours (a DE1 D-Flow
   * shot on Visualizer; Damian Brakel's D-Flow demo shots: 25-35 % lost in
   * 12-14 s at 1.7-2.4 ml/s). A soak barely erodes: it barely flows.
   */
  erosionGrams: number;
  /** Lowest resistance relative to the start value. */
  minResistanceFactor: number;
}

export const DEFAULT_PUCK: IDecentPuckParams = {
  dose: 18,
  wettingVolumePerGram: 0.8,
  dryResistance: 0.05,
  resistance: 1.8,
  erosionGrams: 20,
  minResistanceFactor: 0.55,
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
  /** water in the group above the puck (ml): headspace, then trapped air */
  volume: number;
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
 * Lumped hydraulic model of an espresso shot, fitted to real shots (DE1 and
 * Lelit Bianca, from visualizer.coffee – see __tests__/decentRealShots):
 *
 *  - The pump adds water to the group. The first `machine.fillVolume` ml
 *    fill the headspace without pressure; after that the water compresses
 *    the air trapped above the puck (`AIR_VOLUME` ml at 1 bar), so pressure
 *    builds slowly at first and quickly later: P = x / (AIR_VOLUME − x) for
 *    x ml beyond the fill (Boyle).
 *  - The puck lets water through at pressure / resistance (Darcy). Until it
 *    has taken up `wettingVolumePerGram × dose` the water soaks in and its
 *    resistance rises from `dryResistance` to `resistance`; then the drops
 *    come and the flow goes to the cup. The puck slowly erodes.
 *  - So the cup gets what the puck lets through, not what the pump pushes:
 *    when the pump slows (a fast fill into a slow hold), the compressed
 *    headspace keeps pouring while the pressure falls.
 *
 * The pump follows the step: a flow step pumps its flow (stopping short of
 * a pressure limit), a pressure step pumps whatever moves the pressure
 * towards its target with a first-order lag (`pressureTau`), its flow
 * limited by a flow limiter. Both are capped by the pump curve (full flow
 * up to 1 bar below the pump's maximum pressure, then falling to zero).
 *
 * Manual machines: the app cues each change `machine.actuationDelay`
 * seconds ahead (the ding), so a person acting on it changes the machine on
 * time – that is what the model assumes. Only a model of the person
 * (`personReacts`, the simulated shot) reacts to the change itself, holding
 * the previous step's target that long.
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
  /** readings the puck's resistance was estimated from this shot */
  private resistanceSeen = 0;

  private stepChangeAt = 0;
  /** the flow the step asks of the pump (before the pump's lag) */
  private commandedFlow = 0;
  /** the last pressure reading: time, water in the group, water pumped */
  private lastReading: { t: number; volume: number; pumped: number } =
    undefined;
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

  /** Air trapped in the group above the puck at 1 bar (ml). */
  public static readonly AIR_VOLUME = 10;
  /** How sharply a soaking puck's resistance rises as it saturates. */
  private static readonly SATURATION_EXPONENT = 3;
  /**
   * The pump follows a flow command with a lag: a real DE1 reaches 1.9 /
   * 4.1 / 6.7 / 7.1 of its 8 ml/s after 0.5 / 1 / 2.3 / 3 s, and slows from
   * 8 to 4.1 / 2.6 / 1.7 ml/s 0.8 / 1.5 / 2.5 s after a step asks for 1.2 –
   * a time constant of about 1.3 s both ways.
   */
  private static readonly FLOW_LAG = 1.3;
  /**
   * Holding a pressure cuts the pump much faster: real fills that end on a
   * pressure step overshoot by under a bar (TurboBloom 4 → 4.7 bar, Easy
   * blooming 4 → 5.2). Speeding up always takes FLOW_LAG: a real Bianca
   * opened fully builds 0.5 bar after 4.4 s.
   */
  private static readonly PRESSURE_CUT_LAG = 0.3;
  /**
   * Once the water is shut the group vents with this time constant (s), and
   * the puck drips what that pressure pushes through: about this many
   * seconds of the flow at the stop. Real Bianca shots: 0.49–0.98 s,
   * median 0.63 (2.6 g at 4.2 g/s, 3.7 g at 4.5, 1.5 g at 3.1, 0.6 g at
   * 0.6, 2.0 g at 3.8).
   */
  public static readonly VENT_TAU = 0.65;

  /**
   * How long before the stop weight the double ding sounds, in seconds of
   * the cup's flow: the person's reaction time (machines followed by hand)
   * plus the drops that land once the water is shut – so the cup ends on
   * the stop weight.
   */
  /** The venting time constant: learned on this machine, else the default. */
  public static ventTau(_machine: IDecentMachineSettings): number {
    const learned = (_machine as { learnedVentTau?: number })?.learnedVentTau;
    return Number.isFinite(learned) && learned > 0
      ? learned
      : DecentShotModel.VENT_TAU;
  }

  /** How long the flow takes to follow the paddle: learned, else the default. */
  public static flowLag(_machine: IDecentMachineSettings): number {
    const learned = (_machine as { learnedFlowLag?: number })?.learnedFlowLag;
    return Number.isFinite(learned) && learned > 0
      ? learned
      : DecentShotModel.FLOW_LAG;
  }

  /** How long the flow takes to drop as the paddle closes: learned, else as it rises. */
  public static flowCutLag(_machine: IDecentMachineSettings): number {
    const learned = (_machine as { learnedFlowCutLag?: number })
      ?.learnedFlowCutLag;
    return Number.isFinite(learned) && learned > 0
      ? learned
      : DecentShotModel.flowLag(_machine);
  }

  /**
   * The air trapped above the puck (ml at 1 bar). Not the blind basket's: there
   * the air fills the empty basket and can't leave, while in a shot the puck
   * takes most of that space and air escapes through it.
   */
  public get air(): number {
    return DecentShotModel.AIR_VOLUME;
  }

  public static stopLead(_machine: IDecentMachineSettings): number {
    const reaction =
      _machine.control === 'manual' ? Math.max(0, _machine.actuationDelay) : 0;
    return reaction + DecentShotModel.ventTau(_machine);
  }

  /** Largest integration step (s): the compressed air is a stiff spring. */
  private static readonly MAX_DT = 0.02;

  /** Water the group holds above the fill at pressure `_p` (ml). */
  public static airTakenUp(
    _p: number,
    _air: number = DecentShotModel.AIR_VOLUME,
  ): number {
    const p = Math.max(0, _p);
    return (_air * p) / (1 + p);
  }

  /** Pressure with `_extra` ml beyond the fill (bar). */
  private static pressureFor(
    _extra: number,
    _air: number = DecentShotModel.AIR_VOLUME,
  ): number {
    const air = _air;
    const x = Math.min(Math.max(0, _extra), air * 0.995);
    return x / (air - x);
  }

  public get wettingVolume(): number {
    return Math.max(0, this.puck.wettingVolumePerGram * this.puck.dose);
  }

  public reset(_t: number) {
    this.state = {
      t: _t,
      volume: 0,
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
    this.resistanceSeen = 0;
    this.stepChangeAt = _t;
    this.commandedFlow = 0;
    this.lastReading = undefined;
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
    copy.resistanceSeen = this.resistanceSeen;
    copy.stepChangeAt = this.stepChangeAt;
    copy.personReacts = this.personReacts;
    copy.lastReading = this.lastReading;
    copy.commandedFlow = this.commandedFlow;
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

  /**
   * The pump is still speeding up towards what the step asks: its flow
   * rises, so a "flow under" exit can't be met by it yet.
   */
  public isSpinningUp(): boolean {
    return this.commandedFlow > this.state.pumpFlow + 0.05;
  }

  /**
   * Seconds until `_fraction` of the fill is in (the space above the puck),
   * at the flow going in now (or, before it has started, at the most that
   * can come in): when the pressure will start to build. 0 once filled.
   */
  public fillEta(_fraction = 1): number {
    const s = this.state;
    if (this.isFilled()) return 0;
    const left = this.fillVolume * _fraction - s.volume;
    if (left <= 0) return 0;
    const flow = s.pumpFlow > 0.5 ? s.pumpFlow : this.capacityNow(0);
    return flow > 0 ? left / flow : Infinity;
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

  /** What erosion has left of the saturated puck's resistance (1 … floor). */
  private erosionFactor(): number {
    const s = this.state;
    if (s.dripStartAt === undefined) {
      return 1;
    }
    const floor = this.puck.minResistanceFactor;
    const through = Math.max(0, s.weight);
    return floor + (1 - floor) * Math.exp(-through / this.puck.erosionGrams);
  }

  /**
   * The puck's resistance as measured this shot (pressure and the flow into
   * the cup, after the first drops), else undefined: before that it is only
   * the model's assumption.
   */
  public liveResistance(): number | undefined {
    return this.resistanceSeen >= 8 ? this.resistance() : undefined;
  }

  /** Current resistance of the puck (bar per ml/s). */
  public resistance(): number {
    const s = this.state;
    const wet = this.wettingVolume;
    const sat = wet > 0 ? Math.min(1, s.absorbed / wet) : 1;
    const eroded = s.resistance0 * this.erosionFactor();
    if (sat >= 1) {
      return eroded;
    }
    return (
      this.puck.dryResistance +
      (eroded - this.puck.dryResistance) *
        Math.pow(sat, DecentShotModel.SATURATION_EXPONENT)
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

  /**
   * Models a person who reacts to a step change after `actuationDelay`
   * seconds instead of acting on the ding (the simulated shot's person).
   */
  public personReacts = false;

  /** A step started: a person needs `actuationDelay` s to follow it. */
  public onStepChange(_t: number, _pump?: 'pressure' | 'flow') {
    this.stepChangeAt = _t;
    this.heldTarget = this.lastTarget;
    this.heldStepPump = this.lastStepPump;
    this.lastStepPump = _pump;
    this.state.stepPumped = 0;
  }

  /** The paddle position of a pressure-mode fill in progress, if not fully. */
  private fillAt: number | undefined = undefined;

  /** Most the water can come in at now: the pump, or the fill's position. */
  private capacityNow(_p: number): number {
    const full = this.pumpCapacity(_p);
    return this.fillAt === undefined
      ? full
      : Math.min(full, decentPositionFlowAt(this.machine, this.fillAt, _p));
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
    if (!_step) {
      // the machine stopped: the group vents and the pressure falls away,
      // while the puck still drips what that pressure pushes through
      // (VENT_TAU seconds of the flow at the stop, as on real shots)
      const tau = DecentShotModel.ventTau(this.machine);
      const r = this.resistance();
      const p0 = s.pressure;
      const decay = Math.exp(-_dt / tau);
      s.t += _dt;
      s.pressure = Math.max(0, p0 * decay);
      s.volume = Math.min(
        s.volume,
        this.fillVolume + DecentShotModel.airTakenUp(s.pressure, this.air),
      );
      s.pumpFlow = 0;
      if (this.isDripping() && r > 0) {
        s.weight += ((p0 - s.pressure) * tau) / r;
        s.cupFlow = s.pressure / r;
      } else {
        s.cupFlow = 0;
      }
      return;
    }
    this.lastTarget = _target;
    this.lastStepPump = _step.pump;
    // a pressure-mode fill by hand: the paddle at the fill position, not
    // fully open (decentFillPosition)
    const at = decentIsPressureFill(_step)
      ? decentFillPosition(this.machine)
      : 1;
    this.fillAt = at < 1 ? at : undefined;
    let target = _target;
    let pump = _step.pump;
    if (
      this.personReacts &&
      this.machine.actuationDelay > 0 &&
      this.heldTarget &&
      s.t - this.stepChangeAt < this.machine.actuationDelay
    ) {
      target = this.heldTarget;
      pump = this.heldStepPump ?? pump;
    }

    const steps = Math.max(1, Math.ceil(_dt / DecentShotModel.MAX_DT));
    const h = _dt / steps;
    for (let i = 0; i < steps; i++) {
      this.integrate(h, pump, target);
    }
  }

  /** One small step of the hydraulics (see the class comment). */
  private integrate(
    _h: number,
    _pump: 'pressure' | 'flow',
    _target: IDecentModelTarget,
  ) {
    const s = this.state;
    s.t += _h;
    const r = this.resistance();
    const puckFlow = r > 0 ? s.pressure / r : 0;
    // water per bar the group takes at this pressure (the air's give)
    const give = DecentShotModel.AIR_VOLUME / Math.pow(1 + s.pressure, 2);
    // pump flow that moves the pressure to `_p` with the usual lag
    const towards = (_p: number) =>
      puckFlow + ((_p - s.pressure) * give) / this.pressureTau;
    let flow: number;
    if (_pump === 'flow') {
      flow = Math.max(0, _target.flow ?? 0);
      if (_target.pressureLimit !== null && _target.pressureLimit > 0) {
        // a cap: you aim for the flow and stop pushing at it
        flow = Math.min(flow, towards(_target.pressureLimit));
      }
    } else {
      flow = towards(Math.max(0, _target.pressure ?? 0));
      if (_target.flowLimit !== null && _target.flowLimit > 0) {
        flow = DecentShotModel.applyLimiter(
          flow,
          _target.flowLimit,
          _target.flowLimitRange ?? 0,
        );
      }
    }
    flow = Math.min(Math.max(0, flow), this.capacityNow(s.pressure));
    this.commandedFlow = flow;
    // the pump gets there with a lag
    // (slowing on a flow step: the paddle closing – learned separately)
    const lag =
      _pump === 'pressure' && flow < s.pumpFlow
        ? DecentShotModel.PRESSURE_CUT_LAG
        : flow < s.pumpFlow
          ? DecentShotModel.flowCutLag(this.machine)
          : DecentShotModel.flowLag(this.machine);
    flow = s.pumpFlow + (flow - s.pumpFlow) * (1 - Math.exp(-_h / lag));
    // however it is slowing, a pump can't push past its own curve
    flow = Math.min(flow, this.capacityNow(s.pressure));
    s.pumpFlow = flow;
    s.pumped += flow * _h;
    s.stepPumped += flow * _h;
    s.volume = Math.max(0, s.volume + (flow - puckFlow) * _h);
    s.pressure = DecentShotModel.pressureFor(
      s.volume - this.fillVolume,
      this.air,
    );
    if (
      !this.pressureObserved &&
      !this.isFilled() &&
      s.volume >= this.fillVolume
    ) {
      // with a pressure sensor, the sensor says when the fill is done
      s.filledAt = s.t;
    }
    if (!this.isDripping()) {
      s.absorbed += puckFlow * _h;
      const wet = this.wettingVolume;
      if (this.scaleObserved) {
        // the scale decides when the drops come – the model waits
        s.absorbed = Math.min(s.absorbed, wet * 0.999);
      } else if (s.absorbed >= wet) {
        s.dripStartAt = s.t;
      }
      s.cupFlow = 0;
    } else {
      s.cupFlow = puckFlow;
      s.weight += puckFlow * _h;
    }
  }

  /** Overwrite the model with what the sensors measured. */
  public observe(_m: { pressure?: number; flow?: number; weight?: number }) {
    const s = this.state;
    if (isNum(_m.pressure)) {
      this.pressureObserved = true;
      s.pressure = Math.max(0, _m.pressure);
      // the water in the group that this pressure means
      if (s.pressure > 0.05) {
        s.volume =
          this.fillVolume + DecentShotModel.airTakenUp(s.pressure, this.air);
        this.pumpFromReading();
      } else {
        s.volume = Math.min(s.volume, this.fillVolume);
        this.lastReading = undefined;
      }
      if (!this.isFilled() && _m.pressure >= 0.8) {
        // the fill is what was pumped before the air began to compress
        this.observedFillVolume = Math.max(
          0,
          s.pumped - DecentShotModel.airTakenUp(_m.pressure, this.air),
        );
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
        const r0 = s.pressure / s.cupFlow / this.erosionFactor();
        s.resistance0 += (r0 - s.resistance0) * 0.05;
        this.resistanceSeen++;
      }
    }
  }

  /**
   * With the pressure measured, the pump's flow follows from the water
   * balance since the last reading: what the puck let through plus what
   * went into the compressed air. (The model alone would assume the pump
   * pushes as hard as the step asks – a pressure that doesn't rise means it
   * doesn't.) Only once the air compresses: before that the gauge says
   * nothing about the water.
   */
  private pumpFromReading() {
    const s = this.state;
    const last = this.lastReading;
    if (last && s.t - last.t > 0.05) {
      const dt = s.t - last.t;
      const r = this.resistance();
      const through = r > 0 ? s.pressure / r : 0;
      const flow = Math.min(
        this.pumpCapacity(s.pressure),
        Math.max(0, through + (s.volume - last.volume) / dt),
      );
      // what was pumped since the reading, as measured
      const pumped = last.pumped + flow * dt;
      s.stepPumped = Math.max(0, s.stepPumped + pumped - s.pumped);
      s.pumped = pumped;
      s.pumpFlow = flow;
    }
    if (!last || s.t - last.t > 0.05) {
      this.lastReading = { t: s.t, volume: s.volume, pumped: s.pumped };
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
}

function isNum(_v: unknown): _v is number {
  return typeof _v === 'number' && Number.isFinite(_v);
}

function round2(_n: number): number {
  return Math.round(_n * 100) / 100;
}

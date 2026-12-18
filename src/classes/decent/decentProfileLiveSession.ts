import { Subject } from 'rxjs';

import { IDecentMachineSettings } from './decentMachine';
import { IDecentProfile } from './decentProfile';
import { DecentProfileGraph } from './decentProfileGraph';
import {
  DecentProfileTracker,
  IDecentPrediction,
  IDecentSample,
  IDecentTrackerState,
} from './decentProfileTracker';
import { DecentShotModel, IDecentPuckParams } from './decentShotModel';

export interface IDecentCue {
  /** 'upcoming': the next step starts soon; 'now': a step just started */
  kind: 'upcoming' | 'now' | 'finished';
  stepName?: string;
  seconds?: number;
}

export interface IDecentLiveSessionOptions {
  machine?: Partial<IDecentMachineSettings>;
  puck?: Partial<IDecentPuckParams>;
  pressureColor?: string;
  flowColor?: string;
  weightColor?: string;
  /** Seconds since the shot started (the brew timer's time base). */
  getElapsedSeconds: () => number;
  /** Called when the active step changes or the profile finishes. */
  onStepChange?: (_state: IDecentTrackerState) => void;
  /** Called when the overlay traces changed and the chart should redraw. */
  onTracesUpdated?: () => void;
  /** Cues for a person following the profile by hand. */
  onCue?: (_cue: IDecentCue) => void;
  /** Feed simulated sensor data (no scale / pressure sensor connected). */
  simulate?: boolean;
  /** Tick interval in ms. */
  tickMs?: number;
}

interface IPlotTrace {
  x: Date[];
  y: (number | null)[];
  name: string;
  yaxis: string;
  type: 'scatter';
  mode: 'lines';
  line: { shape: 'linear'; color: string; width: number; dash: string };
  opacity: number;
  connectgaps: boolean;
  hoverinfo: string;
  showlegend: boolean;
  visible: boolean;
}

/** Time constant with which the drawn prediction follows a new prediction. */
const DISPLAY_SMOOTHING_SECONDS = 0.8;

/**
 * Glue between a {@link DecentProfileTracker} and the live brew chart.
 *
 * Draws only what matters for the active step:
 *   - the setpoint of the quantity the step controls (pressure *or* flow):
 *     a wide translucent lane up to now, dotted ahead
 *   - limiter ceilings (thin dashed) only on steps that have one
 *   - exit thresholds (thin dash-dot) for the current and upcoming steps,
 *     on the axis they refer to: pressure, flow, or weight ("pour at 4 g",
 *     stop at weight)
 *
 * The prediction ahead is smoothed over time, so new data moves it gently
 * instead of making it jump.
 */
export class DecentProfileLiveSession {
  public readonly tracker: DecentProfileTracker;
  public state: IDecentTrackerState;
  public readonly stateChanged = new Subject<IDecentTrackerState>();
  public readonly simulate: boolean;

  public readonly traces: Record<
    | 'pressure'
    | 'flow'
    | 'pressureProjection'
    | 'flowProjection'
    | 'pressureLimit'
    | 'flowLimit'
    | 'pressureExit'
    | 'flowExit'
    | 'weightMark'
    | 'simPressure'
    | 'simFlow'
    | 'simWeight',
    IPlotTrace
  >;

  private readonly options: IDecentLiveSessionOptions;
  private interval: ReturnType<typeof setInterval> = undefined;
  private latest: IDecentSample = {};
  private lastTraceRefresh = -1;
  private lastStepIndex = -1;
  private lastFinished = false;
  private lastTickT: number = undefined;
  private cuedStep = -1;
  /** smoothed display times of the predicted step boundaries */
  private displayBoundaries = new Map<string, number>();
  private truth: DecentShotModel = undefined;
  private truthStep = -1;
  private rng = mulberry32(Date.now() & 0xffffffff);

  constructor(_profile: IDecentProfile, _options: IDecentLiveSessionOptions) {
    this.options = _options;
    this.simulate = !!_options.simulate;
    this.tracker = new DecentProfileTracker(_profile, {
      machine: _options.machine,
      puck: _options.puck,
    });
    const pColor = _options.pressureColor || '#05C793';
    const fColor = _options.flowColor || '#09485D';
    const wColor = _options.weightColor || '#cdc2ac';
    const mk = (
      name: string,
      yaxis: string,
      color: string,
      dash: string,
      width: number,
      opacity: number,
    ): IPlotTrace => ({
      x: [],
      y: [],
      name: name,
      yaxis: yaxis,
      type: 'scatter',
      mode: 'lines',
      line: { shape: 'linear', color: color, width: width, dash: dash },
      opacity: opacity,
      connectgaps: false,
      hoverinfo: 'skip',
      showlegend: false,
      visible: true,
    });
    this.traces = {
      pressure: mk('Target pressure', 'y4', pColor, 'solid', 8, 0.25),
      flow: mk('Target flow', 'y2', fColor, 'solid', 8, 0.25),
      pressureProjection: mk('Planned pressure', 'y4', pColor, 'dot', 2, 0.75),
      flowProjection: mk('Planned flow', 'y2', fColor, 'dot', 2, 0.75),
      pressureLimit: mk('Pressure limit', 'y4', pColor, 'dash', 1, 0.6),
      flowLimit: mk('Flow limit', 'y2', fColor, 'dash', 1, 0.6),
      pressureExit: mk('Pressure exit', 'y4', pColor, 'dashdot', 1, 0.8),
      flowExit: mk('Flow exit', 'y2', fColor, 'dashdot', 1, 0.8),
      weightMark: mk('Weight exit', 'y', wColor, 'dashdot', 1.5, 0.9),
      simPressure: mk('Simulated pressure', 'y4', pColor, 'solid', 2, 1),
      simFlow: mk('Simulated flow', 'y2', fColor, 'solid', 2, 1),
      simWeight: mk('Simulated weight', 'y', wColor, 'solid', 2, 1),
    };
    if (this.simulate) {
      this.tracker.setSensorAvailability({
        pressure: true,
        flow: true,
        weight: true,
      });
    }
    this.state = this.tracker.getState(0);
    this.refreshTraces(0);
  }

  public get profile(): IDecentProfile {
    return this.tracker.profile;
  }

  public get isManual(): boolean {
    return this.tracker.machine.control === 'manual';
  }

  /** Seconds before a step change at which a person gets a cue. */
  public get cueLeadSeconds(): number {
    return this.isManual
      ? Math.max(3, Math.ceil(this.tracker.machine.actuationDelay + 2))
      : 0;
  }

  public setColors(
    _pressureColor?: string,
    _flowColor?: string,
    _weightColor?: string,
  ) {
    const set = (keys: (keyof typeof this.traces)[], color?: string) => {
      if (color) {
        for (const k of keys) {
          this.traces[k].line.color = color;
        }
      }
    };
    set(
      [
        'pressure',
        'pressureProjection',
        'pressureLimit',
        'pressureExit',
        'simPressure',
      ],
      _pressureColor,
    );
    set(
      ['flow', 'flowProjection', 'flowLimit', 'flowExit', 'simFlow'],
      _flowColor,
    );
    set(['weightMark', 'simWeight'], _weightColor);
  }

  public getPlotTraces(): IPlotTrace[] {
    const traces = [
      this.traces.pressureLimit,
      this.traces.flowLimit,
      this.traces.pressureExit,
      this.traces.flowExit,
      this.traces.weightMark,
      this.traces.pressure,
      this.traces.flow,
      this.traces.pressureProjection,
      this.traces.flowProjection,
    ];
    if (this.simulate) {
      traces.push(
        this.traces.simWeight,
        this.traces.simFlow,
        this.traces.simPressure,
      );
    }
    return traces;
  }

  public setSensorAvailability(_sensors: {
    pressure?: boolean;
    flow?: boolean;
    weight?: boolean;
  }) {
    if (this.simulate) {
      return;
    }
    this.tracker.setSensorAvailability(_sensors);
    if (!this.tracker.isStarted()) {
      this.publish(this.tracker.getState(0));
    }
  }

  public pushPressure(_bar: number) {
    if (!this.simulate && Number.isFinite(_bar)) {
      this.latest.pressure = _bar;
    }
  }

  public pushScale(_weight: number, _flow: number) {
    if (this.simulate) {
      return;
    }
    if (Number.isFinite(_weight)) {
      this.latest.weight = _weight;
    }
    if (Number.isFinite(_flow)) {
      this.latest.flow = _flow;
    }
  }

  /** Shot started (timer start). */
  public start() {
    this.tracker.start(0);
    this.lastStepIndex = -1;
    this.lastFinished = false;
    this.lastTickT = 0;
    this.cuedStep = -1;
    this.latest = {};
    this.displayBoundaries.clear();
    for (const k of ['simPressure', 'simFlow', 'simWeight'] as const) {
      this.traces[k].x.length = 0;
      this.traces[k].y.length = 0;
    }
    if (this.simulate) {
      this.truth = this.makeTruthModel();
      this.truthStep = -1;
    }
    this.tick();
    this.startLoop();
  }

  /** Timer resumed after a pause – continue where we were. */
  public resume() {
    if (!this.tracker.isStarted()) {
      this.start();
      return;
    }
    this.startLoop();
  }

  /**
   * Timer paused/stopped. Returns the machine's fill volume when a real
   * pressure sensor measured it this shot (a machine property worth keeping).
   */
  public pause(): { fillVolume?: number } {
    this.stopLoop();
    if (!this.tracker.isStarted()) {
      return {};
    }
    this.tick();
    const fill = this.simulate
      ? undefined
      : this.tracker.getObservedFillVolume();
    return fill !== undefined && fill > 0 ? { fillVolume: fill } : {};
  }

  /** Timer reset – back to the preview. */
  public reset() {
    this.stopLoop();
    this.tracker.reset();
    this.latest = {};
    this.lastStepIndex = -1;
    this.lastFinished = false;
    this.lastTickT = undefined;
    this.cuedStep = -1;
    this.displayBoundaries.clear();
    for (const k of ['simPressure', 'simFlow', 'simWeight'] as const) {
      this.traces[k].x.length = 0;
      this.traces[k].y.length = 0;
    }
    this.publish(this.tracker.getState(0));
    this.refreshTraces(0);
    this.options.onTracesUpdated?.();
  }

  public skipStep() {
    const t = this.elapsed();
    this.publish(this.tracker.skipStep(t));
    this.afterStateChange(t, true);
  }

  public destroy() {
    this.stopLoop();
    this.stateChanged.complete();
  }

  /** Rebuild the plotly arrays in place (plotly keeps references to them). */
  public refreshTraces(_t: number) {
    const dayStart = DecentProfileLiveSession.dayStart();
    const history = this.tracker.history;
    const prediction = this.tracker.isFinished()
      ? { points: [], events: [] }
      : this.tracker.getPrediction(_t);
    const smoothed = this.smoothPrediction(prediction, _t);

    assign(
      this.traces.pressure,
      DecentProfileGraph.toXY(history, 'pressure', dayStart),
    );
    assign(
      this.traces.flow,
      DecentProfileGraph.toXY(history, 'flow', dayStart),
    );
    assign(
      this.traces.pressureProjection,
      DecentProfileGraph.toXY(smoothed.points, 'pressure', dayStart),
    );
    assign(
      this.traces.flowProjection,
      DecentProfileGraph.toXY(smoothed.points, 'flow', dayStart),
    );
    const all = history.concat(smoothed.points);
    assign(
      this.traces.pressureLimit,
      DecentProfileGraph.toXY(all, 'pressureLimit', dayStart),
    );
    assign(
      this.traces.flowLimit,
      DecentProfileGraph.toXY(all, 'flowLimit', dayStart),
    );
    this.drawExitMarks(smoothed, _t, dayStart);
    this.lastTraceRefresh = _t;
  }

  // ---------------------------------------------------------------------------

  private tick() {
    const t = this.elapsed();
    let sample = this.latest;
    this.latest = {};
    if (this.simulate) {
      sample = this.simulateSensors(t);
    }
    const state = this.tracker.update(t, sample);
    this.publish(state);
    const stepChanged =
      state.stepIndex !== this.lastStepIndex ||
      state.finished !== this.lastFinished;
    this.afterStateChange(t, stepChanged);
    this.maybeCue(state);
    this.lastTickT = t;
  }

  private afterStateChange(_t: number, _stepChanged: boolean) {
    const state = this.state;
    if (_stepChanged) {
      this.lastStepIndex = state.stepIndex;
      this.lastFinished = state.finished;
      this.options.onStepChange?.(state);
      if (state.started && this.isManual) {
        this.options.onCue?.(
          state.finished
            ? { kind: 'finished' }
            : { kind: 'now', stepName: state.step?.name },
        );
      }
    }
    if (_stepChanged || _t - this.lastTraceRefresh >= 0.25 - 1e-6) {
      this.refreshTraces(_t);
      this.options.onTracesUpdated?.();
    }
  }

  private maybeCue(_state: IDecentTrackerState) {
    if (!this.isManual || !_state.started || _state.finished) {
      return;
    }
    const eta = _state.nextStepEta;
    const next = _state.stepIndex + 1;
    if (
      eta !== undefined &&
      eta <= this.cueLeadSeconds &&
      eta > 0.5 &&
      this.cuedStep !== next &&
      _state.nextStep
    ) {
      this.cuedStep = next;
      this.options.onCue?.({
        kind: 'upcoming',
        stepName: _state.nextStep.name,
        seconds: Math.round(eta),
      });
    }
  }

  /**
   * Let the drawn prediction follow the newest prediction gently: every
   * predicted step boundary moves towards its new time with a time constant
   * of DISPLAY_SMOOTHING_SECONDS, and the points in between are stretched
   * with it. "Now" stays where it is, so the curve stays connected.
   */
  private smoothPrediction(
    _prediction: IDecentPrediction,
    _t: number,
  ): IDecentPrediction {
    const points = _prediction.points;
    if (points.length === 0) {
      this.displayBoundaries.clear();
      return _prediction;
    }
    const dt =
      this.lastTraceRefresh >= 0 ? Math.max(0, _t - this.lastTraceRefresh) : 0;
    const alpha = dt > 0 ? 1 - Math.exp(-dt / DISPLAY_SMOOTHING_SECONDS) : 1;
    // boundaries: key "from>to" -> predicted time
    const predicted: { key: string; t: number }[] = _prediction.events.map(
      (e) => ({ key: e.fromStep + '>' + e.toStep, t: e.t }),
    );
    const seen = new Set<string>();
    const mapping: { from: number; to: number }[] = [
      { from: points[0].t, to: points[0].t },
    ];
    let prevTo = points[0].t;
    for (const b of predicted) {
      seen.add(b.key);
      const old = this.displayBoundaries.get(b.key);
      let shown =
        old === undefined || !this.tracker.isStarted()
          ? b.t
          : old + (b.t - old) * alpha;
      shown = Math.max(shown, prevTo);
      this.displayBoundaries.set(b.key, shown);
      mapping.push({ from: b.t, to: shown });
      prevTo = shown;
    }
    for (const key of [...this.displayBoundaries.keys()]) {
      if (!seen.has(key)) {
        this.displayBoundaries.delete(key);
      }
    }
    const last = points[points.length - 1].t;
    if (mapping[mapping.length - 1].from < last) {
      const tail = mapping[mapping.length - 1];
      mapping.push({ from: last, to: tail.to + (last - tail.from) });
    }
    const warp = (t: number): number => {
      for (let i = 1; i < mapping.length; i++) {
        const a = mapping[i - 1];
        const b = mapping[i];
        if (t <= b.from + 1e-9) {
          const span = b.from - a.from;
          const f = span > 0 ? (t - a.from) / span : 1;
          return a.to + (b.to - a.to) * Math.min(1, Math.max(0, f));
        }
      }
      return t;
    };
    return {
      points: points.map((p) => ({ ...p, t: warp(p.t) })),
      events: _prediction.events.map((e) => ({ ...e, t: warp(e.t) })),
      finishAt:
        _prediction.finishAt !== undefined
          ? warp(_prediction.finishAt)
          : undefined,
    };
  }

  /** Exit thresholds of the current and upcoming steps, on their own axis. */
  private drawExitMarks(
    _prediction: IDecentPrediction,
    _t: number,
    _dayStart: number,
  ) {
    const steps = this.profile.steps;
    const started = this.tracker.isStarted();
    const now = started ? _t : 0;
    const spans: { step: number; from: number; to: number }[] = [];
    if (!this.tracker.isFinished()) {
      let from = now;
      let current = started
        ? this.state.stepIndex
        : (_prediction.points[0]?.step ?? 0);
      for (const e of _prediction.events) {
        if (steps[current]?.seconds > 0) {
          spans.push({ step: current, from: from, to: e.t });
        }
        from = e.t;
        current = e.toStep;
        if (current < 0) {
          break;
        }
      }
      if (current >= 0 && steps[current]?.seconds > 0 && from > now - 1e-9) {
        const end =
          _prediction.points.length > 0
            ? _prediction.points[_prediction.points.length - 1].t
            : from;
        if (end > from) {
          spans.push({ step: current, from: from, to: end });
        }
      }
    }
    const pressure: { x: Date[]; y: (number | null)[] } = { x: [], y: [] };
    const flow: { x: Date[]; y: (number | null)[] } = { x: [], y: [] };
    const weight: { x: Date[]; y: (number | null)[] } = { x: [], y: [] };
    const seg = (
      into: { x: Date[]; y: (number | null)[] },
      from: number,
      to: number,
      value: number,
    ) => {
      into.x.push(new Date(_dayStart + from * 1000));
      into.y.push(value);
      into.x.push(new Date(_dayStart + to * 1000));
      into.y.push(value);
      into.x.push(new Date(_dayStart + to * 1000));
      into.y.push(null);
    };
    for (const s of spans) {
      const step = steps[s.step];
      if (step.exit?.type === 'pressure') {
        seg(pressure, s.from, s.to, step.exit.value);
      } else if (step.exit?.type === 'flow') {
        seg(flow, s.from, s.to, step.exit.value);
      }
      if (step.weight > 0) {
        seg(weight, s.from, s.to, step.weight);
      }
    }
    const tw = this.profile.target_weight;
    const countStart = this.profile.target_volume_count_start || 0;
    const pourSpans = spans.filter((s) => s.step >= countStart);
    if (tw > 0 && pourSpans.length > 0) {
      seg(
        weight,
        pourSpans[0].from,
        Math.max(pourSpans[pourSpans.length - 1].to, pourSpans[0].from + 1),
        tw,
      );
    }
    assign(this.traces.pressureExit, pressure);
    assign(this.traces.flowExit, flow);
    assign(this.traces.weightMark, weight);
  }

  /**
   * A "real" machine for simulated shots: the same model with machine and
   * puck values drawn a bit off the predictor's, so the prediction has to
   * correct itself like it would on a real shot. The simulated person
   * follows the tracker's targets after their actuation delay.
   */
  private makeTruthModel(): DecentShotModel {
    const r = () => this.rng();
    const machine = { ...this.tracker.machine };
    if (machine.control === 'manual') {
      machine.actuationDelay = Math.max(
        0.3,
        machine.actuationDelay * (0.6 + 0.8 * r()),
      );
    }
    machine.fillVolume =
      (machine.learnedFillVolume ?? machine.fillVolume) * (0.85 + 0.3 * r());
    delete machine.learnedFillVolume;
    const base = new DecentShotModel(machine, this.options.puck);
    const puck = { ...base.puck };
    puck.resistance *= 0.75 + 0.55 * r();
    puck.wettingVolumePerGram *= 0.85 + 0.35 * r();
    const truth = new DecentShotModel(machine, puck);
    truth.reset(0);
    return truth;
  }

  private simulateSensors(_t: number): IDecentSample {
    const truth = this.truth;
    if (!truth) {
      return {};
    }
    const state = this.state;
    const step = state.finished
      ? undefined
      : this.profile.steps[state.stepIndex];
    if (state.stepIndex !== this.truthStep && step) {
      truth.onStepChange(truth.state.t, step.pump);
      this.truthStep = state.stepIndex;
    }
    const dt = _t - truth.state.t;
    if (dt > 0) {
      truth.advance(dt, step, state.target);
    }
    const noise = (sd: number) => {
      // Box-Muller
      const u = Math.max(1e-9, this.rng());
      const v = this.rng();
      return sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
    };
    const s = truth.state;
    const pressure = Math.max(0, s.pressure + noise(0.04));
    const weight = Math.max(0, Math.round((s.weight + noise(0.05)) * 10) / 10);
    const flow = Math.max(0, s.cupFlow + noise(0.08));
    const x = new Date(DecentProfileLiveSession.dayStart() + _t * 1000);
    if (
      this.traces.simPressure.x.length === 0 ||
      _t - (this.lastTickT ?? 0) > 0.05
    ) {
      for (const [k, v] of [
        ['simPressure', pressure],
        ['simFlow', flow],
        ['simWeight', weight],
      ] as const) {
        this.traces[k].x.push(x);
        this.traces[k].y.push(Math.round(v * 100) / 100);
      }
    }
    return { pressure, weight, flow };
  }

  private publish(_state: IDecentTrackerState) {
    this.state = _state;
    this.stateChanged.next(_state);
  }

  private elapsed(): number {
    const t = this.options.getElapsedSeconds();
    return Number.isFinite(t) && t >= 0 ? t : 0;
  }

  private startLoop() {
    this.stopLoop();
    this.interval = setInterval(() => {
      try {
        this.tick();
      } catch (ex) {
        // never let the overlay break the brew
      }
    }, this.options.tickMs ?? 100);
  }

  private stopLoop() {
    if (this.interval) {
      clearInterval(this.interval);
      this.interval = undefined;
    }
  }

  private static dayStart(): number {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
}

function assign(_trace: IPlotTrace, _xy: { x: Date[]; y: (number | null)[] }) {
  _trace.x.length = 0;
  _trace.y.length = 0;
  for (let i = 0; i < _xy.x.length; i++) {
    _trace.x.push(_xy.x[i]);
    _trace.y.push(_xy.y[i]);
  }
}

/** Small seeded PRNG so simulated shots are varied but reproducible in tests. */
function mulberry32(_seed: number): () => number {
  let a = _seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

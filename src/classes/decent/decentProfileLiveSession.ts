import { Subject } from 'rxjs';

import {
  decentDialInAdvice,
  decentDialInGuide,
  IDecentDialInGuide,
} from './decentDialIn';
import {
  decentCalibrationSteps,
  decentCalibrationSummary,
  decentLearnCalibration,
  decentLearnStop,
  IDecentCalibrationResult,
  IDecentStopLearning,
} from './decentLearning';
import {
  decentFillPosition,
  decentHoldPosition,
  decentIsPressureFill,
  decentPourPosition,
  decentQuarter,
  IDecentMachineSettings,
} from './decentMachine';
import {
  decentAims,
  decentAxes,
  decentIsHoldStep,
  decentPhases,
  IDecentAim,
  IDecentPhase,
} from './decentPhases';
import {
  decentSoftFlowLimit,
  decentSoftPressure,
  IDecentProfile,
  IDecentStep,
} from './decentProfile';
import { DecentProfileGraph } from './decentProfileGraph';
import {
  DecentProfileTracker,
  IDecentCurvePoint,
  IDecentPrediction,
  IDecentSample,
  IDecentTargetPoint,
  IDecentTrackerState,
} from './decentProfileTracker';
import { DecentShotModel, IDecentPuckParams } from './decentShotModel';
import { DFlow } from './dFlow';

export interface IDecentCue {
  /** 'upcoming': the next step starts soon; 'now': a step just started */
  kind: 'upcoming' | 'now' | 'finished';
  stepName?: string;
  /** index of the step the cue is about */
  stepIndex?: number;
  seconds?: number;
  /** 'now' only: the step came without an 'upcoming' cue (it came early) */
  unannounced?: boolean;
}

export interface IDecentLiveSessionOptions {
  machine?: Partial<IDecentMachineSettings>;
  /** a saved shot: the paddle position given for its pre-infusion hold */
  holdTold?: number;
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
  /**
   * Text of the small labels at the right end of the current step's lines,
   * e.g. ('limit', '8.5 bar') -> 'max 8.5 bar'. Defaults to English.
   */
  labelText?: (_kind: DecentLabelKind, _value: string) => string;
  /** Small value labels on the current step's lines (default true). */
  showLabels?: boolean;
  /** The first drops reached the cup (scale, or the simulation). */
  onFirstDrops?: () => void;
  /**
   * The finished shot has settled – the water is shut and the last drops
   * are in (the lines stop, the advice is read).
   */
  onSettled?: () => void;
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
  mode: 'lines' | 'text' | 'markers';
  text?: string[];
  textposition?: string | string[];
  textfont?: { size: number | number[]; color: string };
  marker?: {
    size: number;
    color: string;
    line: { color: string; width: number };
  };
  cliponaxis?: boolean;
  line: {
    shape: 'linear' | 'spline';
    smoothing?: number;
    color: string;
    width: number;
    dash: string;
  };
  opacity: number;
  fill?: 'tozeroy' | 'none';
  fillcolor?: string;
  connectgaps: boolean;
  hoverinfo: string;
  showlegend: boolean;
  visible: boolean;
}

/** Time constant with which the drawn prediction follows a new prediction. */
const DISPLAY_SMOOTHING_SECONDS = 0.8;
/** Grid of the drawn idealised shot (s). */
const IDEAL_DT = 0.2;
/** Extra smoothing of the drawn pressure line (s). */
const LIVE_PRESSURE_DRAW_TAU = 0.25;
/** The idealised shot is drawn in neutral grey, like a reference shot. */
const IDEAL_COLOR = '#a7a7a7';
const IDEAL_OPACITY = 0.8;

type TraceKey =
  | 'idealPressure'
  | 'idealFlow'
  | 'idealWeight'
  | 'livePressure'
  | 'liveFlow'
  | 'liveWeight'
  | 'pressureLimit'
  | 'flowLimit'
  | 'pressureExit'
  | 'flowExit'
  | 'weightExit'
  | 'targetWeight'
  | 'pressureTarget'
  | 'flowTarget'
  | 'aimPressure'
  | 'aimFlow'
  | 'aimDotPressure'
  | 'aimDotFlow'
  | 'hlPressure'
  | 'hlFlow'
  | 'hlWeight'
  | 'labelPressure'
  | 'labelFlow'
  | 'labelWeight'
  | 'nowCursor';

/** Kinds of small line labels. */
/** Least time (s) the chart keeps a target / limit switch. */
const GOVERN_HOLD = 3;
/** The part of the learned fill in when a hand fill is cued to hand over. */
/** How long (s) the target must be met within the limit to take over again. */
const GOVERN_FREE = 2;
/** At the limit this long (s), the target out of reach: a traditional shot. */
const GOVERN_SUSTAIN = 3;
/** Within this (s) by its trend, the target counts as in reach. */
const GOVERN_REACH = 5;
/**
 * How far ahead (s) into a pour the model's forecast is read for its limit
 * being in charge from the start (DecentProfileLiveSession.limitFirst).
 */
const LIMIT_FIRST_WINDOW = 6;
/**
 * A limit put in charge from the forecast (limitFirst) is given back at once
 * when the flow is within this (g/s) of its target…
 */
const LIMIT_FIRST_WRONG_SHORT = 0.3;
/** …while the pressure is still more than this (bar) under the limit. */
const LIMIT_FIRST_WRONG_UNDER = 1.5;
/** A pour's new paddle position is dinged once it has held this (s)… */
const POUR_REPOSITION_HOLD = 2;
/** …at least this long (s) after the last such ding… */
const POUR_REPOSITION_GAP = 3;
/** …and only with the flow (g/s) or the pressure (bar) off by more. */
const POUR_OFF_FLOW = 0.3;
const POUR_OFF_PRESSURE = 0.5;
/** The paddle position told for a hold's close-down: almost closed. */
const NEARLY_CLOSED = 0.1;

export type DecentLabelKind = 'target' | 'limit' | 'exit';

/** What to highlight when the person taps an instruction. */
export interface IDecentHighlight {
  /** profile step index (ignored for 'stop') */
  step?: number;
  /** 'action': the step's target and limit; 'exits': how it ends; 'stop': stop weight */
  what: 'action' | 'exits' | 'all' | 'stop';
}

/** How long a tapped instruction stays highlighted (ms). */
const HIGHLIGHT_MS = 1800;

/**
 * Glue between a {@link DecentProfileTracker} and the live brew chart.
 *
 * The chart shows one shot:
 *   - before the shot, the idealised shot – what pressure, flow and weight
 *     should do when the profile is followed – as faint smooth lines;
 *   - during the shot, the measured (smoothed) lines draw over it from left
 *     to right, and the faint lines ahead keep showing what comes next. When
 *     the measurements differ from the plan, the faint lines ahead bend
 *     gently towards the new expectation instead of jumping;
 *   - as context, only the constraints that matter: limiter ceilings (thin
 *     dashed), the exits of the current and next step (dotted) and the stop
 *     weight (dashed across the chart).
 */
/**
 * What a shot by hand was told, kept with its readings (BrewFlow.decentRecord)
 * so it can be replayed exactly later: the profile as followed, the machine
 * values in use, and a timeline of what the screen said and when it dinged.
 */
export interface IDecentShotRecord {
  /** format version */
  version: 1;
  /** the app's version (with its build commit) */
  app?: string;
  /** when the record was made (ISO) */
  recordedAt: string;
  simulated: boolean;
  profileName?: string;
  /** the profile as followed */
  profile: IDecentProfile;
  /** the machine values in use (learned ones applied), without the history */
  machine: Partial<IDecentMachineSettings> & {
    learnedFillVolume?: number;
    fillPosition?: number;
  };
  /** what happened, by shot time (s) */
  events: IDecentShotEvent[];
}

export interface IDecentShotEvent {
  t: number;
  /**
   * start / finish; step – the profile moved to a step; screen – the
   * instruction changed (the step it is for, the fill's close-down, the
   * paddle position, the target); ding – a cue sounded; quiet – the next
   * phase was cued without a ding (the paddle stays)
   */
  e: 'start' | 'step' | 'screen' | 'ding' | 'quiet' | 'finish';
  step?: number;
  name?: string;
  /** the fill's second move (close down), or a pre-drop hold's */
  closing?: boolean;
  /** a pour's pressure limit is what the screen says to follow */
  limit?: boolean;
  /** paddle position told (0 … 1), when one */
  position?: number;
  pressure?: number;
  flow?: number;
  pressureLimit?: number;
  flowLimit?: number;
  /** a ding for a pour's new paddle position (the puck has changed) */
  reposition?: boolean;
  /** the cue's predicted seconds to the change */
  eta?: number;
  reason?: string;
}

export class DecentProfileLiveSession {
  public readonly tracker: DecentProfileTracker;
  public state: IDecentTrackerState;
  public readonly stateChanged = new Subject<IDecentTrackerState>();
  public readonly simulate: boolean;

  public readonly traces: Record<TraceKey, IPlotTrace>;
  /** Smoothed predicted end of the shot (s) – for the x axis. */
  public displayEnd: number = undefined;
  private chartEnd: number | undefined = undefined;
  /** Where the chart's time axis ends (s): see refreshTraces. */
  public get xEnd(): number {
    return this.chartEnd ?? this.displayEnd ?? 0;
  }
  /**
   * The time axis as drawn: where it ends (s) and how wide the plot is (px),
   * from applyDecentXRange – the labels are placed with these.
   */
  private drawnAxis: { end: number; plotPx?: number } | undefined = undefined;
  public setDrawnAxis(_end: number, _plotPx?: number) {
    this.drawnAxis = {
      end: _end,
      plotPx: _plotPx > 0 ? _plotPx : undefined,
    };
  }

  private readonly options: IDecentLiveSessionOptions;
  /** the shot's timeline (IDecentShotRecord) */
  private events: IDecentShotEvent[] = [];
  private lastScreen = '';
  private lastEventStep = -1;
  private interval: ReturnType<typeof setInterval> = undefined;
  private latest: IDecentSample = {};
  private lastTraceRefresh = -1;
  private lastStepIndex = -1;
  private lastPhaseStep: number | undefined = undefined;
  private rawTarget: IDecentTargetPoint | undefined = undefined;
  /** measured values during the shot, for the advice afterwards */
  private samples: {
    t: number;
    step: number;
    shown?: number;
    pressure?: number;
    flow?: number;
    weight?: number;
  }[] = [];
  /**
   * The pressure sensor's readings as they came (not smoothed): learning
   * fits times and volumes to them – the smoothing would add its lag
   */
  private rawPressure: { t: number; pressure: number }[] = [];
  /** One line of dial-in advice once the shot is done (decentDialIn.ts) */
  public advice = '';
  /** what was measured beside the advice: the pre-infusion hold, the puck */
  public shotNotes: string[] = [];
  /** step the shot started in (no ding for it: the person pressed start) */
  private firstStepIndex = -1;
  private lastFinished = false;
  private lastTickT: number = undefined;
  private cuedStep = -1;
  /** the fill step whose second move (close down) has been cued */
  private closeCued = -1;
  /** the pre-drop hold whose close-down was cued (holdCloseEta) */
  private holdCued = -1;
  /** a pour's paddle position as last told with a ding (or at its start) */
  private pourBase: { step: number; at: number } | undefined = undefined;
  /** a different position for it, and since when */
  private pourCand: { at: number; since: number } | undefined = undefined;
  private pourDingAt = -Infinity;
  /** the pour whose limit was put in charge from its cue (limitFirst) */
  private limitFirstTaken = -1;
  /** the newest prediction, as drawn (refreshTraces) */
  private lastPrediction: IDecentPrediction | undefined = undefined;
  private firstDropsSeen = false;
  private livePressure: number = undefined;
  /** What the simulated person last aimed at (kept until they stop). */
  private truthTarget: IDecentTargetPoint = undefined;
  /** When the shot finished (the double ding), in shot seconds. */
  private finishedAt: number = undefined;
  /** The advice has been read off the finished shot. */
  private adviceRead = false;

  /** When the finished shot settled (shot seconds). */
  private settledAt: number = undefined;
  /** Since when the cup flow (or pressure) has been low after the shut. */
  private lowSince: number = undefined;

  /**
   * The person shuts the water their reaction time after the double ding.
   */
  public shutDelay(): number {
    return this.isManual ? Math.max(0, this.machine.actuationDelay) : 0;
  }

  /**
   * The longest the measured lines go on after the double ding (s): the
   * shut, then at most 5 s for the last drops.
   */
  public afterFinishSeconds(): number {
    return this.shutDelay() + 5;
  }

  /**
   * After the double ding the lines go on until the last drops are in: once
   * the water is shut, the cup's flow under 0.3 g/s for half a second (only
   * a pressure sensor: the pressure under 0.3 bar). On real Bianca shots
   * the scale's flow got there 1.2–3.2 s after the stop (0.1 g/s is often
   * never reached – scale noise). At the latest afterFinishSeconds().
   */
  private updateSettled(_t: number, _state: IDecentTrackerState) {
    if (
      this.settledAt !== undefined ||
      !_state.finished ||
      this.finishedAt === undefined
    ) {
      return;
    }
    const shutAt = this.finishedAt + this.shutDelay();
    if (_t >= this.finishedAt + this.afterFinishSeconds()) {
      this.settledAt = _t;
      return;
    }
    if (_t < shutAt) {
      return;
    }
    const m = _state.measured;
    const low = Number.isFinite(m.flow)
      ? m.flow < 0.3
      : Number.isFinite(m.pressure)
        ? m.pressure < 0.3
        : false;
    if (!low) {
      this.lowSince = undefined;
      return;
    }
    this.lowSince = this.lowSince ?? _t;
    if (_t - this.lowSince >= 0.5) {
      this.settledAt = _t;
    }
  }
  private liveSmoothT: number = undefined;
  /** smoothed display times of the predicted step boundaries */
  private displayBoundaries = new Map<string, number>();
  /** drawn idealised shot, on a fixed IDEAL_DT grid (index = t / IDEAL_DT) */
  private ideal: { pressure: number; flow: number; weight: number }[] = [];
  private idealFrom = 0;
  private pressureAxisMax = 12;
  private highlightReq: IDecentHighlight = undefined;
  private highlightTimer: ReturnType<typeof setTimeout> = undefined;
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
      smooth = false,
    ): IPlotTrace => ({
      x: [],
      y: [],
      name: name,
      yaxis: yaxis,
      type: 'scatter',
      mode: 'lines',
      line: smooth
        ? {
            shape: 'spline',
            smoothing: 0.8,
            color: color,
            width: width,
            dash: dash,
          }
        : { shape: 'linear', color: color, width: width, dash: dash },
      opacity: opacity,
      connectgaps: false,
      hoverinfo: 'skip',
      showlegend: false,
      visible: true,
    });
    const mkAim = (yaxis: string, color: string): IPlotTrace => ({
      ...mk('Aim', yaxis, color, 'solid', 0, 1),
      mode: 'markers',
      marker: {
        size: 15,
        color: 'rgba(255,255,255,0.85)',
        line: { color: color, width: 3 },
      },
      cliponaxis: false,
    });
    const mkLabel = (yaxis: string, color: string): IPlotTrace => ({
      ...mk('Labels', yaxis, color, 'solid', 0, 1),
      mode: 'text',
      text: [],
      textposition: 'top right',
      textfont: { size: 10, color: color },
      cliponaxis: false,
    });
    this.traces = {
      idealPressure: mk(
        'Expected pressure',
        'y4',
        IDEAL_COLOR,
        'solid',
        1.5,
        IDEAL_OPACITY,
        true,
      ),
      idealFlow: mk(
        'Expected flow',
        'y2',
        IDEAL_COLOR,
        'solid',
        1.5,
        IDEAL_OPACITY,
        true,
      ),
      idealWeight: mk(
        'Expected weight',
        'y',
        IDEAL_COLOR,
        'dot',
        1.5,
        IDEAL_OPACITY,
        true,
      ),
      livePressure: mk('Pressure', 'y4', pColor, 'solid', 2.5, 1),
      liveFlow: mk('Flow', 'y2', fColor, 'solid', 2.5, 1),
      liveWeight: mk('Weight', 'y', wColor, 'solid', 2.5, 1),
      // Only the target draws attention: thick dashed, behind the curves
      // but wider than them (4.5 vs 2.5 px) so it shows where a curve runs
      // along it. Exits ("next at 4 g") and limits ("max 8.5 bar") are for
      // information: thin and faint, dashed and dotted.
      // every step's target, faint: the plan
      pressureTarget: mk('Pressure target', 'y4', pColor, 'dash', 4.5, 0.3),
      flowTarget: mk('Flow target', 'y2', fColor, 'dash', 4.5, 0.3),
      // the current step's target at full strength: what to aim for now
      aimPressure: mk('Aim pressure', 'y4', pColor, 'dash', 4.5, 1),
      aimFlow: mk('Aim flow', 'y2', fColor, 'dash', 4.5, 1),
      // a ring on the target at "now": the live line should run through it
      aimDotPressure: mkAim('y4', pColor),
      // on the pressure axis's layer (the top one), scaled to it, so no
      // line is drawn over it
      aimDotFlow: mkAim('y4', fColor),
      pressureLimit: mk('Pressure limit', 'y4', pColor, 'dot', 1.5, 0.4),
      flowLimit: mk('Flow limit', 'y2', fColor, 'dot', 1.5, 0.4),
      pressureExit: mk('Pressure exit', 'y4', pColor, 'dash', 1.5, 0.4),
      flowExit: mk('Flow exit', 'y2', fColor, 'dash', 1.5, 0.4),
      weightExit: mk('Weight exit', 'y', wColor, 'dash', 1.5, 0.55),
      targetWeight: mk('Stop weight', 'y', wColor, 'dash', 4.5, 0.6),
      // glow behind a tapped instruction's lines
      hlPressure: mk('Highlight', 'y4', pColor, 'solid', 12, 0.3),
      hlFlow: mk('Highlight', 'y2', fColor, 'solid', 12, 0.3),
      hlWeight: mk('Highlight', 'y', wColor, 'solid', 12, 0.4),
      nowCursor: mk('Now', 'y4', '#9e9e9e', 'solid', 6, 0.18),
      // all text on the pressure axis's layer – the top one – scaled to it,
      // so no line is ever drawn over a label
      labelPressure: mkLabel('y4', pColor),
      labelFlow: mkLabel('y4', fColor),
      labelWeight: mkLabel('y4', wColor),
    };
    // light fill under the flow lines, as on a reference shot
    this.traces.idealFlow.fill = 'tozeroy';
    this.traces.idealFlow.fillcolor = 'rgba(167,167,167,0.12)';
    this.traces.liveFlow.fill = 'tozeroy';
    this.traces.liveFlow.fillcolor = withAlpha(fColor, 0.12);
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

  /**
   * Seconds before a step change at which the panel shows the countdown –
   * time to read what comes next and get ready.
   */
  public get cueLeadSeconds(): number {
    return this.isManual
      ? Math.max(3, Math.ceil(this.tracker.machine.actuationDelay + 2))
      : 0;
  }

  /**
   * Seconds before a step change at which the ding sounds: the person's
   * reaction time (incl. valve), so acting on the ding lands on time.
   */
  public get dingLeadSeconds(): number {
    return this.isManual ? Math.max(0, this.tracker.machine.actuationDelay) : 0;
  }

  public setColors(
    _pressureColor?: string,
    _flowColor?: string,
    _weightColor?: string,
  ) {
    for (const key of Object.keys(this.traces) as TraceKey[]) {
      if (key.startsWith('ideal') || key === 'nowCursor') {
        continue;
      }
      const color = /pressure/i.test(key)
        ? _pressureColor
        : /flow/i.test(key)
          ? _flowColor
          : _weightColor;
      if (color) {
        this.traces[key].line.color = color;
        if (this.traces[key].textfont) {
          this.traces[key].textfont.color = color;
        }
      }
    }
    if (_flowColor) {
      this.traces.liveFlow.fillcolor = withAlpha(_flowColor, 0.12);
    }
  }

  /** Back to front: highlights, constraints, idealised shot, measurements. */
  public getPlotTraces(): IPlotTrace[] {
    const t = this.traces;
    // a calibration run: no puck, so no predicted coffee curves, targets or
    // labels – only what is measured (the panel says what to do when)
    if (this.profile.calibration) {
      return [t.nowCursor, t.liveWeight, t.liveFlow, t.livePressure];
    }
    return [
      t.nowCursor,
      t.hlWeight,
      t.hlFlow,
      t.hlPressure,
      t.targetWeight,
      t.pressureTarget,
      t.flowTarget,
      t.aimPressure,
      t.aimFlow,
      t.pressureLimit,
      t.flowLimit,
      t.weightExit,
      t.pressureExit,
      t.flowExit,
      t.idealWeight,
      t.idealFlow,
      t.idealPressure,
      t.liveWeight,
      t.liveFlow,
      t.livePressure,
      t.aimDotPressure,
      t.aimDotFlow,
      t.labelWeight,
      t.labelFlow,
      t.labelPressure,
    ];
  }

  /** Stop weight of the profile (g), 0 when it has none. */
  public get targetWeight(): number {
    return this.profile.target_weight > 0 ? this.profile.target_weight : 0;
  }

  /** Top of each chart axis (the axes start at 0). */
  public axisRanges(): { pressure: number; flow: number; weight: number } {
    const max = this.axisMaxima();
    const axes = this.aims ? this.axes : undefined;
    return {
      pressure: axes?.pressure ?? Math.max(10, Math.ceil(max.pressure + 1)),
      flow: axes?.flow ?? Math.max(4, Math.ceil(max.flow * 1.3)),
      // the stop weight is the top edge of the chart, out of the way of
      // the targets and labels below it
      // – unless the cup went past it (the drips after the stop): then
      // the cup's weight is, so the line isn't cut off
      weight:
        this.targetWeight > 0
          ? Math.max(this.targetWeight, this.measuredWeightMax() * 1.03)
          : Math.max(10, Math.ceil(max.weight / 0.9)),
    };
  }

  /** The most the cup weighed in this shot (g), drips after it included. */
  private weightSeen = 0;

  private measuredWeightMax(): number {
    return this.weightSeen;
  }

  /** Highest value each axis has to show for this profile. */
  public axisMaxima(): { pressure: number; flow: number; weight: number } {
    let pressure = 0;
    let flow = 0;
    let weight = this.targetWeight;
    for (const p of this.ideal) {
      pressure = Math.max(pressure, p.pressure);
      flow = Math.max(flow, p.flow);
      weight = Math.max(weight, p.weight);
    }
    for (const s of this.profile.steps) {
      if (s.pump === 'pressure') {
        pressure = Math.max(pressure, s.pressure || 0);
      } else if (s.limiter?.value) {
        pressure = Math.max(pressure, s.limiter.value);
      }
      if (s.exit?.type === 'flow') {
        flow = Math.max(flow, s.exit.value);
      }
      weight = Math.max(weight, s.weight || 0);
    }
    // a blind basket goes to the pump's pressure; and whatever was measured
    if (this.profile.calibration === 'blind') {
      pressure = Math.max(pressure, this.tracker?.machine?.maxPressure ?? 0);
    }
    for (const x of this.rawPressure) {
      pressure = Math.max(pressure, x.pressure);
    }
    return { pressure: pressure, flow: flow, weight: weight };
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
    this.firstStepIndex = -1;
    this.lastFinished = false;
    this.finishedAt = undefined;
    this.settledAt = undefined;
    this.lowSince = undefined;
    this.adviceRead = false;
    this.lastTickT = 0;
    this.cuedStep = -1;
    this.closeCued = -1;
    this.holdCued = -1;
    this.limitFirstTaken = -1;
    this.pourBase = undefined;
    this.pourCand = undefined;
    this.pourDingAt = -Infinity;
    this.firstDropsSeen = false;
    this.firstDropsAt = undefined;
    this.events = [];
    this.lastScreen = '';
    this.lastEventStep = -1;
    this.samples = [];
    this.rawPressure = [];
    this.weightSeen = 0;
    this.advice = '';
    this.shotNotes = [];
    this.chartEnd = undefined;
    this.latest = {};
    this.displayBoundaries.clear();
    this.clearLive();
    if (this.simulate) {
      this.truth = this.makeTruthModel();
      this.truthStep = -1;
      this.truthTarget = undefined;
    }
    this.tick();
    this.startLoop();
  }

  private _aims: IDecentAim[] | undefined;
  public phases: IDecentPhase[] = [];
  private axes: { pressure: number; flow: number } | undefined;
  /** when the first drops reached the cup (s), or the expected time */
  private firstDropsAt: number | undefined;
  public get aims(): IDecentAim[] {
    if (!this._aims) {
      const pred = DecentProfileTracker.buildPrediction(this.profile, {
        machine: this.tracker.machine,
      });
      this.phases = decentPhases(this.profile, pred, this.tracker.machine);
      this._aims = decentAims(this.profile, this.phases);
      this.axes = decentAxes(this.profile, pred, this._aims);
    }
    return this._aims;
  }
  /** phase index of every step (-1 for skipped steps) */
  public get phaseOfStep(): number[] {
    const aims = this.aims;
    const out = this.profile.steps.map(() => -1);
    this.phases.forEach((ph, i) => ph.steps.forEach((s) => (out[s] = i)));
    return aims ? out : out;
  }
  public get phaseList(): IDecentPhase[] {
    return this.aims ? this.phases : [];
  }
  public get machine() {
    return this.tracker.machine;
  }
  /** Move on to the next phase (all steps of the current one). */
  public skipPhase() {
    const of = this.phaseOfStep;
    const start = of[this.state.stepIndex];
    for (let n = 0; n < 50; n++) {
      if (this.tracker.isFinished()) break;
      this.skipStep();
      if (of[this.state.stepIndex] !== start || this.state.finished) break;
    }
  }
  /**
   * Seconds until the measured pressure passes `_target`, projected from the
   * last second of readings. While the trapped air is compressed by a steady
   * inflow, 1 / (1 + P) falls in a straight line: projected in that, the
   * quickening climb is caught early (in bar it would be caught late).
   * Undefined without a recent, climbing pressure.
   */
  public livePressureEta(_target: number): number | undefined {
    const raw = this.rawPressure;
    if (raw.length < 3 || this.simulate) return undefined;
    const last = raw[raw.length - 1];
    const now = Math.max(last.t, this.lastTickT ?? last.t);
    if (now - last.t > 0.6) return undefined;
    if (last.pressure >= _target) return 0;
    const win = raw.filter((x) => x.t >= last.t - 1 && x.pressure > 0.15);
    if (win.length < 3) return undefined;
    // least squares: u = 1 / (1 + P) against t
    const n = win.length;
    const mt = win.reduce((a, x) => a + x.t, 0) / n;
    const us = win.map((x) => 1 / (1 + x.pressure));
    const mu = us.reduce((a, u) => a + u, 0) / n;
    let sxy = 0;
    let sxx = 0;
    win.forEach((x, i) => {
      sxy += (x.t - mt) * (us[i] - mu);
      sxx += (x.t - mt) ** 2;
    });
    const slope = sxx > 0 ? sxy / sxx : 0;
    if (!(slope < 0)) return undefined;
    const uNow = mu + slope * (last.t - mt);
    const uTarget = 1 / (1 + _target);
    return Math.max(0, (uTarget - uNow) / slope - (now - last.t));
  }

  /** The measured pressure has begun to build: two readings over 0.3 bar. */
  public pressureRising(): boolean {
    const raw = this.rawPressure;
    if (raw.length < 2 || this.simulate) return false;
    const a = raw[raw.length - 2];
    const b = raw[raw.length - 1];
    return a.pressure > 0.3 && b.pressure > 0.3 && b.pressure >= a.pressure;
  }

  /** Seconds until the next phase starts, from the tracker's plan. */
  public nextPhaseEta(
    _state: IDecentTrackerState,
  ): { phase: number; eta: number } | undefined {
    const of = this.phaseOfStep;
    const plan = _state.plan ?? [];
    if (!plan.length) return undefined;
    const now = _state.started ? plan[0].startsAt + _state.stepElapsed : 0;
    const cur = of[_state.stepIndex];
    const next = plan.find((p) => of[p.step] !== cur && of[p.step] >= 0);
    return next
      ? { phase: of[next.step], eta: next.startsAt - now }
      : undefined;
  }

  /** the hand aim replaces the step's own target (fill, rest, capped rise) */
  private aimReplaces(_step: number): boolean {
    const a = this.aims[_step];
    const s = this.profile.steps[_step];
    if (!a || !s) return false;
    return (
      a.exitIsTarget ||
      a.pressure !== (s.pump === 'pressure' ? s.pressure : null) ||
      a.flow !== (s.pump === 'flow' ? s.flow : null)
    );
  }

  /**
   * The targets to follow by hand: the hand aim where it replaces the
   * step's own target (fill, rest, capped rise), else the step's own
   * (possibly ramped) target. A flow target holds from the start of its
   * step, before the first drops too – it is what the paddle is set to,
   * even while the cup can't show it yet.
   */
  private aimPoints<T extends IDecentTargetPoint>(_pts: T[]): T[] {
    const aims = this.aims;
    return _pts.map((p) => {
      const a = aims[p.step];
      if (!a || !this.aimReplaces(p.step)) {
        return p;
      }
      return { ...p, pressure: a.pressure, flow: a.flow };
    });
  }

  /**
   * A pressure step with a soft flow limit (decentSoftFlowLimit): the
   * pressure to aim for is the one its flow allows, so the target is a
   * curve – from the measured flow for what has happened, from the
   * predicted flow ahead.
   */
  private softAim<T extends IDecentTargetPoint>(
    _pts: T[],
    _curve: IDecentCurvePoint[],
    _now: number,
  ): T[] {
    const out: T[] = [];
    let i = 0;
    while (i < _pts.length) {
      const step = this.profile.steps[_pts[i].step];
      const soft = decentSoftFlowLimit(step);
      if (!soft || this.aimReplaces(_pts[i].step)) {
        out.push(_pts[i++]);
        continue;
      }
      // the run of points of this step
      let j = i;
      while (j + 1 < _pts.length && _pts[j + 1].step === _pts[i].step) {
        j++;
      }
      const run = _pts.slice(i, j + 1);
      const setpoint = (t: number): number | null => {
        for (let k = run.length - 1; k >= 0; k--) {
          const a = run[k];
          if (a.t <= t || k === 0) {
            const b = run[k + 1];
            if (a.pressure === null) return null;
            if (!b || b.pressure === null || b.t <= a.t) return a.pressure;
            return (
              a.pressure + ((b.pressure - a.pressure) * (t - a.t)) / (b.t - a.t)
            );
          }
        }
        return null;
      };
      const measured = this.samples.some((s) => Number.isFinite(s.flow));
      const flowAt = (t: number): number => {
        // what has happened: the measured flow (the model's flow without a
        // scale, as the prediction ahead)
        if (t <= _now && measured) {
          let f = 0;
          for (const s of this.samples) {
            if (s.t > t) break;
            if (Number.isFinite(s.flow)) f = s.flow;
          }
          return f;
        }
        let f = 0;
        for (const c of _curve) {
          if (c.t > t) break;
          f = c.flow;
        }
        return f;
      };
      const t0 = run[0].t;
      const t1 = run[run.length - 1].t;
      for (let t = t0; t <= t1 + 1e-6; t += 0.25) {
        const tt = Math.min(t, t1);
        const sp = setpoint(tt);
        const near = run.reduce((m, p) => (p.t <= tt ? p : m), run[0]);
        out.push({
          ...near,
          t: tt,
          pressure:
            sp === null
              ? null
              : round2(decentSoftPressure(sp, flowAt(tt), soft)),
        });
      }
      i = j + 1;
    }
    return out;
  }

  /** How to dial in this profile (built-in profiles only). */
  public get dialInGuide(): IDecentDialInGuide | undefined {
    if (this.guideFor !== this.profile) {
      this.guideFor = this.profile;
      this.guide = decentDialInGuide(this.profile);
    }
    return this.guide;
  }
  private guideFor: IDecentProfile | undefined;
  private guide: IDecentDialInGuide | undefined;

  /** True once the shot has started (until reset). */
  public isStarted(): boolean {
    return this.tracker.isStarted();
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
  /**
   * The shot's clock started before the water went in: the pressure stayed
   * at rest for its first second. Otherwise (the paddle opened before
   * start, the clock started on a pressure rise) the fill measured is only
   * the part after the start – far too little.
   */
  private startedDry(): boolean {
    const early = this.rawPressure.filter((x) => x.t <= 1);
    return early.length >= 2 && early.every((x) => x.pressure <= 0.15);
  }

  public pause(): { fillVolume?: number } {
    this.stopLoop();
    if (!this.tracker.isStarted()) {
      return {};
    }
    this.tick();
    // stopped before the last drops were in: read the shot as it is
    if (this.state.finished) {
      this.readAdvice();
    }
    // a calibration run has no coffee: its fill is not a shot's; nor is a
    // shot whose clock started with the water already going in
    const fill =
      this.simulate || this.profile.calibration || !this.startedDry()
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
    this.firstStepIndex = -1;
    this.lastFinished = false;
    this.finishedAt = undefined;
    this.settledAt = undefined;
    this.lowSince = undefined;
    this.adviceRead = false;
    this.lastTickT = undefined;
    this.cuedStep = -1;
    this.closeCued = -1;
    this.holdCued = -1;
    this.limitFirstTaken = -1;
    this.pourBase = undefined;
    this.pourCand = undefined;
    this.pourDingAt = -Infinity;
    this.firstDropsSeen = false;
    this.firstDropsAt = undefined;
    this.events = [];
    this.lastScreen = '';
    this.lastEventStep = -1;
    this.samples = [];
    this.weightSeen = 0;
    this.rawPressure = [];
    this.advice = '';
    this.shotNotes = [];
    this.chartEnd = undefined;
    this.displayBoundaries.clear();
    this.clearLive();
    this.ideal = [];
    this.publish(this.tracker.getState(0));
    this.refreshTraces(0);
    this.options.onTracesUpdated?.();
  }

  public skipStep() {
    const t = this.elapsed();
    this.publish(this.tracker.skipStep(t));
    // the person moved on themselves: no ding for this step
    this.cuedStep = this.state.stepIndex;
    this.afterStateChange(t, true);
  }

  /**
   * What the stop of this finished real shot says about the person and the
   * machine (decentLearnStop): only a shot that stopped at the stop weight,
   * with a scale, not simulated or replayed.
   */
  /**
   * The first hold before the drops (pre-infusion), with the pressure sensor:
   * was the paddle position given (`_told`, else the one the app gives now)
   * right? Too open (+1) if the pressure ran well past the target, too
   * closed (−1) if it sagged well under it – in the 2 s after the person
   * moved it; else right (0). `extreme`: the highest (or, too closed, the
   * lowest) pressure then.
   */
  public holdOutcome(_told?: number):
    | {
        step: number;
        target: number;
        told: number;
        outcome: -1 | 0 | 1;
        extreme: number;
      }
    | undefined {
    if (
      this.simulate ||
      this.profile.calibration ||
      !this.isManual ||
      this.rawPressure.length < 5
    ) {
      return undefined;
    }
    const aims = this.aims;
    const phases = this.phases;
    const firstDrops = this.firstDropsSeen ? this.firstDropsAt : Infinity;
    for (let h = 0; h < this.profile.steps.length; h++) {
      if (!decentIsHoldStep(this.profile, phases, aims, h)) continue;
      const start = this.samples.find((x) => x.step === h)?.t;
      if (start === undefined || start >= firstDrops) continue;
      // its close-down was cued: the opening only set how fast it climbed
      if (this.holdCued === h) return undefined;
      const target = this.profile.steps[h].pressure;
      const told = _told ?? decentHoldPosition(this.machine, target);
      // from when the paddle moved and the flow followed, for 2 s (before
      // the drops, and before the step moved on)
      const end = this.samples.find((x) => x.t > start && x.step !== h)?.t;
      const from =
        start +
        Math.max(0, this.machine.actuationDelay) +
        DecentShotModel.flowCutLag(this.machine);
      const to = Math.min(from + 2, firstDrops, end ?? Infinity);
      const win = this.rawPressure.filter((x) => x.t >= from && x.t <= to);
      if (win.length < 3) return undefined;
      const peak = Math.max(...win.map((x) => x.pressure));
      const low = Math.min(...win.map((x) => x.pressure));
      const first = win[0].pressure;
      const last = win[win.length - 1].pressure;
      if (peak > target + 0.7) {
        return { step: h, target, told, outcome: 1, extreme: peak };
      }
      if (last < target - 0.7 && last < first) {
        return { step: h, target, told, outcome: -1, extreme: low };
      }
      return { step: h, target, told, outcome: 0, extreme: peak };
    }
    return undefined;
  }

  /**
   * A real shot (not replayed): the pre-infusion hold's position that would
   * have been right, for next time (decentHoldPosition) – and what was
   * given and how it went, for the history in the settings.
   */
  public learnHold():
    | { preHoldPos: number[]; preHoldTold: number[]; preHoldOutcome: number[] }
    | undefined {
    if (this.replayT !== undefined) return undefined;
    const o = this.holdOutcome();
    if (!o) return undefined;
    return {
      preHoldPos: [decentQuarter(o.told - 0.25 * o.outcome)],
      preHoldTold: [o.told],
      preHoldOutcome: [o.outcome],
    };
  }

  /**
   * What the stop of this finished real shot says about the person and the
   * machine (decentLearnStop): only a shot that stopped at the stop weight,
   * with a scale, not simulated or replayed.
   */
  public learnStop(): IDecentStopLearning | undefined {
    if (
      this.simulate ||
      this.replayT !== undefined ||
      !this.tracker.isFinished() ||
      this.state.finishReason !== 'target_weight' ||
      this.finishedAt === undefined
    ) {
      return undefined;
    }
    const pts = this.samples
      .filter((x) => Number.isFinite(x.weight))
      .map((x) => ({ t: x.t, weight: x.weight }));
    return decentLearnStop(pts, this.finishedAt, this.pressureSamples());
  }

  private pressureSamples() {
    if (this.rawPressure.length) {
      return this.rawPressure.slice();
    }
    return this.samples
      .filter((x) => Number.isFinite(x.pressure))
      .map((x) => ({ t: x.t, pressure: x.pressure }));
  }

  /**
   * A finished calibration run (a real one): each opening and closing of the
   * paddle as the app cued it, fitted (decentLearnCalibration).
   */
  public learnCalibration(): IDecentCalibrationResult | undefined {
    const kind = this.profile.calibration;
    if (
      !kind ||
      this.simulate ||
      this.replayT !== undefined ||
      !this.tracker.isFinished()
    ) {
      return undefined;
    }
    return this.measureCalibration();
  }

  /** The calibration run's measurements (also for a replayed one: shown). */
  private measureCalibration(): IDecentCalibrationResult | undefined {
    const kind = this.profile.calibration;
    if (!kind || this.simulate) {
      return undefined;
    }
    return decentLearnCalibration(
      kind,
      decentCalibrationSteps(this.profile, this.samples),
      this.samples
        .filter((x) => Number.isFinite(x.weight))
        .map((x) => ({ t: x.t, weight: x.weight })),
      this.pressureSamples(),
      // the water run's flow and reaction time, for the blind basket's fill
      {
        delay: this.machine.actuationDelay,
        maxFlow: this.machine.maxFlow,
        // the puck run: the free flows and the pump's pressure
        positions: this.machine.positions,
        maxPressure: this.machine.maxPressure,
      },
    );
  }

  /** shot time while a saved shot is replayed (replay()) */
  private replayT: number = undefined;

  /**
   * A saved shot (brew details): run its recorded readings through the
   * profile, so the plan and the exits are drawn as the shot actually ran –
   * as at the end of the live shot. No cues, no callbacks; the recorded
   * lines are the brew's own (the replayed live lines are cleared).
   */
  public replay(
    _samples: {
      t: number;
      weight?: number;
      flow?: number;
      pressure?: number;
    }[],
    _keepLiveLines = false,
  ) {
    const samples = (_samples ?? [])
      .filter((s) => Number.isFinite(s.t) && s.t >= 0)
      .sort((a, b) => a.t - b.t);
    if (this.simulate || samples.length < 2) {
      return;
    }
    this.tracker.setSensorAvailability({
      pressure: samples.some((s) => Number.isFinite(s.pressure)),
      flow: samples.some((s) => Number.isFinite(s.flow)),
      weight: samples.some((s) => Number.isFinite(s.weight)),
    });
    const options = this.options as IDecentLiveSessionOptions;
    const saved = {
      onCue: options.onCue,
      onFirstDrops: options.onFirstDrops,
      onSettled: options.onSettled,
      onStepChange: options.onStepChange,
      onTracesUpdated: options.onTracesUpdated,
    };
    options.onCue = undefined;
    options.onFirstDrops = undefined;
    options.onSettled = undefined;
    options.onStepChange = undefined;
    options.onTracesUpdated = undefined;
    try {
      this.replayT = 0;
      this.start();
      this.stopLoop();
      const step = 0.1;
      const last = samples[samples.length - 1].t;
      const end = last + this.afterFinishSeconds() + 1;
      let i = 0;
      for (let t = step; t <= end; t = Math.round((t + step) * 1000) / 1000) {
        this.replayT = t;
        const latest: { weight?: number; flow?: number; pressure?: number } =
          {};
        while (i < samples.length && samples[i].t <= t) {
          const s = samples[i++];
          if (Number.isFinite(s.weight)) latest.weight = s.weight;
          if (Number.isFinite(s.flow)) latest.flow = s.flow;
          if (Number.isFinite(s.pressure)) latest.pressure = s.pressure;
        }
        this.latest = latest;
        this.tick();
        if (t > last && this.settledAt !== undefined) {
          break;
        }
      }
      this.stopLoop();
      // the brew draws its own recorded lines: keep these hidden, for the
      // crosshair's readings only
      // (editing a brew: no recorded lines of its own – keep ours)
      if (!_keepLiveLines) {
        for (const k of ['livePressure', 'liveFlow', 'liveWeight'] as const) {
          this.traces[k].visible = false;
        }
      }
      // the time axis as the shot ran, not as first predicted
      this.chartEnd = undefined;
      this.refreshTraces(this.replayT);
    } finally {
      this.replayT = undefined;
      Object.assign(options, saved);
    }
  }

  public destroy() {
    this.stopLoop();
    clearTimeout(this.highlightTimer);
    this.stateChanged.complete();
  }

  /** Rebuild the plotly arrays in place (plotly keeps references to them). */
  public refreshTraces(_t: number) {
    const dayStart = DecentProfileLiveSession.dayStart();
    const started = this.tracker.isStarted();
    const finished = this.tracker.isFinished();
    const prediction = finished
      ? { points: [], events: [], curve: [] }
      : this.tracker.getPrediction(_t);
    this.lastPrediction = prediction;
    const smoothed = this.smoothPrediction(prediction, _t);
    // once the shot is over, "now" stays at its end: the brew timer may keep
    // running, but the chart should not stretch with it
    const now = !started ? 0 : finished ? this.shotEnd(_t) : _t;

    this.updateIdeal(smoothed.curve || [], now, _t);
    this.drawIdeal(now, dayStart, finished);

    const history = this.tracker.history;
    const all = finished ? history : history.concat(smoothed.points);
    assign(
      this.traces.pressureLimit,
      DecentProfileGraph.toXY(all, 'pressureLimit', dayStart),
    );
    assign(
      this.traces.flowLimit,
      DecentProfileGraph.toXY(all, 'flowLimitDrawn', dayStart),
    );
    // one segment per step: a target that jumps between steps is not joined
    // by a vertical line
    const aimed = this.softAim(
      this.aimPoints(all),
      smoothed.curve || [],
      started ? now : 0,
    );
    const byStep = splitByPhase(aimed, this.phaseOfStep);
    // the limit in charge: the step's own target becomes a thin line, like a
    // limit (the limit becomes the thick one, drawAim)
    const g = this.governed;
    if (g !== undefined && !finished) {
      const pump = this.profile.steps[g]?.pump;
      const own = byStep.filter((q) => q.step === g);
      const key = pump === 'flow' ? 'flow' : 'pressure';
      const thin =
        pump === 'flow' ? this.traces.flowLimit : this.traces.pressureLimit;
      const base = DecentProfileGraph.toXY(
        all,
        pump === 'flow' ? 'flowLimitDrawn' : 'pressureLimit',
        dayStart,
      );
      const add = DecentProfileGraph.toXY(own, key, dayStart);
      assign(
        thin,
        add.x.length
          ? {
              x: [...base.x, add.x[0], ...add.x],
              y: [...base.y, null, ...add.y],
            }
          : base,
      );
    }
    const plan =
      g !== undefined && !finished
        ? byStep.map((q) =>
            q.step !== g
              ? q
              : this.profile.steps[g]?.pump === 'flow'
                ? { ...q, flow: null }
                : { ...q, pressure: null },
          )
        : byStep;
    assign(
      this.traces.pressureTarget,
      DecentProfileGraph.toXY(plan, 'pressure', dayStart),
    );
    assign(
      this.traces.flowTarget,
      DecentProfileGraph.toXY(plan, 'flow', dayStart),
    );
    this.drawAim(byStep, dayStart, now, started && !finished);
    this.drawExitMarks(smoothed, _t, dayStart);
    // the lines as drawn (aims in place of the steps' own targets)
    this.drawHighlight(aimed, dayStart);
    const end =
      smoothed.curve?.length > 0
        ? smoothed.curve[smoothed.curve.length - 1].t
        : (smoothed.finishAt ?? now);
    // once finished: up to the last measured sample (the lines go on after
    // the ding until the last drops are in)
    // (any measured line: a scale-only shot has no pressure line)
    let lastLive = 0;
    for (const k of ['livePressure', 'liveFlow', 'liveWeight'] as const) {
      const xs = this.traces[k].x;
      if (xs.length) {
        lastLive = Math.max(
          lastLive,
          (xs[xs.length - 1].getTime() - dayStart) / 1000,
        );
      }
    }
    this.displayEnd = Math.max(end, now, finished ? lastLive : 0);
    // the chart's time axis: during a shot it only grows – the prediction
    // wobbles from tick to tick, and the axis should not – and at the
    // finish it stays, so the end of the shot isn't cut off. A new shot or
    // a reset starts it afresh.
    this.chartEnd = started
      ? Math.max(this.chartEnd ?? 0, this.displayEnd)
      : this.displayEnd;
    this.drawLabels(aimed, dayStart, now);
    const tw = this.targetWeight;
    assign(
      this.traces.targetWeight,
      tw > 0
        ? {
            x: [new Date(dayStart), new Date(dayStart + 3600 * 1000)],
            y: [tw, tw],
          }
        : { x: [], y: [] },
    );
    assign(
      this.traces.nowCursor,
      started && !finished
        ? {
            x: [
              new Date(dayStart + now * 1000),
              new Date(dayStart + now * 1000),
            ],
            y: [0, this.pressureAxisMax],
          }
        : { x: [], y: [] },
    );
    this.lastTraceRefresh = _t;
  }

  /**
   * Briefly highlight the lines behind an instruction the person tapped:
   * the step's target and limit ('action'), the ways it ends ('exits'),
   * or the stop weight ('stop').
   */
  public highlight(_h: IDecentHighlight) {
    this.highlightReq = _h;
    clearTimeout(this.highlightTimer);
    this.redrawNow();
    this.highlightTimer = setTimeout(() => {
      this.highlightReq = undefined;
      this.redrawNow();
    }, HIGHLIGHT_MS);
  }

  private redrawNow() {
    this.refresh();
    this.options.onTracesUpdated?.();
  }

  /**
   * Rebuild the traces for now, without telling the chart (for a caller
   * that redraws it itself, e.g. after resizing it).
   */
  public refresh() {
    this.refreshTraces(this.tracker.isStarted() ? this.elapsed() : 0);
  }

  private drawHighlight(_points: IDecentTargetPoint[], _dayStart: number) {
    const empty = () => ({ x: [] as Date[], y: [] as (number | null)[] });
    const pressure = empty();
    const flow = empty();
    const weight = empty();
    const h = this.highlightReq;
    if (h) {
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
      if (h.what === 'stop') {
        const tw = this.targetWeight;
        if (tw > 0) {
          seg(weight, 0, Math.max(this.displayEnd ?? 60, 60), tw);
        }
      } else if (h.step !== undefined) {
        // the whole hand phase the step is in: the chart draws phases, and a
        // phase's first step may be a hidden one (e.g. a 2 s temperature
        // boost) whose own target isn't drawn
        const ph = this.phases[this.phaseOfStep[h.step]];
        const steps = new Set(ph ? ph.steps : [h.step]);
        const lastIndex = ph ? ph.steps[ph.steps.length - 1] : h.step;
        const pts = _points.filter((p) => steps.has(p.step));
        // how the phase ends: its last step's exits
        const step = this.profile.steps[lastIndex];
        if (step && pts.length > 0) {
          const from = pts[0].t;
          const to = Math.max(pts[pts.length - 1].t, from + 1);
          if (h.what === 'action' || h.what === 'all') {
            const add = (
              into: { x: Date[]; y: (number | null)[] },
              key: 'pressure' | 'flow' | 'pressureLimit' | 'flowLimitDrawn',
            ) => {
              const xy = DecentProfileGraph.toXY(pts, key, _dayStart);
              if (xy.x.length === 1) {
                // a single point: draw it across the step
                seg(into, from, to, xy.y[0]);
                return;
              }
              into.x.push(...xy.x, xy.x[xy.x.length - 1]);
              into.y.push(...xy.y, null);
            };
            add(pressure, 'pressure');
            add(pressure, 'pressureLimit');
            add(flow, 'flow');
            add(flow, 'flowLimitDrawn');
          }
          if (h.what === 'exits' || h.what === 'all') {
            // an exit drawn as the target ("fill to 4 bar") is lit already
            if (this.aims[lastIndex]?.exitIsTarget) {
              // nothing more
            } else if (step.exit?.type === 'pressure') {
              seg(pressure, from, to, step.exit.value);
            } else if (step.exit?.type === 'flow') {
              seg(flow, from, to, step.exit.value);
            }
            if (step.weight > 0) {
              seg(weight, from, to, step.weight);
            }
            const lastRunnable = [...this.profile.steps]
              .reverse()
              .find((s) => s.seconds > 0);
            if (step === lastRunnable && this.targetWeight > 0) {
              seg(weight, from, to, this.targetWeight);
            }
          }
        }
      }
    }
    assign(this.traces.hlPressure, pressure);
    assign(this.traces.hlFlow, flow);
    assign(this.traces.hlWeight, weight);
  }

  /**
   * Small value labels, just ahead of "now", for the lines that matter: the
   * current step's (before the shot: the first step's) target, limit and
   * exits – plus a tapped step's. Like Brewmeo's value tags: a number in the
   * line's colour, nothing else.
   */
  /** Index of the step whose target the person should aim for now. */
  private aimStep(): number {
    if (this.tracker.isFinished() || this.options.showLabels === false) {
      return -1;
    }
    if (!this.tracker.isStarted()) {
      return this.profile.steps.findIndex((s) => s.seconds > 0);
    }
    // a fill by hand that has handed over: aim for what comes next
    if (this.state.aheadStep !== undefined) return this.state.aheadStep;
    return this.state.stepIndex;
  }
  /** Steps of the phase the person should aim for now. */
  private aimSteps(): Set<number> {
    const i = this.aimStep();
    if (i < 0) return new Set();
    const ph = this.phases[this.phaseOfStep[i]];
    return new Set(ph ? ph.steps : [i]);
  }

  /** The current step's target, drawn strong, with a ring at "now". */
  private drawAim(
    _points: IDecentTargetPoint[],
    _dayStart: number,
    _now: number,
    _running: boolean,
  ) {
    const set = this.aimSteps();
    const pts = this.asGoverned(_points.filter((p) => set.has(p.step)));
    assign(
      this.traces.aimPressure,
      DecentProfileGraph.toXY(pts, 'pressure', _dayStart),
    );
    assign(
      this.traces.aimFlow,
      DecentProfileGraph.toXY(pts, 'flow', _dayStart),
    );
    const at = (key: 'pressure' | 'flow') => {
      if (!_running || pts.length === 0) {
        return { x: [], y: [] };
      }
      let best: IDecentTargetPoint | undefined;
      let seen = false;
      for (const p of pts) {
        if (p.t <= _now + 0.05) {
          seen = true;
          best = p[key] !== null && p[key] !== undefined ? p : undefined;
        }
      }
      // nothing to aim at yet (e.g. flow before the first drops): no ring
      best =
        best ??
        (seen
          ? undefined
          : pts.find((p) => p[key] !== null && p[key] !== undefined));
      return best
        ? { x: [new Date(_dayStart + _now * 1000)], y: [best[key]] }
        : { x: [], y: [] };
    };
    assign(this.traces.aimDotPressure, at('pressure'));
    const flowDot = at('flow');
    const toTop = this.axisRanges().pressure / this.axisRanges().flow;
    assign(this.traces.aimDotFlow, {
      x: flowDot.x,
      y: flowDot.y.map((v) => (v === null ? null : v * toTop)),
    });
    // the ring takes the live line's colour (the chart may recolour lines)
    for (const [dot, line] of [
      ['aimDotPressure', 'livePressure'],
      ['aimDotFlow', 'liveFlow'],
    ] as const) {
      const marker = this.traces[dot].marker;
      if (marker) {
        marker.line.color = this.traces[line].line.color;
      }
    }
  }

  private drawLabels(
    _points: IDecentTargetPoint[],
    _dayStart: number,
    _now: number,
  ) {
    const out: Record<
      'pressure' | 'flow' | 'weight',
      {
        x: Date[];
        y: (number | null)[];
        text: string[];
        size: number[];
        pos: string[];
        t: number[];
        strong: boolean[];
      }
    > = {
      pressure: {
        x: [],
        y: [],
        text: [],
        size: [],
        pos: [],
        t: [],
        strong: [],
      },
      flow: { x: [], y: [], text: [], size: [], pos: [], t: [], strong: [] },
      weight: { x: [], y: [], text: [], size: [], pos: [], t: [], strong: [] },
    };
    const aimSet = this.aimSteps();
    const ranges = this.axisRanges();
    const label =
      this.options.labelText ??
      ((_kind: DecentLabelKind, _value: string) =>
        _kind === 'limit'
          ? 'max ' + _value
          : _kind === 'exit'
            ? 'next at ' + _value
            : 'target ' + _value);
    const steps = new Set<number>();
    if (!this.tracker.isFinished() && this.options.showLabels !== false) {
      steps.add(this.aimStep());
    }
    // the finished shot (also a replayed one): every step that ran, to
    // look back at
    if (this.tracker.isFinished() && this.tracker.isStarted()) {
      for (const x of this.samples) {
        if (x.step >= 0) steps.add(x.step);
      }
    }
    if (this.highlightReq?.step !== undefined) {
      steps.add(this.highlightReq.step);
    }
    const put = (
      axis: 'pressure' | 'flow' | 'weight',
      t: number,
      value: number,
      text: string,
      strong = false,
    ) => {
      // Labels sit right of their point, a fixed number of pixels away –
      // the same distance on screen for a 30 s or a 60 s shot, on a phone
      // or a tablet (the current target's clears the ring at "now"). One
      // that would run past the right edge of the axis is moved left by
      // just the overflow: about 7.6 px per character at 13 px bold, 5.9 px
      // at 10 px. Without a drawn axis (previews) the plot is taken to be
      // a phone's, 330 px wide, ending at the shot's end.
      const end = this.drawnAxis?.end ?? this.displayEnd ?? 0;
      const secondsPerPx = end / (this.drawnAxis?.plotPx ?? 330);
      const width = text.length * (strong ? 7.6 : 5.9) * secondsPerPx;
      const gap = (strong ? 6.6 : 1.65) * secondsPerPx;
      const x = Math.max(0, Math.min(t + gap, end - width));
      out[axis].x.push(new Date(_dayStart + x * 1000));
      // the current target's bold label is lifted (4 % of the axis) so it
      // clears the thick target line and, when it is moved left near the
      // end of the shot, the ring at "now" – descenders included
      out[axis].y.push(strong ? value + ranges[axis] * 0.04 : value);
      out[axis].text.push(strong ? '<b>' + text + '</b>' : text);
      out[axis].size.push(strong ? 13 : 10);
      out[axis].pos.push('top right');
      out[axis].t.push(t);
      out[axis].strong.push(strong);
    };
    const lastOf = (
      pts: IDecentTargetPoint[],
      key: 'pressure' | 'flow' | 'pressureLimit' | 'flowLimitDrawn',
    ): number | undefined => {
      for (let i = pts.length - 1; i >= 0; i--) {
        const v = pts[i][key];
        if (v !== null && v !== undefined && Number.isFinite(v)) {
          return v;
        }
      }
      return undefined;
    };
    const valueAt = (
      pts: IDecentTargetPoint[],
      key: 'pressure' | 'flow',
      t: number,
    ): number | undefined => {
      let prev: IDecentTargetPoint | undefined;
      for (const q of pts) {
        const v = q[key];
        if (v === null || v === undefined || !Number.isFinite(v)) {
          continue;
        }
        if (q.t >= t) {
          const pv = prev?.[key];
          if (!prev || pv === null || pv === undefined || q.t <= prev.t) {
            return v;
          }
          return pv + ((v - pv) * (t - prev.t)) / (q.t - prev.t);
        }
        prev = q;
      }
      return prev ? (prev[key] ?? undefined) : undefined;
    };
    // a ramp: the target now and where it is heading, as the instruction
    // says ("Raise the flow gradually towards 3.5 g/s" – "target 2.9 → 3.5")
    const ramp = (
      _now: number,
      _to: number | undefined,
      _step: IDecentStep,
    ): string =>
      _step.transition === 'smooth' &&
      _to !== undefined &&
      Math.abs(_to - _now) >= 0.05
        ? fmt1(_now) + '→' + fmt1(_to)
        : fmt1(_now);
    for (const index of steps) {
      const step = this.profile.steps[index];
      const pts = _points.filter((p) => p.step === index);
      if (!step || pts.length === 0) {
        continue;
      }
      // at "now" (or where an upcoming step starts) – where the ring is –
      // so the label sits in the open area ahead; put() moves it a fixed
      // share of the chart width to the right. The value is read there too
      // (a ramp's value now, not where it ends), so it agrees with the
      // readout and sits the same height above its ring for every target.
      // the finished shot: at the start of each step (not all at the end)
      const end = this.tracker.isFinished()
        ? pts[0].t
        : Math.max(pts[0].t, _now);
      const at = end;
      const p = valueAt(pts, 'pressure', at) ?? lastOf(pts, 'pressure');
      const f = valueAt(pts, 'flow', at) ?? lastOf(pts, 'flow');
      // the flow line may start later (at the first drops): label it there
      const flowFrom = pts.find(
        (q) => q.flow !== null && q.flow !== undefined,
      )?.t;
      const fEnd = flowFrom !== undefined ? Math.max(end, flowFrom) : end;
      // the limit in charge: it is the target to watch, the step's own
      // target a quiet note
      const by =
        this.governed === index && !this.tracker.isFinished()
          ? step.pump
          : undefined;
      const pl = lastOf(pts, 'pressureLimit');
      const fl = lastOf(pts, 'flowLimitDrawn');
      if (by === 'flow' && pl !== undefined) {
        put('pressure', end, pl, label('target', fmt1(pl) + ' bar'), true);
        if (f !== undefined && f <= 6) {
          put('flow', fEnd, f, label('limit', fmt1(f) + ' g/s'));
        }
      }
      if (by === 'pressure' && fl !== undefined) {
        put('flow', end, fl, label('target', fmt1(fl) + ' g/s'), true);
        if (p !== undefined) {
          put('pressure', end, p, label('limit', fmt1(p) + ' bar'));
        }
      }
      if (!by && p !== undefined) {
        put(
          'pressure',
          end,
          p,
          label(
            'target',
            ramp(
              p,
              step.pump === 'pressure' ? step.pressure : undefined,
              step,
            ) + ' bar',
          ),
          aimSet.has(index),
        );
      }
      if (!by && f !== undefined && f <= 6) {
        put(
          'flow',
          fEnd,
          f,
          label(
            'target',
            ramp(f, step.pump === 'flow' ? step.flow : undefined, step) +
              ' g/s',
          ),
          aimSet.has(index),
        );
      }
      if (!by && pl !== undefined) {
        put('pressure', end, pl, label('limit', fmt1(pl) + ' bar'));
      }
      if (!by && fl !== undefined) {
        put('flow', end, fl, label('limit', fmt1(fl) + ' g/s'));
      }
      const exitAt = end;
      if (step.exit?.type === 'pressure' && !this.aims[index]?.exitIsTarget) {
        put(
          'pressure',
          exitAt,
          step.exit.value,
          label('exit', fmt1(step.exit.value) + ' bar'),
        );
      } else if (step.exit?.type === 'flow') {
        put(
          'flow',
          exitAt,
          step.exit.value,
          label('exit', fmt1(step.exit.value) + ' g/s'),
        );
      }
      if (step.weight > 0) {
        put(
          'weight',
          exitAt,
          step.weight,
          label('exit', fmt1(step.weight) + ' g'),
        );
      }
    }
    for (const [axis, key] of [
      ['pressure', 'labelPressure'],
      ['flow', 'labelFlow'],
      ['weight', 'labelWeight'],
    ] as const) {
      // a faint label that would sit on the bold target label goes under its line
      const span = Math.max(10, this.displayEnd ?? 30);
      out[axis].pos = out[axis].pos.map((pos, i) => {
        if (out[axis].strong[i]) return pos;
        const fy = (out[axis].y[i] ?? 0) / ranges[axis];
        for (const other of ['pressure', 'flow', 'weight'] as const) {
          for (let j = 0; j < out[other].y.length; j++) {
            if (!out[other].strong[j]) continue;
            const gy = (out[other].y[j] ?? 0) / ranges[other];
            if (
              Math.abs(fy - gy) < 0.1 &&
              Math.abs(out[axis].t[i] - out[other].t[j]) < span * 0.35
            ) {
              out[axis].text[i] = '';
              return pos;
            }
          }
        }
        return pos;
      });
      const tr = this.traces[key];
      // drawn on the pressure axis (the top layer): scale to it
      const scale = ranges.pressure / ranges[axis];
      assign(tr, {
        ...out[axis],
        y: out[axis].y.map((v) => (v === null ? null : v * scale)),
      });
      tr.text.length = 0;
      tr.text.push(...out[axis].text);
      tr.textfont = { ...tr.textfont, size: out[axis].size.slice() };
      // right of their point (moved left by any overflow, see put)
      tr.textposition = out[axis].pos.slice();
    }
  }

  /** When the shot ended (last recorded point), or `_t` if unknown. */
  public shotEnd(_t: number): number {
    const history = this.tracker.history;
    const last = history.length ? history[history.length - 1].t : undefined;
    const lastEvent = this.tracker.transitions.length
      ? this.tracker.transitions[this.tracker.transitions.length - 1].t
      : undefined;
    const end = Math.max(last ?? -Infinity, lastEvent ?? -Infinity);
    return Number.isFinite(end) ? Math.min(end, _t) : _t;
  }

  /** Seconds of the running shot, 0 before it starts, its end after. */
  public shotSeconds(_elapsed: number): number {
    if (!this.tracker.isStarted()) {
      return 0;
    }
    return this.tracker.isFinished() ? this.shotEnd(_elapsed) : _elapsed;
  }

  /** Pressure axis maximum, so the "now" bar can span the chart. */
  public setPressureAxisMax(_max: number) {
    this.pressureAxisMax = _max;
  }

  /**
   * Blend the newest expected curve into the drawn one. Every grid point
   * moves towards its new value with DISPLAY_SMOOTHING_SECONDS, so when the
   * expectation changes the faint lines bend over instead of jumping. The
   * first point is pinned to what is measured right now, so measured and
   * expected lines always join.
   */
  private updateIdeal(_curve: IDecentCurvePoint[], _now: number, _t: number) {
    const started = this.tracker.isStarted();
    const dt =
      this.lastTraceRefresh >= 0 ? Math.max(0, _t - this.lastTraceRefresh) : 0;
    const alpha =
      !started || this.ideal.length === 0
        ? 1
        : 1 - Math.exp(-dt / DISPLAY_SMOOTHING_SECONDS);
    if (_curve.length === 0) {
      return;
    }
    const first = Math.ceil(_now / IDEAL_DT - 1e-9);
    const last = Math.floor(_curve[_curve.length - 1].t / IDEAL_DT + 1e-9);
    const fresh = sampleCurve(_curve, first, last, IDEAL_DT);
    // gentle onsets: first drops and pressure build-up are not instant
    smoothSeries(fresh, 'flow', 0.8, IDEAL_DT);
    smoothSeries(fresh, 'pressure', 0.35, IDEAL_DT);
    const next: { pressure: number; flow: number; weight: number }[] = [];
    for (let i = 0; i <= last; i++) {
      if (i < first) {
        next.push(this.ideal[i] ?? fresh[0]);
        continue;
      }
      const target = fresh[i - first];
      const old = this.ideal[i];
      next.push(
        old && alpha < 1
          ? {
              pressure: old.pressure + (target.pressure - old.pressure) * alpha,
              flow: old.flow + (target.flow - old.flow) * alpha,
              weight: old.weight + (target.weight - old.weight) * alpha,
            }
          : target,
      );
    }
    this.ideal = next;
    this.idealFrom = first;
  }

  private drawIdeal(_now: number, _dayStart: number, _finished: boolean) {
    const m: { pressure?: number; flow?: number; weight?: number } =
      this.tracker.isStarted()
        ? {
            ...this.state.measured,
            pressure: this.livePressure ?? this.state.measured.pressure,
          }
        : {};
    const sensors = {
      pressure: this.simulate || Number.isFinite(m.pressure),
      flow: this.simulate || Number.isFinite(m.flow),
      weight: this.simulate || Number.isFinite(m.weight),
    };
    for (const key of ['pressure', 'flow', 'weight'] as const) {
      const trace =
        this.traces[
          ('ideal' + key[0].toUpperCase() + key.slice(1)) as TraceKey
        ];
      const xy: { x: Date[]; y: (number | null)[] } = { x: [], y: [] };
      if (!_finished) {
        // Behind "now" the measured line has taken over. Without a sensor
        // for this quantity the expectation stays visible as the best guess.
        const from = sensors[key] ? this.idealFrom : 0;
        // it starts where the measured line ends (that can be a moment
        // before "now"), so the two fills meet with no gap between them
        const live =
          this.traces[
            ('live' + key[0].toUpperCase() + key.slice(1)) as TraceKey
          ];
        const liveEnd = live.x.length
          ? (live.x[live.x.length - 1].getTime() - _dayStart) / 1000
          : undefined;
        for (let i = from; i < this.ideal.length; i++) {
          const t = i * IDEAL_DT;
          let v = this.ideal[i][key];
          let at = Math.max(t, _now);
          if (i === this.idealFrom && sensors[key] && Number.isFinite(m[key])) {
            v = m[key];
            if (liveEnd !== undefined && liveEnd < at && liveEnd > at - 2) {
              at = liveEnd;
              v = live.y[live.y.length - 1] ?? v;
            }
          }
          xy.x.push(new Date(_dayStart + at * 1000));
          xy.y.push(Math.round(v * 100) / 100);
        }
      }
      assign(trace, xy);
    }
  }

  private clearLive() {
    this.livePressure = undefined;
    this.liveSmoothT = undefined;
    for (const k of ['livePressure', 'liveFlow', 'liveWeight'] as const) {
      this.traces[k].x.length = 0;
      this.traces[k].y.length = 0;
    }
  }

  /** Append the smoothed measurements to the live lines. */
  private recordLive(_t: number) {
    const m = { ...this.state.measured };
    this.samples.push({
      t: _t,
      step: this.state.stepIndex,
      shown: this.state.aheadStep ?? this.state.stepIndex,
      ...m,
    });
    // a touch more smoothing for drawing (the step rules use the raw-er value)
    if (Number.isFinite(m.pressure)) {
      const dt =
        this.liveSmoothT !== undefined ? Math.max(0, _t - this.liveSmoothT) : 0;
      const a = dt > 0 ? 1 - Math.exp(-dt / LIVE_PRESSURE_DRAW_TAU) : 1;
      this.livePressure =
        this.livePressure === undefined
          ? m.pressure
          : this.livePressure + (m.pressure - this.livePressure) * a;
      this.liveSmoothT = _t;
      m.pressure = this.livePressure;
    }
    const x = new Date(DecentProfileLiveSession.dayStart() + _t * 1000);
    const add = (key: TraceKey, v: number) => {
      if (!Number.isFinite(v)) {
        return;
      }
      const tr = this.traces[key];
      const lastX = tr.x.length ? tr.x[tr.x.length - 1].getTime() : -Infinity;
      if (x.getTime() - lastX < 50) {
        return;
      }
      tr.x.push(x);
      tr.y.push(Math.round(v * 100) / 100);
    };
    add('livePressure', m.pressure);
    add('liveFlow', m.flow);
    add('liveWeight', m.weight);
  }

  /**
   * The after-shot advice, once: from the final measurements – the cup's
   * weight after the last drops – with the shot's time up to the ding.
   */
  private readAdvice() {
    if (this.adviceRead || !this.state.started) {
      return;
    }
    this.adviceRead = true;
    if (this.profile.calibration) {
      // a calibration run: what it measured, in place of grind advice
      this.advice = this.simulate
        ? 'A simulated run measures nothing: connect the sensor and run it for real.'
        : decentCalibrationSummary(this.measureCalibration());
      return;
    }
    this.advice = decentDialInAdvice(this.profile, this.samples, {
      byWeight: this.state.finishReason === 'target_weight',
      endAt: this.finishedAt,
      manual: this.isManual,
    });
    this.shotNotes = this.readShotNotes();
  }

  /** The pre-infusion hold's outcome and the puck's measured resistance. */
  private readShotNotes(): string[] {
    const out: string[] = [];
    // a simulation measures nothing: its puck is made up
    if (this.simulate) return out;
    const names: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };
    const q = (_at: number) =>
      _at >= 1 ? 'fully open' : (names[_at] ?? String(_at)) + ' open';
    const f1 = (_v: number) => _v.toFixed(1);
    const o = this.holdOutcome(this.options.holdTold);
    if (o) {
      out.push(
        o.outcome > 0
          ? `Pre-infusion: the paddle at ${q(o.told)} was too open – the pressure ran to ${f1(o.extreme)} bar (target ${f1(o.target)}).`
          : o.outcome < 0
            ? `Pre-infusion: the paddle at ${q(o.told)} was too closed – the pressure sagged to ${f1(o.extreme)} bar (target ${f1(o.target)}).`
            : `Pre-infusion: the paddle at ${q(o.told)} held ${f1(o.target)} bar.`,
      );
    }
    const r = this.state.puckResistance;
    if (r > 0) {
      out.push(`Puck resistance at the end: ${f1(r)} bar per g/s.`);
    }
    return out;
  }

  // ---------------------------------------------------------------------------

  private tick() {
    if (Number.isFinite(this.latest?.weight)) {
      this.weightSeen = Math.max(this.weightSeen, this.latest.weight);
    }
    const t = this.elapsed();
    let sample = this.latest;
    this.latest = {};
    if (this.simulate) {
      sample = this.simulateSensors(t);
    }
    const state = this.tracker.update(t, sample);
    this.publish(state);
    // the lines go on for a little after the double ding, then stop
    const wasSettled = this.settledAt !== undefined;
    this.updateSettled(t, state);
    const settled = this.settledAt !== undefined;
    // the lines go on after the double ding until the last drops are in
    if (state.started && !wasSettled) {
      if (Number.isFinite(sample.pressure)) {
        this.rawPressure.push({ t: t, pressure: sample.pressure });
      }
      this.recordLive(t);
      if (!this.firstDropsSeen && (state.measured.weight ?? 0) >= 0.5) {
        this.firstDropsSeen = true;
        this.firstDropsAt = t;
        this.options.onFirstDrops?.();
      }
    }
    const stepChanged =
      state.stepIndex !== this.lastStepIndex ||
      state.finished !== this.lastFinished;
    this.afterStateChange(t, stepChanged);
    if (settled && !wasSettled) {
      // the time axis ends with the shot (it only grew while it ran)
      this.chartEnd = undefined;
      this.refreshTraces(t);
      this.options.onTracesUpdated?.();
      this.readAdvice();
      this.options.onSettled?.();
    }
    this.maybeCue(state);
    this.lastTickT = t;
  }

  private afterStateChange(_t: number, _stepChanged: boolean) {
    const state = this.state;
    if (_stepChanged) {
      this.lastStepIndex = state.stepIndex;
      this.lastFinished = state.finished;
      if (state.finished && state.started) {
        this.finishedAt = _t;
      }
      this.options.onStepChange?.(state);
      if (state.started && this.firstStepIndex < 0) {
        this.firstStepIndex = state.stepIndex;
      }
      const of = this.phaseOfStep;
      const phaseChanged = of[state.stepIndex] !== of[this.lastPhaseStep ?? -1];
      this.lastPhaseStep = state.stepIndex;
      if (state.started && this.isManual && (phaseChanged || state.finished)) {
        this.options.onCue?.(
          state.finished
            ? { kind: 'finished' }
            : {
                kind: 'now',
                stepName: state.step?.name,
                stepIndex: state.stepIndex,
                unannounced:
                  of[state.stepIndex] !== of[this.firstStepIndex] &&
                  this.cuedStep !== this.phases[of[state.stepIndex]]?.steps[0],
              },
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
    // a calibration measures the reaction to the ding itself: no warning
    if (this.profile.calibration) {
      return;
    }
    // a fill that waits for a pressure, by hand, is two moves: open at the
    // fill position, then – as the pressure starts to build – close down
    // and let it reach the exit. The second move is cued first; what comes
    // after the fill waits for it
    if (this.isClosingFill(_state.stepIndex)) {
      if (this.closeCued !== _state.stepIndex) {
        const eta = this.closeEta(_state);
        const lead =
          this.dingLeadSeconds + DecentShotModel.flowCutLag(this.machine);
        if (eta !== undefined && eta <= lead + 0.05) {
          this.closeCued = _state.stepIndex;
          this.logEvent({
            e: 'ding',
            step: _state.stepIndex,
            closing: true,
            eta: eta,
          });
          this.options.onCue?.({
            kind: 'upcoming',
            stepName: _state.step.name,
            stepIndex: _state.stepIndex,
            seconds: Math.round(eta),
          });
        }
        return;
      }
    }
    // a pressure held before the first drops: the paddle's opening only
    // sets how fast it climbs (nothing leaves the puck yet) – the move that
    // holds it is closing down as it nears the target, cued like the fill's
    const hold = this.aheadStep(_state) ?? _state.stepIndex;
    if (this.holdCued !== hold && this.isRisingHold(hold)) {
      const eta = this.holdCloseEta(hold);
      const lead =
        this.dingLeadSeconds + DecentShotModel.flowCutLag(this.machine);
      if (eta !== undefined && eta <= lead + 0.05) {
        this.holdCued = hold;
        this.logEvent({ e: 'ding', step: hold, closing: true, eta: eta });
        this.options.onCue?.({
          kind: 'upcoming',
          stepName: this.profile.steps[hold]?.name,
          stepIndex: hold,
          seconds: Math.round(eta),
        });
      }
    }
    const np = this.nextPhaseEta(_state);
    let eta = np?.eta;
    let lead = this.dingLeadSeconds;
    const next = np ? this.phases[np.phase].steps[0] : -1;
    // a step that ends as the pressure passes a value: the pressure can
    // climb faster than the model expects (a finer puck), so the measured
    // climb decides too; and the move is closing the paddle, so the flow's
    // lag in dropping is part of the lead
    const exit = _state.step?.exit;
    if (np && exit?.type === 'pressure' && exit.condition === 'over') {
      const live = this.livePressureEta(exit.value);
      if (live !== undefined) {
        eta = Math.min(eta, live);
      }
      // the pressure has started to build: the space above the puck is
      // full – the moment to close down, whatever the projection says. A
      // fill by hand has closed down already (its second move): the next
      // phase comes as the pressure reaches the exit
      if (!this.isClosingFill(_state.stepIndex)) {
        if (this.pressureRising()) {
          eta = Math.min(eta, 0.01);
        }
        lead += DecentShotModel.flowCutLag(this.machine);
      }
    }
    if (
      np &&
      eta <= lead + 0.05 &&
      eta > 0 &&
      this.cuedStep !== next &&
      _state.nextStep
    ) {
      this.cuedStep = next;
      // the ding means "move the paddle": none when the next phase keeps
      // the paddle where it is (¼ for 2.1 bar, then ¼ for 3 bar) – the
      // screen still moves on with it
      const moves = !this.samePosition(_state.stepIndex, next);
      this.logEvent({ e: moves ? 'ding' : 'quiet', step: next, eta: eta });
      if (moves) {
        this.options.onCue?.({
          kind: 'upcoming',
          stepName: _state.nextStep.name,
          stepIndex: _state.plan[1]?.step,
          seconds: Math.round(eta),
        });
      }
    }
    this.maybeCueReposition(_state);
  }

  /**
   * A pour by hand: its paddle position follows the puck's resistance (the
   * screen's text changes with it). A ding for the new position only when
   * it has held POUR_REPOSITION_HOLD s, at least POUR_REPOSITION_GAP s
   * after the last, and the shot isn't already on target the way the new
   * position would move it – more open with the flow short of its target
   * (or the pressure short of the limit in charge), less open with it over.
   * Someone already steering by the flow hears nothing.
   */
  private maybeCueReposition(_state: IDecentTrackerState) {
    const i = _state.stepIndex;
    const step = this.profile.steps[i];
    if (
      this.aheadStep(_state) !== undefined ||
      !step ||
      step.transition === 'smooth'
    ) {
      this.pourCand = undefined;
      return;
    }
    const at = decentPourPosition(this.machine, step, _state.puckResistance);
    if (at === undefined) {
      this.pourCand = undefined;
      return;
    }
    const t = this.elapsed();
    if (this.pourBase?.step !== i) {
      this.pourBase = { step: i, at: at };
      this.pourCand = undefined;
      return;
    }
    if (at === this.pourBase.at) {
      this.pourCand = undefined;
      return;
    }
    if (this.pourCand?.at !== at) {
      this.pourCand = { at: at, since: t };
      return;
    }
    if (
      t - this.pourCand.since < POUR_REPOSITION_HOLD ||
      t - this.pourDingAt < POUR_REPOSITION_GAP
    ) {
      return;
    }
    const opens = at > this.pourBase.at;
    const f = _state.measured?.flow;
    const p = _state.measured?.pressure;
    const onLimit = _state.limitInCharge === 'pressure';
    const lim = _state.target?.pressureLimit ?? step.limiter?.value;
    const aim = _state.target?.flow ?? step.flow;
    let off = false;
    if (onLimit && lim > 0 && Number.isFinite(p)) {
      off = opens ? p < lim - POUR_OFF_PRESSURE : p > lim + POUR_OFF_PRESSURE;
    } else if (aim > 0 && Number.isFinite(f)) {
      off = opens
        ? f < aim - POUR_OFF_FLOW &&
          !(lim > 0 && Number.isFinite(p) && p >= lim - 0.3)
        : f > aim + POUR_OFF_FLOW;
    }
    if (!off) return;
    this.pourBase = { step: i, at: at };
    this.pourCand = undefined;
    this.pourDingAt = t;
    this.logEvent({ e: 'ding', step: i, reposition: true, position: at });
    this.options.onCue?.({
      kind: 'upcoming',
      stepName: step.name,
      stepIndex: i,
      seconds: 0,
    });
  }

  /**
   * A fill by hand that waits for a pressure (a pressure-mode fill, D-Flow's
   * "until 2.1 bar"): it ends in a second move inside the step.
   */
  public isClosingFill(_step: number): boolean {
    if (!this.isManual) return false;
    const s = this.profile.steps[_step];
    const ph = this.phases[this.phaseOfStep[_step]];
    return !!s && ph?.kind === 'fill' && decentIsPressureFill(s) && !s.say;
  }

  /**
   * Seconds until the fill's second move is due: the model's puck full
   * (the learned fill at the fill position's flow; the model pumps from the
   * step's start, the person opens the paddle their reaction time later),
   * or now once the pressure has started to build.
   */
  private closeEta(_state: IDecentTrackerState): number | undefined {
    if (this.pressureRising()) return 0.01;
    const f = this.tracker.fillEta(1);
    if (!Number.isFinite(f)) return undefined;
    return Math.max(0.01, f + Math.max(0, this.machine.actuationDelay ?? 0));
  }

  /**
   * Where the paddle is set for a step by hand, when that is one position:
   * a pressure held (decentHoldPosition), or the fill's second move (the
   * position that holds its exit pressure). Undefined otherwise.
   */
  public handPosition(_step: number): number | undefined {
    const s = this.profile.steps[_step];
    if (!s || this.machine?.control !== 'manual') return undefined;
    const r = this.state?.puckResistance;
    if (this.isClosingFill(_step)) {
      return decentHoldPosition(this.machine, s.exit.value, r);
    }
    if (decentIsHoldStep(this.profile, this.phases, this.aims, _step)) {
      if (this.holdCued === _step) return NEARLY_CLOSED;
      return decentHoldPosition(this.machine, s.pressure, r);
    }
    return undefined;
  }

  /**
   * A pressure held by hand before the first drops, with the pressure
   * sensor: nothing leaves the puck yet, so no opening holds it – at any
   * opening it climbs (ever faster, as the trapped air is squeezed), and
   * it is held by closing almost fully as it nears the target. The
   * opening (handPosition) only sets how fast it climbs.
   */
  public isRisingHold(_step: number): boolean {
    return (
      this.isManual &&
      !this.profile.calibration &&
      !this.firstDropsSeen &&
      this.tracker.hasPressure &&
      decentIsHoldStep(this.profile, this.phases, this.aims, _step)
    );
  }

  /**
   * Seconds until such a hold's pressure reaches its target, from the
   * measured climb (livePressureEta); 0 once it is about there. In a
   * simulation (no live climb) only the latter.
   */
  private holdCloseEta(_step: number): number | undefined {
    const target = this.profile.steps[_step]?.pressure;
    const p = this.state?.measured?.pressure;
    if (!(target > 0)) return undefined;
    if (Number.isFinite(p) && p >= target - 0.2) return 0;
    return this.livePressureEta(target);
  }

  /**
   * By hand, a pour (a flow step with a pressure limit) whose limit the
   * model expects to be in charge from its start: in the forecast for its
   * first LIMIT_FIRST_WINDOW s the pressure reaches the limit while the flow
   * is still short of its target. A fresh puck is at its tightest; opening
   * for the flow only shows in the cup after the pressure has gone past the
   * limit – so the limit is what to follow first, as on a DE1.
   */
  private limitFirst(_step: number, _state: IDecentTrackerState): boolean {
    const s = this.profile.steps[_step];
    if (
      !this.isManual ||
      !s ||
      s.pump !== 'flow' ||
      !(s.flow > 0) ||
      !(s.limiter?.value > 0) ||
      decentSoftFlowLimit(s)
    ) {
      return false;
    }
    const curve = this.lastPrediction?.curve ?? [];
    const plan = _state.plan ?? [];
    if (!curve.length || !plan.length) return false;
    const now = plan[0].startsAt + (_state.stepElapsed ?? 0);
    const k = plan.findIndex((x) => x.step === _step);
    if (k < 0) return false;
    const from = Math.max(now, plan[k].startsAt);
    const next = plan[k + 1]?.startsAt ?? Infinity;
    const to = Math.min(next, plan[k].startsAt + LIMIT_FIRST_WINDOW);
    const lim = s.limiter.value;
    return curve.some(
      (q) =>
        q.t >= from &&
        q.t <= to &&
        q.pressure >= lim - 0.3 &&
        q.flow < s.flow - 0.3,
    );
  }

  private samePosition(_from: number, _to: number): boolean {
    const a = this.handPosition(_from);
    const b = this.handPosition(_to);
    return a !== undefined && b !== undefined && Math.abs(a - b) < 0.01;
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
    const last = Math.max(
      points[points.length - 1].t,
      _prediction.curve?.length
        ? _prediction.curve[_prediction.curve.length - 1].t
        : -Infinity,
    );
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
      curve: _prediction.curve?.map((p) => ({ ...p, t: warp(p.t) })),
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
    // the exits of the current phase and the next one – by phase, not by
    // step: a short first step (Extractamundo's 2 s "preinfusion start")
    // must not hide the next phase's exit
    let lastPhase = spans.length > 0 ? this.phaseOfStep[spans[0].step] + 1 : -1;
    // the finished shot: every step's exits over the time it actually ran,
    // to look back at (during the shot only what is next, to focus)
    if (this.tracker.isFinished() && started) {
      spans.length = 0;
      for (const x of this.samples) {
        const last = spans[spans.length - 1];
        if (x.t > (this.finishedAt ?? Infinity) || x.step < 0) {
          continue;
        }
        if (last && last.step === x.step) {
          last.to = x.t;
        } else {
          spans.push({ step: x.step, from: last ? last.to : x.t, to: x.t });
        }
      }
      if (this.finishedAt !== undefined && spans.length) {
        spans[spans.length - 1].to = this.finishedAt;
      }
      lastPhase = Infinity;
    }
    for (const s of spans) {
      if (this.phaseOfStep[s.step] > lastPhase) {
        break;
      }
      const step = steps[s.step];
      if (step.exit?.type === 'pressure' && !this.aims[s.step]?.exitIsTarget) {
        seg(pressure, s.from, s.to, step.exit.value);
      } else if (step.exit?.type === 'flow') {
        seg(flow, s.from, s.to, step.exit.value);
      }
      if (step.weight > 0) {
        seg(weight, s.from, s.to, step.weight);
      }
    }
    assign(this.traces.pressureExit, pressure);
    assign(this.traces.flowExit, flow);
    assign(this.traces.weightExit, weight);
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
    const base = new DecentShotModel(machine, this.tracker.puck);
    const puck = { ...base.puck };
    // as often finer as coarser than the dialled-in puck (×0.77–1.3, even
    // on a log scale: 0.75–1.3 evenly made 55 % of the shots finer)
    puck.resistance *= Math.exp(Math.log(1.3) * (2 * r() - 1));
    // testing aid (docs screenshots, trying the dial-in advice): setting
    // localStorage "decentSimGrind" to "fine" or "coarse" simulates a grind
    // well off the profile's target
    try {
      const g = globalThis.localStorage?.getItem('decentSimGrind');
      if (g === 'fine') {
        puck.resistance *= 2.2;
      } else if (g === 'coarse') {
        puck.resistance *= 0.45;
      }
    } catch (ex) {
      // no storage
    }
    puck.wettingVolumePerGram *= 0.85 + 0.35 * r();
    const truth = new DecentShotModel(machine, puck);
    // the simulated person reacts to each change (not to the ding)
    truth.personReacts = true;
    truth.reset(0);
    return truth;
  }

  private simulateSensors(_t: number): IDecentSample {
    const truth = this.truth;
    if (!truth) {
      return {};
    }
    const state = this.state;
    // the simulated person shuts the water their reaction time after the
    // double ding, not on it
    const stillOpen =
      state.finished &&
      this.finishedAt !== undefined &&
      _t - this.finishedAt < truth.machine.actuationDelay;
    const step =
      state.finished && !stillOpen
        ? undefined
        : this.profile.steps[state.stepIndex];
    if (state.stepIndex !== this.truthStep && step) {
      truth.onStepChange(truth.state.t, step.pump);
      this.truthStep = state.stepIndex;
    }
    const dt = _t - truth.state.t;
    if (dt > 0) {
      if (!state.finished) {
        this.truthTarget = this.rawTarget ?? state.target;
      }
      truth.advance(dt, step, this.truthTarget ?? state.target);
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
    const flow = Math.max(0, s.cupFlow + noise(0.04));
    return { pressure, weight, flow };
  }

  private publish(_state: IDecentTrackerState) {
    // the simulated person follows the profile's own targets, not the hand aims
    this.rawTarget = _state.target;
    const a = this.aims[_state.stepIndex];
    if (a && _state.target && this.aimReplaces(_state.stepIndex)) {
      _state = {
        ..._state,
        target: { ..._state.target, pressure: a.pressure, flow: a.flow },
      };
    } else if (_state.target?.pressure !== null && _state.target) {
      // a soft flow limit: the pressure the flow allows
      const soft = decentSoftFlowLimit(this.profile.steps[_state.stepIndex]);
      if (soft) {
        _state = {
          ..._state,
          target: {
            ..._state.target,
            pressure: round2(
              decentSoftPressure(
                _state.target.pressure,
                this.tracker.flowNow(),
                soft,
              ),
            ),
          },
        };
      }
    }
    this.updateGoverned(_state);
    // by hand: the screen says what the ding says – after the fill's
    // second move or the next phase's move is cued, that is what to do now
    if (this.isClosingFill(_state.stepIndex)) {
      _state =
        this.closeCued === _state.stepIndex
          ? { ..._state, fillClosing: true }
          : { ..._state, closeEta: this.closeEta(_state) };
    }
    const ahead = this.aheadStep(_state);
    if (ahead !== undefined) {
      // the readouts aim for what comes next (as it starts: its entry is
      // where the step running leaves off)
      const target = DecentProfileTracker.targetForStep(
        this.profile.steps[ahead],
        _state.target.t,
        _state.target.t,
        NaN,
        NaN,
      );
      target.step = ahead;
      _state = { ..._state, aheadStep: ahead, target: target };
    }
    if (this.isManual && _state.started && !_state.finished) {
      const shown = _state.aheadStep ?? _state.stepIndex;
      const keep = (_step: number) => {
        const ph = this.phaseOfStep[_step];
        const prev = this.phases[ph - 1]?.steps;
        return (
          !!prev?.length && this.samePosition(prev[prev.length - 1], _step)
        );
      };
      if (this.holdCued === shown) {
        _state = { ..._state, holdClosing: true };
      } else if (this.isRisingHold(shown)) {
        _state = {
          ..._state,
          holdRising: keep(shown) ? 'keep' : 'set',
          holdCloseEta: this.holdCloseEta(shown),
        };
      }
      const np = this.nextPhaseEta(_state);
      const next = np ? this.phases[np.phase]?.steps[0] : undefined;
      if (next !== undefined && next !== shown) {
        if (this.isRisingHold(next)) {
          _state = { ..._state, riseNext: { step: next, keep: keep(next) } };
        }
        if (this.limitFirst(next, _state)) {
          _state = { ..._state, limitNext: next };
        }
      }
    }
    const shownNow = _state.aheadStep ?? _state.stepIndex;
    if (this.governed !== undefined && this.governed === shownNow) {
      const pump = this.profile.steps[this.governed].pump;
      _state = {
        ..._state,
        limitInCharge: pump === 'flow' ? 'pressure' : 'flow',
      };
    }
    this.state = _state;
    this.noteTimeline(_state);
    this.stateChanged.next(_state);
  }

  private logEvent(_e: Omit<IDecentShotEvent, 't'>) {
    if (this.events.length > 2000) return;
    const t = Math.round((this.lastTickT ?? 0) * 100) / 100;
    if (Number.isFinite(_e.eta))
      _e = { ..._e, eta: Math.round(_e.eta * 100) / 100 };
    this.events.push({ t, ..._e });
  }

  /** the shot's timeline: start, steps, what the screen says, finish */
  private noteTimeline(_state: IDecentTrackerState) {
    if (!_state.started) return;
    if (!this.events.length) this.logEvent({ e: 'start' });
    if (_state.stepIndex !== this.lastEventStep && !_state.finished) {
      this.lastEventStep = _state.stepIndex;
      this.logEvent({
        e: 'step',
        step: _state.stepIndex,
        name: _state.step?.name,
      });
    }
    if (_state.finished) {
      if (this.events[this.events.length - 1]?.e !== 'finish') {
        this.logEvent({ e: 'finish', reason: _state.finishReason });
      }
      return;
    }
    if (!this.isManual) return;
    // what the screen tells: the step it is for, the close-down, the
    // paddle position, the target
    const shown = _state.aheadStep ?? _state.stepIndex;
    const closing =
      (!!_state.fillClosing && shown === _state.stepIndex) ||
      !!_state.holdClosing;
    // (a fill by hand: its position until the close-down, then the hold's)
    // (a pour by hand: where it starts, once the puck's resistance is known)
    const step = this.profile.steps[shown];
    const position =
      this.isClosingFill(shown) && !closing
        ? decentFillPosition(this.machine)
        : (this.handPosition(shown) ??
          (step?.transition === 'smooth'
            ? undefined
            : decentPourPosition(this.machine, step, _state.puckResistance)));
    const tg = _state.target ?? ({} as IDecentTargetPoint);
    const r = (_v: number) =>
      Number.isFinite(_v) ? Math.round(_v * 100) / 100 : undefined;
    const ev: Omit<IDecentShotEvent, 't'> = {
      e: 'screen',
      step: shown,
      name: this.profile.steps[shown]?.name,
      closing: closing || undefined,
      position: position,
      limit: _state.limitInCharge === 'pressure' || undefined,
      pressure: r(tg.pressure),
      flow: r(tg.flow),
      pressureLimit: r(tg.pressureLimit),
      flowLimit: r(tg.flowLimit),
    };
    const key = JSON.stringify({ ...ev, pressure: undefined, flow: undefined });
    if (key !== this.lastScreen) {
      this.lastScreen = key;
      this.logEvent(ev);
    }
  }

  /**
   * The shot's record (IDecentShotRecord): kept with its readings so it can
   * be replayed exactly – the profile, the machine values, the timeline.
   */
  public record(_app?: string): IDecentShotRecord {
    const m = { ...(this.machine as any) };
    delete m.learned;
    delete m.learnedBy;
    if (this.machine?.control === 'manual') {
      m.fillPosition = decentFillPosition(this.machine);
    }
    return {
      version: 1,
      app: _app,
      recordedAt: new Date().toISOString(),
      simulated: !!this.simulate,
      profileName: this.profile.title,
      profile: JSON.parse(JSON.stringify(this.profile)),
      machine: m,
      events: [...this.events],
    };
  }

  /**
   * The step (running now) whose limit, not its target, is in charge: a
   * flow step that reaches its pressure limit first (a puck too fine for
   * that flow), or a pressure step that reaches its flow limit first. As on
   * a DE1, whichever is reached first decides; the chart then shows the
   * limit as what to watch – when the shot goes the traditional way
   * (updateGoverned), not for a lever-style pour that only meets the limit
   * on its way to the target.
   */
  public governed: number | undefined = undefined;

  private updateGoverned(_state: IDecentTrackerState) {
    // by hand, a pour whose limit the model expects to be in charge from its
    // start (limitFirst): the limit is what to follow from its cue; its own
    // target takes over once that is met within the limit (below)
    const shown = this.aheadStep(_state) ?? _state.stepIndex;
    if (
      _state.started &&
      !_state.finished &&
      this.limitFirstTaken !== shown &&
      this.limitFirst(shown, _state)
    ) {
      this.limitFirstTaken = shown;
      this.governed = shown;
      this.governedAt = this.elapsed();
      this.freeSince = undefined;
    }
    // cued, not running yet: its own rules start as it runs
    if (shown !== _state.stepIndex && this.governed === shown) {
      return;
    }
    const i = _state.stepIndex;
    const step = this.profile.steps[i];
    if (
      !_state.started ||
      _state.finished ||
      !step?.limiter ||
      !(step.limiter.value > 0) ||
      decentSoftFlowLimit(step)
    ) {
      this.governed = undefined;
      this.governedAt = undefined;
      return;
    }
    if (this.governed !== undefined && this.governed !== i) {
      this.governed = undefined;
      this.governedAt = undefined;
    }
    const lim = step.limiter.value;
    const p = _state.measured?.pressure;
    const f = _state.measured?.flow;
    const has = (v: number | undefined) =>
      v !== undefined && Number.isFinite(v);
    const t = this.elapsed();
    // A limit is reached on the way in to most pours (a lever-style shot:
    // at the limit until the puck erodes and the target is met). It's in
    // charge only when the shot is going the traditional way: the target
    // pushed past the limit (over it by a margin, still short of the
    // target), or the limit held for GOVERN_SUSTAIN s with the target not
    // in reach (by its trend) within GOVERN_REACH s.
    const flowStep = step.pump === 'flow';
    const aim = flowStep ? _state.target?.flow : _state.target?.pressure;
    if (!(aim > 0) || (step.pump !== 'flow' && step.pump !== 'pressure')) {
      return;
    }
    // the quantity aimed at (flow in a flow step) and the limited one
    const a = flowStep ? f : p;
    const l = flowStep ? p : f;
    const lGap = flowStep ? 0.3 : 0.2;
    const over = flowStep ? 0.5 : 0.3;
    const short = flowStep ? 0.2 : 0.3;
    if (this.govTrailStep !== i) {
      this.govTrail = [];
      this.govTrailStep = i;
      this.atLimitSince = undefined;
    }
    if (has(a)) {
      this.govTrail.push({ t: t, v: a });
      this.govTrail = this.govTrail.filter((x) => x.t >= t - 2);
    }
    const isShort = !has(a) || a < aim - short;
    const atLimit = has(l) && l >= lim - lGap && isShort;
    this.atLimitSince = atLimit ? (this.atLimitSince ?? t) : undefined;
    let inReach = false;
    if (has(a) && this.govTrail.length >= 2) {
      const first = this.govTrail[0];
      const dt = t - first.t;
      const rate = dt >= 1 ? (a - first.v) / dt : 0;
      inReach = rate > 0 && (aim - short - a) / rate <= GOVERN_REACH;
    }
    const take =
      (has(l) && l > lim + over && isShort) ||
      (this.atLimitSince !== undefined &&
        t - this.atLimitSince >= GOVERN_SUSTAIN &&
        !inReach);
    // the target met (within the limit): it's in charge again, also at the
    // limit itself – a pour that meets both
    const free = has(a) && a >= aim - 0.1 && (!has(l) || l <= lim + 0.1);
    // Given back only when the target has been met within the limit for
    // GOVERN_FREE s, and a switch holds for at least GOVERN_HOLD s – the
    // chart doesn't flip with each wobble of the paddle
    this.freeSince = free ? (this.freeSince ?? t) : undefined;
    // put in charge from the forecast alone (limitFirst), and the readings
    // say otherwise – the target nearly met, the pressure far under the
    // limit: the puck is looser than forecast, the target takes over at once
    if (
      this.governed === i &&
      this.limitFirstTaken === i &&
      has(a) &&
      has(l) &&
      a >= aim - LIMIT_FIRST_WRONG_SHORT &&
      l < lim - LIMIT_FIRST_WRONG_UNDER
    ) {
      this.governed = undefined;
      this.governedAt = t;
      return;
    }
    if (this.governedAt !== undefined && t - this.governedAt < GOVERN_HOLD) {
      return;
    }
    if (this.governed === undefined && take) {
      this.governed = i;
      this.governedAt = t;
    } else if (
      this.governed === i &&
      this.freeSince !== undefined &&
      t - this.freeSince >= GOVERN_FREE
    ) {
      this.governed = undefined;
      this.governedAt = t;
    }
  }

  private freeSince: number | undefined = undefined;
  private atLimitSince: number | undefined = undefined;
  private govTrail: { t: number; v: number }[] = [];
  private govTrailStep = -1;

  private governedAt: number | undefined = undefined;

  /** the cued step, while it is in a later phase than the step running */
  private aheadStep(_state: IDecentTrackerState): number | undefined {
    if (
      !this.isManual ||
      !_state.started ||
      _state.finished ||
      this.cuedStep < 0 ||
      !this.profile.steps[this.cuedStep]
    ) {
      return undefined;
    }
    const cur = this.phaseOfStep[_state.stepIndex];
    const to = this.phaseOfStep[this.cuedStep];
    return cur !== undefined && to !== undefined && to > cur
      ? this.cuedStep
      : undefined;
  }

  /** The step's points with its limit as the line to aim along. */
  private asGoverned(_pts: IDecentTargetPoint[]): IDecentTargetPoint[] {
    const g = this.governed;
    const step = g === undefined ? undefined : this.profile.steps[g];
    if (!step) return _pts;
    return _pts.map((q) =>
      q.step !== g
        ? q
        : step.pump === 'flow'
          ? { ...q, pressure: q.pressureLimit, flow: null }
          : { ...q, flow: q.flowLimit, pressure: null },
    );
  }

  private elapsed(): number {
    if (this.replayT !== undefined) {
      return this.replayT;
    }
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

  public static dayStart(): number {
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

/** Insert a gap (null target) wherever the step changes. */
function splitByPhase(
  _points: IDecentTargetPoint[],
  _phaseOf: number[],
): IDecentTargetPoint[] {
  const out: IDecentTargetPoint[] = [];
  for (let i = 0; i < _points.length; i++) {
    const p = _points[i];
    const prev = _points[i - 1];
    // a new phase, or a target that jumps from one step to the next (LRv3's
    // decline ending early, 9 → 5.5 bar): break the line rather than draw
    // a vertical dash between the two
    const jump =
      prev &&
      prev.step !== p.step &&
      (_phaseOf[prev.step] !== _phaseOf[p.step] ||
        prev.pressure !== p.pressure ||
        prev.flow !== p.flow);
    if (jump) {
      out.push({
        t: p.t,
        pressure: null,
        flow: null,
        pressureLimit: null,
        flowLimit: null,
        step: p.step,
      });
    }
    out.push(p);
  }
  return out;
}

function splitByStep(_points: IDecentTargetPoint[]): IDecentTargetPoint[] {
  const out: IDecentTargetPoint[] = [];
  for (let i = 0; i < _points.length; i++) {
    const p = _points[i];
    const prev = _points[i - 1];
    if (prev && prev.step !== p.step) {
      out.push({
        t: p.t,
        pressure: null,
        flow: null,
        pressureLimit: null,
        flowLimit: null,
        step: p.step,
      });
    }
    out.push(p);
  }
  return out;
}

function fmt1(_n: number): string {
  return String(Math.round(_n * 10) / 10);
}

/** Linear resample of the expected curve onto grid indices [first, last]. */
function sampleCurve(
  _curve: IDecentCurvePoint[],
  _first: number,
  _last: number,
  _dt: number,
): { pressure: number; flow: number; weight: number }[] {
  const out: { pressure: number; flow: number; weight: number }[] = [];
  let j = 0;
  for (let i = _first; i <= _last; i++) {
    const t = i * _dt;
    while (j < _curve.length - 2 && _curve[j + 1].t < t) {
      j++;
    }
    const a = _curve[j];
    const b = _curve[Math.min(j + 1, _curve.length - 1)];
    const span = b.t - a.t;
    const f = span > 0 ? Math.min(1, Math.max(0, (t - a.t) / span)) : 0;
    out.push({
      pressure: a.pressure + (b.pressure - a.pressure) * f,
      flow: a.flow + (b.flow - a.flow) * f,
      weight: a.weight + (b.weight - a.weight) * f,
    });
  }
  return out;
}

/** One-pole low-pass along a series, starting from its first value. */
function smoothSeries(
  _series: { pressure: number; flow: number; weight: number }[],
  _key: 'pressure' | 'flow' | 'weight',
  _tau: number,
  _dt: number,
) {
  const alpha = 1 - Math.exp(-_dt / _tau);
  for (let i = 1; i < _series.length; i++) {
    _series[i][_key] =
      _series[i - 1][_key] + (_series[i][_key] - _series[i - 1][_key]) * alpha;
  }
}

function withAlpha(_color: string, _alpha: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(_color || '');
  if (!m) {
    return _color;
  }
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${_alpha})`;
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

function round2(_n: number): number {
  return Math.round(_n * 100) / 100;
}

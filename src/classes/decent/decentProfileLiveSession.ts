import { Subject } from 'rxjs';

import { IDecentProfile } from './decentProfile';
import { DecentProfileGraph } from './decentProfileGraph';
import {
  DecentProfileTracker,
  IDecentSample,
  IDecentTrackerState,
} from './decentProfileTracker';
import { IDecentLearnedModel } from './decentShotModel';

export interface IDecentLiveSessionOptions {
  learnedModel?: IDecentLearnedModel;
  pressureColor?: string;
  flowColor?: string;
  /** Seconds since the shot started (the brew timer's time base). */
  getElapsedSeconds: () => number;
  /** Called when the active step changes or the profile finishes. */
  onStepChange?: (_state: IDecentTrackerState) => void;
  /** Called when the overlay traces changed and the chart should redraw. */
  onTracesUpdated?: () => void;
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

/**
 * Glue between a {@link DecentProfileTracker} and the live brew chart:
 * buffers incoming sensor values, ticks the tracker on a fixed interval
 * (so time based step changes happen even when no sensor reports), and
 * maintains the plotly traces for
 *   - the realised target (wide, translucent "lane" to follow),
 *   - the projected remainder (dotted),
 *   - limiter ceilings (thin dashed).
 *
 * Pressure targets go on the pressure axis (y4), flow targets on the flow
 * axis (y2) – exactly where the measured pressure and scale flow are drawn.
 */
export class DecentProfileLiveSession {
  public readonly tracker: DecentProfileTracker;
  public state: IDecentTrackerState;
  public readonly stateChanged = new Subject<IDecentTrackerState>();

  public readonly traces: {
    pressure: IPlotTrace;
    flow: IPlotTrace;
    pressureProjection: IPlotTrace;
    flowProjection: IPlotTrace;
    pressureLimit: IPlotTrace;
    flowLimit: IPlotTrace;
  };

  private readonly options: IDecentLiveSessionOptions;
  private interval: any = undefined;
  private latest: IDecentSample = {};
  private lastTraceRefresh = -1;
  private lastStepIndex = -1;
  private lastFinished = false;

  constructor(_profile: IDecentProfile, _options: IDecentLiveSessionOptions) {
    this.options = _options;
    this.tracker = new DecentProfileTracker(_profile, {
      learnedModel: _options.learnedModel || {},
    });
    const pColor = _options.pressureColor || '#05C793';
    const fColor = _options.flowColor || '#09485D';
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
      pressureProjection: mk('Planned pressure', 'y4', pColor, 'dot', 2, 0.7),
      flowProjection: mk('Planned flow', 'y2', fColor, 'dot', 2, 0.7),
      pressureLimit: mk('Pressure limit', 'y4', pColor, 'dash', 1, 0.6),
      flowLimit: mk('Flow limit', 'y2', fColor, 'dash', 1, 0.6),
    };
    this.state = this.tracker.getState(0);
    this.refreshTraces(0);
  }

  public get profile(): IDecentProfile {
    return this.tracker.profile;
  }

  /** Use the user's configured trace colours. */
  public setColors(_pressureColor?: string, _flowColor?: string) {
    if (_pressureColor) {
      for (const trace of [
        this.traces.pressure,
        this.traces.pressureProjection,
        this.traces.pressureLimit,
      ]) {
        trace.line.color = _pressureColor;
      }
    }
    if (_flowColor) {
      for (const trace of [
        this.traces.flow,
        this.traces.flowProjection,
        this.traces.flowLimit,
      ]) {
        trace.line.color = _flowColor;
      }
    }
  }

  public getPlotTraces(): IPlotTrace[] {
    return [
      this.traces.pressureLimit,
      this.traces.flowLimit,
      this.traces.pressure,
      this.traces.flow,
      this.traces.pressureProjection,
      this.traces.flowProjection,
    ];
  }

  public setSensorAvailability(_sensors: {
    pressure?: boolean;
    flow?: boolean;
    weight?: boolean;
  }) {
    this.tracker.setSensorAvailability(_sensors);
    if (!this.tracker.isStarted()) {
      this.publish(this.tracker.getState(0));
    }
  }

  public pushPressure(_bar: number) {
    if (Number.isFinite(_bar)) {
      this.latest.pressure = _bar;
    }
  }

  public pushScale(_weight: number, _flow: number) {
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
    this.latest = {};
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
   * Timer paused/stopped. Returns what this shot taught us about the user's
   * setup (fill time, first drops, puck resistance) merged over what was
   * known before, or undefined when nothing was observed.
   */
  public pause(): IDecentLearnedModel | undefined {
    this.stopLoop();
    if (!this.tracker.isStarted()) {
      return undefined;
    }
    this.tick();
    const observed = this.tracker.getLearnedModel();
    if (Object.keys(observed).length === 0) {
      return undefined;
    }
    const merged: IDecentLearnedModel = {
      ...(this.options.learnedModel || {}),
      ...observed,
    };
    this.options.learnedModel = merged;
    this.tracker.setLearnedModel(merged);
    return merged;
  }

  /** Timer reset – back to the preview. */
  public reset() {
    this.stopLoop();
    this.tracker.reset();
    this.latest = {};
    this.lastStepIndex = -1;
    this.lastFinished = false;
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
    const projection = this.tracker.getProjection(_t);
    const assign = (
      trace: IPlotTrace,
      xy: { x: Date[]; y: (number | null)[] },
    ) => {
      trace.x.length = 0;
      trace.y.length = 0;
      for (let i = 0; i < xy.x.length; i++) {
        trace.x.push(xy.x[i]);
        trace.y.push(xy.y[i]);
      }
    };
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
      DecentProfileGraph.toXY(projection, 'pressure', dayStart),
    );
    assign(
      this.traces.flowProjection,
      DecentProfileGraph.toXY(projection, 'flow', dayStart),
    );
    const all = history.concat(projection);
    assign(
      this.traces.pressureLimit,
      DecentProfileGraph.toXY(all, 'pressureLimit', dayStart),
    );
    assign(
      this.traces.flowLimit,
      DecentProfileGraph.toXY(all, 'flowLimit', dayStart),
    );
    this.lastTraceRefresh = _t;
  }

  private tick() {
    const t = this.elapsed();
    const sample = this.latest;
    this.latest = {};
    const state = this.tracker.update(t, sample);
    this.publish(state);
    const stepChanged =
      state.stepIndex !== this.lastStepIndex ||
      state.finished !== this.lastFinished;
    this.afterStateChange(t, stepChanged);
  }

  private afterStateChange(_t: number, _stepChanged: boolean) {
    const state = this.state;
    if (_stepChanged) {
      this.lastStepIndex = state.stepIndex;
      this.lastFinished = state.finished;
      this.options.onStepChange?.(state);
    }
    if (_stepChanged || _t - this.lastTraceRefresh >= 0.5) {
      this.refreshTraces(_t);
      if (_stepChanged || this.tracker.isFinished() === false) {
        this.options.onTracesUpdated?.();
      }
    }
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

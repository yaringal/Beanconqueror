import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  OnDestroy,
  Output,
  SimpleChanges,
} from '@angular/core';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, Subscription } from 'rxjs';

import { IDecentDialInGuide } from '../../../classes/decent/decentDialIn';
import { flashDecentCue } from '../../../classes/decent/decentDing';
import {
  decentFillPosition,
  decentHoldPosition,
  decentIsPressureFill,
  decentPositionFlowAt,
  decentPourPosition,
  describeDecentPosition,
  IDecentMachineSettings,
} from '../../../classes/decent/decentMachine';
import {
  decentIsHoldStep,
  IDecentAim,
  IDecentPhase,
} from '../../../classes/decent/decentPhases';
import {
  decentSoftFlowLimit,
  IDecentProfile,
  IDecentStep,
} from '../../../classes/decent/decentProfile';
import { IDecentHighlight } from '../../../classes/decent/decentProfileLiveSession';
import {
  IDecentConditionState,
  IDecentTrackerState,
} from '../../../classes/decent/decentProfileTracker';
import {
  describeDecentSoftCurve,
  describeDecentStepAction,
  describeDecentStepUntil,
} from '../../../classes/decent/decentStepText';

/**
 * "What should happen now" while following a Decent profile, kept minimal:
 * big live numbers, the one thing to do now and when it ends, what comes
 * next (highlighted shortly before you need to act), and when to stop.
 */
/** hold positions by name (fully open has its own wording) */
const QUARTERS: Record<number, string> = { 0.25: '¼', 0.5: '½', 0.75: '¾' };

@Component({
  selector: 'decent-profile-live-panel',
  templateUrl: './decent-profile-live-panel.component.html',
  styleUrls: ['./decent-profile-live-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, NgTemplateOutlet],
})
export class DecentProfileLivePanelComponent implements OnChanges, OnDestroy {
  private readonly translate = inject(TranslateService);
  private readonly changeDetectorRef = inject(ChangeDetectorRef);

  @Input() public profile: IDecentProfile;
  @Input() public state: IDecentTrackerState;
  /** Live updates; the panel refreshes itself (throttled) from this stream. */
  @Input() public stateChanges: Observable<IDecentTrackerState>;
  /** Sensor values are simulated (no scale / pressure sensor connected). */
  @Input() public simulated = false;
  /** Hand phases over the profile's steps (decentPhases.ts) */
  @Input() public phases: IDecentPhase[] = [];
  @Input() public aims: IDecentAim[] = [];
  @Input() public machine: IDecentMachineSettings;
  @Output() public skipPhase = new EventEmitter<void>();
  /** How to dial in the profile: a card before the shot, advice after it */
  @Input() public guide: IDecentDialInGuide | undefined;
  @Input() public advice = '';
  /** measured beside the advice (the pre-infusion hold, the puck) */
  @Input() public notes: string[] = [];
  public tipsOpen = (() => {
    try {
      return localStorage.getItem('beanconqueror_dialin_tips_closed') !== '1';
    } catch (ex) {
      return true;
    }
  })();
  public toggleTips() {
    this.tipsOpen = !this.tipsOpen;
    try {
      localStorage.setItem(
        'beanconqueror_dialin_tips_closed',
        this.tipsOpen ? '0' : '1',
      );
    } catch (ex) {
      // no storage
    }
    this.changeDetectorRef.detectChanges();
  }
  public expanded: Record<number, boolean> = {};
  /** Note shown before the shot (e.g. how the timer starts). */
  @Input() public startNote = '';
  /** Seconds before a step change at which the countdown is highlighted. */
  @Input() public cueLeadSeconds = 0;
  /** Colours of the chart lines, so numbers and lines match. */
  @Input() public colors: {
    pressure?: string;
    flow?: string;
    weight?: string;
  } = {};
  @Output() public skipStep = new EventEmitter<void>();
  /** The person tapped an instruction: show its lines on the chart. */
  @Output() public highlight = new EventEmitter<IDecentHighlight>();

  private subscription: Subscription = undefined;
  private lastRender = 0;
  private pendingRender: any = undefined;
  private static readonly RENDER_INTERVAL_MS = 250;

  public ngOnChanges(_changes: SimpleChanges) {
    if (_changes.stateChanges) {
      this.unsubscribe();
      if (this.stateChanges) {
        this.subscription = this.stateChanges.subscribe((_state) => {
          this.state = _state;
          this.scheduleRender();
        });
      }
    }
  }

  public ngOnDestroy() {
    this.unsubscribe();
    clearTimeout(this.pressTimer);
    clearTimeout(this.hintTimer);
    if (this.pendingRender) {
      clearTimeout(this.pendingRender);
      this.pendingRender = undefined;
    }
  }

  private unsubscribe() {
    if (this.subscription) {
      this.subscription.unsubscribe();
      this.subscription = undefined;
    }
  }

  private scheduleRender() {
    if (this.pendingRender) {
      return;
    }
    const wait = Math.max(
      0,
      DecentProfileLivePanelComponent.RENDER_INTERVAL_MS -
        (Date.now() - this.lastRender),
    );
    this.pendingRender = setTimeout(() => {
      this.pendingRender = undefined;
      this.lastRender = Date.now();
      try {
        this.changeDetectorRef.detectChanges();
      } catch (ex) {
        // view destroyed
      }
    }, wait);
  }

  private tr(_key: string, _params?: object): string {
    return String(this.translate.instant(_key, _params));
  }

  /** Live value for the big readouts ("–" without one). */
  /** Over the step's limit (by hand it can be): since when, and shown. */
  private overSince: number = undefined;
  private overShown = false;

  /**
   * "Over 7 bar – close the paddle a little": the pressure (or, on a
   * pressure step, the flow) more than a little over the step's limit for a
   * second. It goes once back near the limit; it glows amber as it comes.
   */
  public overLimit(): string {
    const s = this.state;
    const pl = s?.target?.pressureLimit;
    const fl = s?.target?.flowLimit;
    const p = s?.measured?.pressure;
    const f = s?.measured?.flow;
    const tp = s?.target?.pressure;
    let over = false;
    let clear = true;
    let text = '';
    // the fill's pressure is where it ends (it passes it), not one to hold
    const ph = this.phases?.length
      ? this.phases[this.currentPhase()]
      : undefined;
    const holds =
      tp > 0 &&
      ph?.kind !== 'fill' &&
      ph?.kind !== 'open' &&
      !this.aims?.[s?.stepIndex]?.exitIsTarget;
    if (s?.started && !s.finished && holds && Number.isFinite(p)) {
      // a pressure to hold (e.g. the pre-infusion's 3 bar): well over it
      over = p > tp + 0.7;
      clear = p < tp + 0.3;
      text = this.tr('DECENT_PROFILE.OVER_LIMIT_BAR', {
        limit: fmt(tp),
        control: this.noun(),
      });
    } else if (s?.started && !s.finished && pl > 0 && Number.isFinite(p)) {
      over = p > pl + 0.5;
      clear = p < pl + 0.2;
      text = this.tr('DECENT_PROFILE.OVER_LIMIT_BAR', {
        limit: fmt(pl),
        control: this.noun(),
      });
    } else if (s?.started && !s.finished && fl > 0 && Number.isFinite(f)) {
      over = f > fl + 0.3;
      clear = f < fl + 0.1;
      text = this.tr('DECENT_PROFILE.OVER_LIMIT_FLOW', {
        limit: fmt(fl),
        control: this.noun(),
      });
    }
    // nothing to act on with the step (or the shot) about to end anyway
    const left = Math.min(s?.nextStepEta ?? Infinity, s?.finishEta ?? Infinity);
    if (left < 1.5) {
      over = false;
      clear = true;
    }
    const t = s?.target?.t;
    if (this.overShown) {
      if (clear) {
        this.overShown = false;
        this.overSince = undefined;
      }
    } else if (over && Number.isFinite(t)) {
      this.overSince ??= t;
      if (t - this.overSince >= 1) {
        this.overShown = true;
        flashDecentCue(1, true);
      }
    } else {
      this.overSince = undefined;
    }
    return this.overShown ? text : '';
  }

  /** Quantities with a reading this shot (no sensor: no readout). */
  private seen: Partial<Record<'pressure' | 'flow' | 'weight', boolean>> = {};

  /** A readout is shown once its sensor gave a reading (or before the shot). */
  public shows(_key: 'pressure' | 'flow' | 'weight'): boolean {
    if (!this.state?.started) {
      this.seen = {};
      return true;
    }
    const v = this.state?.measured?.[_key];
    if (typeof v === 'number' && Number.isFinite(v)) {
      this.seen[_key] = true;
    }
    return this.seen[_key] === true;
  }

  public readout(_key: 'pressure' | 'flow' | 'weight'): string {
    const v = this.state?.measured?.[_key];
    if (!this.state?.started || typeof v !== 'number' || !Number.isFinite(v)) {
      return '–';
    }
    return fmt(v);
  }

  /** The current step's setpoint for this quantity, e.g. "→ 3.0". */
  public targetFor(_key: 'pressure' | 'flow'): string {
    const target = this.state?.target;
    if (!this.state?.started || this.state.finished || !target) {
      return '';
    }
    // before the first drops the scale shows no flow: nothing to compare with
    if (
      _key === 'flow' &&
      this.phases?.length &&
      !((this.state.measured?.weight ?? 0) >= 0.5)
    ) {
      return '';
    }
    // a limit in charge (a puck too fine for the flow): the limit is the
    // target to watch; the step's own target is what it can't go past
    const v =
      this.state.limitInCharge === _key
        ? target[_key === 'pressure' ? 'pressureLimit' : 'flowLimit']
        : target[_key];
    return v !== null && v !== undefined && Number.isFinite(v) ? fmt(v) : '';
  }

  /** A readout's setpoint shown as a cap ("max 2.5"), not a target. */
  public capped(_key: 'pressure' | 'flow'): boolean {
    const by = this.state?.limitInCharge;
    return by !== undefined && by !== _key;
  }

  /** Visible conditions: what you can see and act on (no pump volume). */
  private visibleConditions(): IDecentConditionState[] {
    return (this.state?.conditions ?? []).filter(
      (c) => c.kind !== 'volume' && c.kind !== 'target_weight',
    );
  }

  /** "1.2 / 4 g · 9 / 60 s" – live progress towards each way the step ends. */
  public conditionsLine(): string {
    const parts: string[] = [];
    for (const c of this.visibleConditions()) {
      const cur =
        c.current !== undefined && c.current !== null
          ? (c.estimated ? '~' : '') + fmt(c.current)
          : '–';
      switch (c.kind) {
        case 'time':
          parts.push(
            this.tr('DECENT_PROFILE.LINE_TIME', {
              current: Math.floor(c.current ?? 0),
              value: Math.round(c.value),
            }),
          );
          break;
        case 'weight':
          parts.push(
            this.tr('DECENT_PROFILE.LINE_WEIGHT', {
              current: cur,
              value: fmt(c.value),
            }),
          );
          break;
        case 'exit':
          parts.push(
            this.tr(
              'DECENT_PROFILE.LINE_' +
                c.type.toUpperCase() +
                '_' +
                c.condition.toUpperCase(),
              { current: cur, value: fmt(c.value) },
            ),
          );
          break;
      }
    }
    return parts.join(' · ');
  }

  /** How close the step is to ending (0…1), by its nearest condition. */
  public progress(): number {
    let best = 0;
    for (const c of this.visibleConditions()) {
      if (
        c.current === undefined ||
        c.current === null ||
        !(c.value > 0) ||
        (c.kind === 'exit' && c.condition === 'under')
      ) {
        continue;
      }
      best = Math.max(best, Math.min(1, Math.max(0, c.current / c.value)));
    }
    return best;
  }

  public isWaiting(): boolean {
    return this.visibleConditions().some((c) => c.waiting);
  }

  // "Next" button: tap moves on, long press explains what it does.
  public showNextHint = false;
  private pressTimer: ReturnType<typeof setTimeout> = undefined;
  private hintTimer: ReturnType<typeof setTimeout> = undefined;
  private longPressed = false;

  public pressStart() {
    this.longPressed = false;
    clearTimeout(this.pressTimer);
    this.pressTimer = setTimeout(() => {
      this.longPressed = true;
      this.showNextHint = true;
      this.changeDetectorRef.detectChanges();
      clearTimeout(this.hintTimer);
      this.hintTimer = setTimeout(() => {
        this.showNextHint = false;
        this.changeDetectorRef.detectChanges();
      }, 2500);
    }, 450);
  }

  public pressEnd() {
    clearTimeout(this.pressTimer);
  }

  public nextClicked() {
    if (this.longPressed) {
      this.longPressed = false;
      return;
    }
    if (this.phases?.length) {
      this.skipPhase.emit();
    } else {
      this.skipStep.emit();
    }
  }

  // ---- hand phases ---------------------------------------------------------
  private phaseOf(_step: number): number {
    return (this.phases ?? []).findIndex((p) => p.steps.includes(_step));
  }
  /**
   * The phase shown as now: by hand, the next phase as soon as its move is
   * cued – the ding says "do this now", and so does the screen.
   */
  public currentPhase(): number {
    // by hand, once the next phase's move is cued (the ding: do this now)
    const ahead = this.state?.aheadStep;
    if (ahead !== undefined && this.phaseOf(ahead) >= 0) {
      return this.phaseOf(ahead);
    }
    return this.phaseOf(this.state?.stepIndex ?? -1);
  }
  public phaseSteps(_ph: number): IDecentStep[] {
    return (this.phases[_ph]?.steps ?? []).map((i) => this.profile.steps[i]);
  }
  public phaseName(_ph: number): string {
    const ph = this.phases[_ph];
    if (!ph) return '';
    if (ph.kind === 'fill') return this.tr('DECENT_PROFILE.PHASE_FILL');
    const steps = ph.steps.map((i) => this.profile.steps[i]);
    // the unit everything else on screen uses
    return (
      ph.kind === 'rest' ? steps[0] : this.lastPouring(steps)
    ).name.replace(/m[lL][/.]s\b/g, 'g/s');
  }
  /** a step that lets water through (as the tracker counts it) */
  private pours(_step: IDecentStep): boolean {
    return _step?.pump === 'pressure' ? _step.pressure > 0 : _step?.flow > 0;
  }
  /**
   * The phase's last step that pours: a closing step that pours nothing
   * (Blooming Espresso's 1 s "reset temperature") neither names the phase
   * nor says how it ends.
   */
  private lastPouring(_steps: IDecentStep[]): IDecentStep {
    return (
      [..._steps].reverse().find((s) => this.pours(s)) ??
      _steps[_steps.length - 1]
    );
  }
  /** "DE1 steps: Prefill · Fill · Compressing" (the current one in bold) */
  public phaseStepNames(_ph: number): { name: string; current: boolean }[] {
    return (this.phases[_ph]?.steps ?? []).map((i) => ({
      name: this.profile.steps[i].name,
      current: !!this.state?.started && i === this.state.stepIndex,
    }));
  }
  /** every phase opens to its DE1 steps as programmed */
  public canExpand(_ph: number): boolean {
    return (this.phases[_ph]?.steps.length ?? 0) > 0;
  }
  /**
   * A DE1 step as the machine runs it, in its own terms (ml/s):
   * "pressure 3 bar · max 60 s · on at 4 g · 88 °C".
   */
  public raw(_s: IDecentStep): string {
    const n = (v: number) => String(Math.round(v * 10) / 10);
    const parts: string[] = [];
    parts.push(
      (_s.pump === 'pressure'
        ? `pressure ${n(_s.pressure)} bar`
        : `flow ${n(_s.flow)} ml/s`) +
        (_s.transition === 'smooth' ? ' (ramp)' : ''),
    );
    if (_s.limiter?.value > 0) {
      parts.push(
        _s.pump === 'pressure'
          ? `flow limit ${n(_s.limiter.value)} ml/s`
          : `pressure limit ${n(_s.limiter.value)} bar`,
      );
    }
    if (_s.exit) {
      const unit = _s.exit.type === 'pressure' ? 'bar' : 'ml/s';
      parts.push(
        `on when ${_s.exit.type} ${_s.exit.condition} ${n(_s.exit.value)} ${unit}`,
      );
    }
    if (_s.weight > 0) parts.push(`on at ${n(_s.weight)} g`);
    if (_s.seconds > 0) parts.push(`max ${n(_s.seconds)} s`);
    if (_s.temperature > 0) parts.push(`${n(_s.temperature)} °C`);
    return parts.join(' · ');
  }
  public toggleExpand(_ph: number, _ev?: Event) {
    _ev?.stopPropagation();
    if (!this.canExpand(_ph)) return;
    this.expanded[_ph] = !this.expanded[_ph];
    this.changeDetectorRef.detectChanges();
  }
  private noun(): string {
    return this.tr(
      this.machine?.control_noun === 'valve'
        ? 'DECENT_PROFILE.PHASE_VALVE'
        : 'DECENT_PROFILE.PHASE_PADDLE',
    );
  }
  private fillExit(_ph: number): number | undefined {
    const ph = this.phases[_ph];
    const i = ph?.steps.find((k) => this.aims[k]?.exitIsTarget);
    return i !== undefined ? this.aims[i].pressure : undefined;
  }
  private open(_flow: number): string {
    const d = this.machine
      ? describeDecentPosition(this.machine, _flow)
      : { kind: 'fully' as const, fraction: 1 };
    const how =
      d.kind === 'fully'
        ? this.tr('DECENT_PROFILE.PHASE_OPEN_FULLY')
        : d.kind === 'little'
          ? this.tr('DECENT_PROFILE.PHASE_OPEN_LITTLE')
          : this.tr('DECENT_PROFILE.PHASE_OPEN_ABOUT', { position: d.label });
    return this.tr('DECENT_PROFILE.PHASE_OPEN', { control: this.noun(), how });
  }
  public dial(_ph: number): number | undefined {
    const ph = this.phases[_ph];
    if (!ph || !this.machine) return undefined;
    const close = this.closePosition(_ph);
    if (close !== undefined) return close;
    const hold = this.holdPosition(_ph);
    if (hold !== undefined) return hold;
    const pour = this.pourPosition(_ph);
    if (pour !== undefined) return pour;
    const flow = this.phaseOpenFlow(_ph);
    if (flow === undefined) return undefined;
    return describeDecentPosition(this.machine, flow).fraction;
  }
  /**
   * A pour by hand (a steady flow step): the paddle position to start from,
   * once the puck's resistance is measured (decentPourPosition).
   */
  private pourPosition(_ph: number): number | undefined {
    const ph = this.phases[_ph];
    if (!ph || !this.machine) return undefined;
    const cur =
      this.state?.started && ph.steps.includes(this.state.stepIndex)
        ? this.state.stepIndex
        : ph.steps[0];
    return decentPourPosition(
      this.machine,
      this.profile.steps[cur],
      this.state?.puckResistance,
    );
  }
  /** "Set to ¾, keep 2.5 g/s": the position, then what to follow */
  private setThen(_at: number, _then: string): string {
    const then = _then.charAt(0).toLowerCase() + _then.slice(1);
    return _at >= 1
      ? this.tr('DECENT_PROFILE.PHASE_OPEN_FULLY_THEN', {
          control: this.noun(),
          then,
        })
      : this.tr('DECENT_PROFILE.PHASE_SET_THEN', {
          control: this.noun(),
          position: QUARTERS[_at] ?? String(_at),
          then,
        });
  }
  /**
   * A phase that holds a pressure by hand (one steady pressure step, not the
   * fill's): the paddle position to start from – ¼ … fully open, from the
   * puck's measured resistance once there is one, else learned / ¼.
   */
  private holdPosition(_ph: number): number | undefined {
    const ph = this.phases[_ph];
    if (!ph || !this.machine || this.machine.control !== 'manual') {
      return undefined;
    }
    const cur =
      this.state?.started && ph.steps.includes(this.state.stepIndex)
        ? this.state.stepIndex
        : ph.steps[0];
    if (!decentIsHoldStep(this.profile, this.phases, this.aims, cur)) {
      return undefined;
    }
    const s = this.profile.steps[cur];
    return decentHoldPosition(
      this.machine,
      s.pressure,
      this.state?.puckResistance,
    );
  }

  /**
   * A fill by hand that waits for a pressure, in its second move: the
   * position that holds the fill's exit pressure (closing down from the
   * fill position as the pressure starts to build).
   */
  private closing(_ph: number): boolean {
    return (
      this.phases[_ph]?.kind === 'fill' &&
      !!this.state?.fillClosing &&
      this.phaseOf(this.state.stepIndex) === _ph
    );
  }
  private closePosition(_ph: number): number | undefined {
    if (!this.closing(_ph) || this.machine?.control !== 'manual') {
      return undefined;
    }
    const p = this.fillExit(_ph);
    return p === undefined
      ? undefined
      : decentHoldPosition(this.machine, p, this.state?.puckResistance);
  }
  /** "Close to ¼, hold 2.1 bar": the fill's second move */
  private closeText(_ph: number, _at: number): string {
    const pressure = fmtT(this.fillExit(_ph));
    if (_at >= 1) {
      return this.tr('DECENT_PROFILE.PHASE_OPEN_HOLD', {
        control: this.noun(),
        pressure,
      });
    }
    const position = QUARTERS[_at] ?? String(_at);
    return this.tr(
      _at < decentFillPosition(this.machine)
        ? 'DECENT_PROFILE.PHASE_CLOSE_HOLD'
        : 'DECENT_PROFILE.PHASE_SET_HOLD',
      { control: this.noun(), position, pressure },
    );
  }
  /** the step the screen shows (the cued one, by hand), once started */
  private shownStep(): number | undefined {
    const s = this.state;
    return s?.started ? (s.aheadStep ?? s.stepIndex) : undefined;
  }
  /**
   * A pressure held before the first drops (by hand, with the pressure
   * sensor): 'keep' / 'set' while it climbs, 'closing' once its close-down
   * is cued – for the step on the screen, or the next phase's.
   */
  private holdRise(_step: number): 'keep' | 'set' | 'closing' | undefined {
    const s = this.state;
    if (!s?.started || s.finished) return undefined;
    if (_step === this.shownStep()) {
      return s.holdClosing ? 'closing' : s.holdRising;
    }
    if (s.riseNext?.step === _step) return s.riseNext.keep ? 'keep' : 'set';
    return undefined;
  }
  /** "Close almost fully, hold 3 bar": a pre-drop hold's close-down */
  private holdCloseText(_pressure: number): string {
    return this.tr('DECENT_PROFILE.PHASE_CLOSE_NEARLY_HOLD', {
      control: this.noun(),
      pressure: fmtT(_pressure),
    });
  }
  /** a pour whose pressure limit the screen says to follow first */
  private limitFirst(_step: number): boolean {
    const s = this.state;
    const st = this.profile?.steps?.[_step];
    if (!s?.started || s.finished || this.machine?.control !== 'manual') {
      return false;
    }
    if (st?.pump !== 'flow' || !(st.limiter?.value > 0)) return false;
    return _step === this.shownStep()
      ? s.limitInCharge === 'pressure'
      : s.limitNext === _step;
  }

  /** the fill (by hand, pressure-mode) whose second move is still to come */
  private closeAhead(): number | undefined {
    const s = this.state;
    if (
      !s?.started ||
      s.finished ||
      s.fillClosing ||
      s.closeEta === undefined ||
      s.aheadStep !== undefined ||
      this.machine?.control !== 'manual'
    ) {
      return undefined;
    }
    const ph = this.phaseOf(s.stepIndex);
    return this.phases[ph]?.kind === 'fill' ? ph : undefined;
  }

  /** flow the phase asks for before the cup can show it (fill / open) */
  private phaseOpenFlow(_ph: number): number | undefined {
    const ph = this.phases[_ph];
    if (!ph || (ph.kind !== 'fill' && ph.kind !== 'open')) return undefined;
    const steps = ph.steps.map((i) => this.profile.steps[i]);
    if (steps.some((s) => s.pump === 'pressure')) {
      // a pressure-mode fill by hand: the fill position (¾ on most paddles),
      // not fully open – the paddle has no pressure ceiling
      if (this.machine && steps.some((s) => decentIsPressureFill(s))) {
        const at = decentFillPosition(this.machine);
        if (at < 1) return decentPositionFlowAt(this.machine, at, 0);
      }
      return Infinity;
    }
    return Math.max(...steps.map((s) => s.flow));
  }
  public phaseAction(_ph: number): string {
    const ph = this.phases[_ph];
    if (!ph) return '';
    const steps = ph.steps.map((i) => this.profile.steps[i]);
    const cur =
      this.state?.started && ph.steps.includes(this.state.stepIndex)
        ? this.profile.steps[this.state.stepIndex]
        : steps[0];
    // a step that says what to do (calibration, cleaning): that, as written
    if (cur?.say) {
      return cur.say;
    }
    if (ph.kind === 'fill') {
      const at = this.closePosition(_ph);
      if (at !== undefined) return this.closeText(_ph, at);
      return this.open(this.phaseOpenFlow(_ph));
    }
    if (ph.kind === 'open') {
      const f = this.phaseOpenFlow(_ph);
      const last = steps[steps.length - 1];
      if (last.pump === 'flow') {
        return this.tr('DECENT_PROFILE.PHASE_OPEN_THEN_FLOW', {
          open: this.open(f),
          flow: fmtT(last.flow),
        });
      }
      const then = this.action(last);
      return this.tr('DECENT_PROFILE.PHASE_OPEN_THEN', {
        open: this.open(f),
        then: then.charAt(0).toLowerCase() + then.slice(1),
      });
    }
    if (ph.kind === 'rest') {
      return this.tr('DECENT_PROFILE.PHASE_STOP_WATER');
    }
    const ci = this.profile.steps.indexOf(cur);
    // a pressure to hold, by hand: where to set the paddle first (the
    // person tunes from there, watching the pressure)
    const at = this.holdPosition(_ph);
    // before the first drops it climbs at any opening: say so while it
    // climbs, then the close-down that holds it
    const rise = this.holdRise(ci);
    if (at !== undefined && rise === 'closing') {
      return this.holdCloseText(cur.pressure);
    }
    if (at !== undefined && at < 1 && rise) {
      return this.tr(
        rise === 'keep'
          ? 'DECENT_PROFILE.PHASE_KEEP_RISE'
          : 'DECENT_PROFILE.PHASE_SET_RISE',
        {
          control: this.noun(),
          position: QUARTERS[at] ?? String(at),
          pressure: fmtT(cur.pressure),
        },
      );
    }
    if (at !== undefined) {
      return at >= 1
        ? this.tr('DECENT_PROFILE.PHASE_OPEN_HOLD', {
            control: this.noun(),
            pressure: fmtT(cur.pressure),
          })
        : this.tr('DECENT_PROFILE.PHASE_SET_HOLD', {
            control: this.noun(),
            position: QUARTERS[at] ?? String(at),
            pressure: fmtT(cur.pressure),
          });
    }
    // a pour by hand, the puck's resistance measured: where to set the
    // paddle first (the person steers from there by the flow)
    const pour =
      cur.transition === 'smooth' ? undefined : this.pourPosition(_ph);
    // a pour whose limit the model expects to be in charge first: the limit
    // is what to follow, the flow comes as the puck opens
    if (this.limitFirst(ci)) {
      const values = {
        control: this.noun(),
        pressure: fmtT(cur.limiter.value),
        flow: fmtT(cur.flow),
      };
      return pour === undefined
        ? this.tr('DECENT_PROFILE.PHASE_LIMIT_FIRST', values)
        : this.setThen(
            pour,
            this.tr('DECENT_PROFILE.PHASE_HOLD_LIMIT_RISE', values),
          );
    }
    if (pour !== undefined) {
      return this.setThen(pour, this.action(cur));
    }
    const aim = this.aims[ci];
    if (aim?.exitIsTarget && cur.pump === 'pressure') {
      return this.tr('DECENT_PROFILE.PHASE_RISE_CAPPED', {
        pressure: fmtT(aim.pressure),
        flow: fmtT(cur.limiter.value),
      });
    }
    if (cur.transition === 'smooth') {
      return this.rampText(ci);
    }
    return this.action(cur);
  }

  /**
   * A smooth step ramps over its whole time limit on a DE1. Say what happens
   * within the shot: "towards" when the shot ends (or moves on) first.
   */
  private rampText(_i: number): string {
    const s = this.profile.steps[_i];
    const isFlow = s.pump === 'flow';
    const to = isFlow ? s.flow : s.pressure;
    // where the ramp starts: the previous running step's target of the same kind
    let from: number | undefined;
    for (let j = _i - 1; j >= 0; j--) {
      const p = this.profile.steps[j];
      if (p.seconds > 0) {
        from = p.pump === s.pump ? (isFlow ? p.flow : p.pressure) : undefined;
        break;
      }
    }
    const plan = this.state?.plan ?? [];
    const k = plan.findIndex((p) => p.step === _i);
    const now =
      plan.length && this.state?.started
        ? plan[0].startsAt + (this.state.stepElapsed ?? 0)
        : 0;
    const start = k >= 0 ? plan[k].startsAt : now;
    const end =
      k >= 0 && k + 1 < plan.length
        ? plan[k + 1].startsAt
        : now + (this.state?.finishEta ?? s.seconds);
    const lasts = end - start;
    // a running ramp starts where the shot really was (Adaptive starts from
    // the measured flow): go by the target now
    const targetNow =
      this.state?.started && this.state.stepIndex === _i
        ? isFlow
          ? this.state.target?.flow
          : this.state.target?.pressure
        : undefined;
    if (
      targetNow !== undefined &&
      targetNow !== null &&
      Number.isFinite(targetNow)
    ) {
      from = targetNow;
    }
    const lower = from !== undefined && to < from;
    const change = this.tr(
      'DECENT_PROFILE.PHASE_' +
        (lower ? 'LOWER' : 'RAISE') +
        (isFlow ? '_FLOW' : '_PRESSURE'),
    );
    const value = fmtT(to) + (isFlow ? ' g/s' : ' bar');
    const limit = decentSoftFlowLimit(s)
      ? this.tr('DECENT_PROFILE.PHASE_LIMIT_SOFT', {
          curve: describeDecentSoftCurve(this.translate, s),
        })
      : s.limiter?.value > 0
        ? this.tr(
            isFlow
              ? 'DECENT_PROFILE.PHASE_LIMIT_BAR'
              : 'DECENT_PROFILE.PHASE_LIMIT_FLOW',
            { limit: fmtT(s.limiter.value) },
          )
        : '';
    if (lasts < s.seconds - 0.5) {
      return (
        this.tr('DECENT_PROFILE.PHASE_RAMP_TOWARDS', { change, value }) + limit
      );
    }
    return (
      this.tr('DECENT_PROFILE.PHASE_RAMP_OVER', {
        change,
        value,
        seconds: Math.round(s.seconds),
      }) + limit
    );
  }
  public phaseUntil(_ph: number, _live: boolean): string {
    const ph = this.phases[_ph];
    if (!ph) return '';
    const steps = ph.steps.map((i) => this.profile.steps[i]);
    const p = this.fillExit(_ph);
    if (p !== undefined) {
      const live =
        _live && this.state?.measured?.pressure !== undefined
          ? ' · ' + fmt(this.state.measured.pressure) + ' / ' + fmtT(p) + ' bar'
          : '';
      const cur = this.state?.started
        ? this.profile.steps[this.state.stepIndex]
        : undefined;
      const max =
        cur && ph.steps.includes(this.state.stepIndex)
          ? cur.seconds
          : steps[0].seconds;
      // a pressure-mode fill by hand hands over as the pressure starts to
      // build, not at the profile's exit (the setup for any profile)
      if (
        ph.kind === 'fill' &&
        !this.closing(_ph) &&
        this.machine?.control === 'manual' &&
        steps.some((x) => decentIsPressureFill(x))
      ) {
        return this.tr('DECENT_PROFILE.PHASE_UNTIL_BUILDS');
      }
      return (
        (ph.kind === 'fill'
          ? this.tr('DECENT_PROFILE.PHASE_UNTIL_GAUGE', { pressure: fmtT(p) })
          : this.tr('DECENT_PROFILE.PHASE_UNTIL_BAR_OR_TIME', {
              pressure: fmtT(p),
              seconds: Math.round(max),
            })) + live
      );
    }
    if (_live) return this.conditionsLine();
    return this.until(this.lastPouring(steps));
  }
  public phaseProgress(_ph: number): number {
    const p = this.fillExit(_ph);
    const m = this.state?.measured?.pressure;
    if (p !== undefined && m !== undefined && p > 0)
      return Math.max(0, Math.min(1, m / p));
    // through the whole phase by its predicted timing: a step's own exits
    // jump (the first drop against a 0.2 g soak), ignore the stop weight
    // (a pour shown against its 127 s) or restart at each hidden step
    const t = this.phaseTimeProgress(_ph);
    return t !== undefined ? t : this.progress();
  }
  /** when the current phase started (seconds into the shot) */
  private phaseStart?: { ph: number; t: number };
  private phaseTimeProgress(_ph: number): number | undefined {
    const plan = this.state?.plan ?? [];
    if (!this.state?.started || !plan.length) return undefined;
    const now = plan[0].startsAt + (this.state.stepElapsed ?? 0);
    if (this.phaseStart?.ph !== _ph) {
      this.phaseStart = { ph: _ph, t: plan[0].startsAt };
    }
    const next = plan.find((e) => this.phaseOf(e.step) !== _ph);
    const end =
      next?.startsAt ??
      (this.state.finishEta !== undefined && this.state.finishEta !== null
        ? now + this.state.finishEta
        : undefined);
    const span = end !== undefined ? end - this.phaseStart.t : 0;
    if (!(span > 0)) return undefined;
    return Math.max(0, Math.min(1, (now - this.phaseStart.t) / span));
  }
  public phasePlan(): { ph: number; startsAt: number; current: boolean }[] {
    const plan = this.state?.plan ?? [];
    const seen = new Set<number>();
    const out: { ph: number; startsAt: number; current: boolean }[] = [];
    for (const p of plan) {
      const ph = this.phaseOf(p.step);
      if (ph < 0 || seen.has(ph)) continue;
      seen.add(ph);
      out.push({
        ph,
        startsAt: Math.round(p.startsAt),
        current: !!this.state?.started && ph === this.currentPhase(),
      });
    }
    return out;
  }
  /**
   * The next move, as the Next card shows it – in the same words the
   * instruction will use once it is cued: the fill's second move ("Close to
   * ¼, hold 2.1 bar") while it is still to come, else the next phase.
   */
  public nextMove():
    | { step: number; name: string; action: string; eta?: number }
    | undefined {
    const f = this.closeAhead();
    if (f !== undefined) {
      const p = this.fillExit(f);
      if (p !== undefined && this.machine) {
        const at = decentHoldPosition(
          this.machine,
          p,
          this.state?.puckResistance,
        );
        return {
          step: this.state.stepIndex,
          name: this.phaseName(f),
          action: this.closeText(f, at),
          eta: this.state.closeEta,
        };
      }
    }
    // a pre-drop hold climbing: its close-down is the next move
    const shown = this.shownStep();
    if (
      shown !== undefined &&
      this.state.holdRising &&
      !this.state.holdClosing
    ) {
      return {
        step: shown,
        name: this.phaseName(this.phaseOf(shown)),
        action: this.holdCloseText(this.profile.steps[shown]?.pressure),
        eta: this.state.holdCloseEta,
      };
    }
    const n = this.nextPhase();
    return n
      ? {
          step: this.phases[n.ph].steps[0],
          name: this.phaseName(n.ph),
          action: this.phaseAction(n.ph),
          eta: n.eta,
        }
      : undefined;
  }
  public nextPhase(): { ph: number; eta?: number } | undefined {
    const plan = this.state?.plan ?? [];
    if (!plan.length) return undefined;
    const cur = this.currentPhase();
    const now = plan[0].startsAt + (this.state.stepElapsed ?? 0);
    const n = plan.find(
      // after the hand-over the plan still starts at the fill: only later
      // phases come next
      (p) => this.phaseOf(p.step) > cur,
    );
    return n ? { ph: this.phaseOf(n.step), eta: n.startsAt - now } : undefined;
  }
  public isPhaseCueing(): boolean {
    const n = this.nextMove();
    return (
      this.cueLeadSeconds > 0 &&
      n?.eta !== undefined &&
      n.eta <= this.cueLeadSeconds
    );
  }
  public dialPath(_f: number): { x: number; y: number } {
    const a = Math.PI * (1 - Math.max(0, Math.min(1, _f)));
    return { x: 17 + 13 * Math.cos(a), y: 18 - 13 * Math.sin(a) };
  }

  /** Highlight the countdown shortly before a step change (manual machines). */
  public isCueing(): boolean {
    const eta = this.state?.nextStepEta;
    return (
      this.cueLeadSeconds > 0 &&
      eta !== undefined &&
      eta !== null &&
      eta <= this.cueLeadSeconds
    );
  }

  public showPlan = false;

  public togglePlan() {
    this.showPlan = !this.showPlan;
    this.changeDetectorRef.detectChanges();
  }

  /** What to do now / in a step, in plain words. */
  public action(_step: IDecentStep): string {
    return _step ? describeDecentStepAction(this.translate, _step) : '';
  }

  /** What ends the step: "until 4 g in the cup or 60 s at most". */
  public until(_step: IDecentStep): string {
    if (!_step) {
      return '';
    }
    const steps = this.profile?.steps ?? [];
    const lastRunnable = [...steps].reverse().find((s) => s.seconds > 0);
    return describeDecentStepUntil(this.translate, _step, {
      // the stop weight ends the shot only if its last step pours (as the
      // tracker has it); otherwise the steps' times do
      isLast: _step === lastRunnable && this.pours(lastRunnable),
      stopWeight: this.profile?.target_weight,
    });
  }

  public tap(_step: number, _what: IDecentHighlight['what']) {
    if (_step !== undefined && _step >= 0) {
      this.highlight.emit({ step: _step, what: _what });
    }
  }

  public tapStop() {
    this.highlight.emit({ what: 'stop' });
  }

  public nextStepIndex(): number {
    return this.state?.plan?.[1]?.step ?? -1;
  }

  public planSteps(): {
    step: IDecentStep;
    index: number;
    startsAt: number;
    current: boolean;
  }[] {
    const plan = this.state?.plan ?? [];
    return plan.map((p, i) => ({
      index: p.step,
      step: this.profile.steps[p.step],
      startsAt: Math.round(p.startsAt),
      current: i === 0 && !!this.state?.started,
    }));
  }

  public roundEta(_seconds: number): number {
    return Math.max(0, Math.round(_seconds));
  }
}

function fmt(_n: number): string {
  if (typeof _n !== 'number' || !Number.isFinite(_n)) {
    return '–';
  }
  return (Math.round(_n * 10) / 10).toFixed(1);
}

/** Numbers in sentences: "3 bar", "8.6 bar" (no trailing ".0"). */
function fmtT(_n: number): string {
  const t = fmt(_n);
  return t.endsWith('.0') ? t.slice(0, -2) : t;
}

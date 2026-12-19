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

import {
  IDecentProfile,
  IDecentStep,
} from '../../../classes/decent/decentProfile';
import { IDecentHighlight } from '../../../classes/decent/decentProfileLiveSession';
import {
  IDecentConditionState,
  IDecentTrackerState,
} from '../../../classes/decent/decentProfileTracker';
import {
  describeDecentStepAction,
  describeDecentStepUntil,
} from '../../../classes/decent/decentStepText';

/**
 * "What should happen now" while following a Decent profile, kept minimal:
 * big live numbers, the one thing to do now and when it ends, what comes
 * next (highlighted shortly before you need to act), and when to stop.
 */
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
    const v = target[_key];
    return v !== null && v !== undefined && Number.isFinite(v) ? fmt(v) : '';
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
    this.skipStep.emit();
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
      isLast: _step === lastRunnable,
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

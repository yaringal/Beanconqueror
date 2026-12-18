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

import { IonButton, IonIcon } from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { playSkipForwardOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Observable, Subscription } from 'rxjs';

import { IDecentProfile } from '../../../classes/decent/decentProfile';
import {
  IDecentConditionState,
  IDecentTrackerState,
} from '../../../classes/decent/decentProfileTracker';
import { describeDecentStepTarget } from '../decent-profile-editor/decent-profile-editor.component';

/**
 * Compact "what should happen now" panel shown while following a Decent
 * profile: current step, live target, every condition that ends the step
 * (with its live value) and a button to move on manually.
 */
@Component({
  selector: 'decent-profile-live-panel',
  templateUrl: './decent-profile-live-panel.component.html',
  styleUrls: ['./decent-profile-live-panel.component.scss'],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, IonButton, IonIcon],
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
  /** Seconds before a step change at which the countdown is highlighted. */
  @Input() public cueLeadSeconds = 0;
  @Output() public skipStep = new EventEmitter<void>();

  private subscription: Subscription = undefined;
  private lastRender = 0;
  private pendingRender: any = undefined;
  private static readonly RENDER_INTERVAL_MS = 250;

  constructor() {
    addIcons({ playSkipForwardOutline });
  }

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

  public targetText(): string {
    const step = this.state?.step;
    if (!step) {
      return '';
    }
    const target = this.state.target;
    const parts: string[] = [];
    if (target.pressure !== null) {
      parts.push(fmt(target.pressure) + ' bar');
    }
    if (target.flow !== null) {
      parts.push(fmt(target.flow) + ' ml/s');
    }
    return parts.join(' ');
  }

  public limitText(): string {
    const target = this.state?.target;
    if (!target) {
      return '';
    }
    if (target.pressureLimit !== null) {
      return this.tr('DECENT_PROFILE.LIMIT_PRESSURE', {
        value: fmt(target.pressureLimit),
      });
    }
    if (target.flowLimit !== null) {
      return this.tr('DECENT_PROFILE.LIMIT_FLOW', {
        value: fmt(target.flowLimit),
      });
    }
    return '';
  }

  public measuredText(): string {
    const step = this.state?.step;
    const m = this.state?.measured;
    if (!step || !m) {
      return '';
    }
    const v = step.pump === 'pressure' ? m.pressure : m.flow;
    if (v === undefined) {
      return '';
    }
    return this.tr('DECENT_PROFILE.NOW', {
      value: fmt(v) + (step.pump === 'pressure' ? ' bar' : ' g/s'),
    });
  }

  public firstStepText(): string {
    const first = this.profile?.steps?.find((s) => s.seconds > 0);
    return first
      ? first.name + ' – ' + describeDecentStepTarget(this.translate, first)
      : '';
  }

  public conditionText(_c: IDecentConditionState): string {
    const current =
      _c.current !== undefined && _c.current !== null
        ? (_c.estimated ? '~' : '') + fmt(_c.current)
        : '–';
    switch (_c.kind) {
      case 'time':
        return this.tr('DECENT_PROFILE.LIVE_TIME', {
          current: Math.floor(_c.current ?? 0),
          value: fmt(_c.value),
        });
      case 'exit':
        return (
          this.tr(
            'DECENT_PROFILE.EXIT_' +
              _c.type.toUpperCase() +
              '_' +
              _c.condition.toUpperCase(),
            { value: fmt(_c.value) },
          ) +
          ' (' +
          current +
          ')'
        );
      case 'weight':
        return this.tr('DECENT_PROFILE.LIVE_WEIGHT', {
          current: current,
          value: fmt(_c.value),
        });
      case 'target_weight':
        return this.tr('DECENT_PROFILE.LIVE_TARGET_WEIGHT', {
          current: current,
          value: fmt(_c.value),
        });
      case 'volume':
        return this.tr('DECENT_PROFILE.LIVE_VOLUME', {
          current: current,
          value: fmt(_c.value),
        });
    }
    return '';
  }

  public conditionHint(_c: IDecentConditionState): string {
    if (_c.kind === 'volume') {
      return this.tr('DECENT_PROFILE.VOLUME_ESTIMATED');
    }
    if (_c.waiting) {
      return this.tr('DECENT_PROFILE.WAITING_FOR_YOU');
    }
    if (
      _c.estimated &&
      _c.kind === 'exit' &&
      _c.type === 'flow' &&
      _c.tracked
    ) {
      return this.tr('DECENT_PROFILE.PUMP_FLOW_ESTIMATED');
    }
    if (!_c.tracked) {
      return this.tr('DECENT_PROFILE.NOT_TRACKED');
    }
    return '';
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

  public roundEta(_seconds: number): number {
    return Math.max(0, Math.round(_seconds));
  }

  public trackCondition(_index: number, _c: IDecentConditionState) {
    return _c.kind + (_c.type || '');
  }
}

function fmt(_n: number): string {
  if (typeof _n !== 'number' || !Number.isFinite(_n)) {
    return '–';
  }
  return (Math.round(_n * 10) / 10).toFixed(1);
}

import {
  Component,
  EventEmitter,
  inject,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonBadge,
  IonButton,
  IonChip,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonListHeader,
  IonNote,
  IonRange,
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { addOutline, removeOutline } from 'ionicons/icons';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  IDecentProfile,
  IDecentStep,
} from '../../../classes/decent/decentProfile';
import {
  DFlow,
  DFLOW_FLAVOUR_PRESETS,
  DFLOW_LIMITS,
  IDFlowFlavourPreset,
  IDFlowParams,
} from '../../../classes/decent/dFlow';

interface IDialDefinition {
  key: keyof IDFlowParams;
  label: string;
  /** what the dial does to the cup – from D-Flow's own help */
  hint: string;
}

/**
 * Shows the steps of a Decent profile in plain language and, for D-Flow
 * profiles, offers the D-Flow dials (infuse pressure/time/volume/weight,
 * pour flow/pressure limit, stop at weight) to tweak the profile.
 */
@Component({
  selector: 'decent-profile-editor',
  templateUrl: './decent-profile-editor.component.html',
  styleUrls: ['./decent-profile-editor.component.scss'],
  imports: [
    FormsModule,
    TranslatePipe,
    IonList,
    IonListHeader,
    IonItem,
    IonLabel,
    IonNote,
    IonInput,
    IonButton,
    IonIcon,
    IonBadge,
    IonChip,
    IonRange,
  ],
})
export class DecentProfileEditorComponent implements OnChanges {
  private readonly translate = inject(TranslateService);

  @Input() public profile: IDecentProfile;
  @Input() public editable = true;
  @Output() public profileChange = new EventEmitter<IDecentProfile>();

  public dflowParams: IDFlowParams = undefined;
  public readonly flavourPresets = DFLOW_FLAVOUR_PRESETS;
  public flavour = 50;
  /** dose for showing the brew ratio (not part of the profile) */
  public dose = 18;
  public showTroubleshooting = false;
  public readonly limits = DFLOW_LIMITS;
  public readonly dials: IDialDefinition[] = [
    {
      key: 'infusePressure',
      label: 'DECENT_PROFILE.DFLOW_INFUSE_PRESSURE',
      hint: 'DFLOW_GUIDE.HINT_INFUSE_PRESSURE',
    },
    {
      key: 'infuseSeconds',
      label: 'DECENT_PROFILE.DFLOW_INFUSE_TIME',
      hint: 'DFLOW_GUIDE.HINT_INFUSE_TIME',
    },
    {
      key: 'infuseWeight',
      label: 'DECENT_PROFILE.DFLOW_INFUSE_WEIGHT',
      hint: 'DFLOW_GUIDE.HINT_INFUSE_WEIGHT',
    },
    {
      key: 'infuseVolume',
      label: 'DECENT_PROFILE.DFLOW_INFUSE_VOLUME',
      hint: 'DFLOW_GUIDE.HINT_INFUSE_VOLUME',
    },
    {
      key: 'pourFlow',
      label: 'DECENT_PROFILE.DFLOW_POUR_FLOW',
      hint: 'DFLOW_GUIDE.HINT_POUR_FLOW',
    },
    {
      key: 'pourPressure',
      label: 'DECENT_PROFILE.DFLOW_POUR_PRESSURE',
      hint: 'DFLOW_GUIDE.HINT_POUR_PRESSURE',
    },
    {
      key: 'targetWeight',
      label: 'DECENT_PROFILE.DFLOW_TARGET_WEIGHT',
      hint: 'DFLOW_GUIDE.HINT_TARGET_WEIGHT',
    },
  ];

  constructor() {
    addIcons({ addOutline, removeOutline });
  }

  public ngOnChanges() {
    this.dflowParams =
      this.profile && DFlow.isDFlow(this.profile)
        ? DFlow.getParams(this.profile)
        : undefined;
    if (this.dflowParams) {
      this.flavour = DFlow.sliderPosition(this.dflowParams);
    }
  }

  public applyFlavour(_value: unknown) {
    const x = Number(_value);
    if (!this.dflowParams || !Number.isFinite(x)) {
      return;
    }
    this.flavour = x;
    this.dflowParams = DFlow.clampParams({
      ...this.dflowParams,
      ...DFlow.flavourParams(x),
    });
    this.emit();
  }

  public applyPreset(_preset: IDFlowFlavourPreset) {
    if (!this.dflowParams) {
      return;
    }
    this.dflowParams = DFlow.clampParams({
      ...this.dflowParams,
      ..._preset.params,
    });
    if (_preset.slider !== undefined) {
      this.flavour = _preset.slider;
    }
    this.emit();
  }

  public ratio(): string {
    const w = this.dflowParams?.targetWeight;
    if (!(this.dose > 0) || !(w > 0)) {
      return '';
    }
    return '1:' + (Math.round((w / this.dose) * 10) / 10).toFixed(1);
  }

  public setDose(_value: string | number | null | undefined) {
    const n = parseFloat(String(_value).replace(',', '.'));
    if (Number.isFinite(n) && n > 0) {
      this.dose = n;
    }
  }

  public isDFlow(): boolean {
    return this.dflowParams !== undefined;
  }

  public fillExitPressure(): number {
    return this.profile?.steps?.[0]?.exit?.value;
  }

  public changeDial(_key: keyof IDFlowParams, _value: any) {
    if (!this.dflowParams) {
      return;
    }
    const n = parseFloat(String(_value).replace(',', '.'));
    if (!Number.isFinite(n)) {
      return;
    }
    this.dflowParams = DFlow.clampParams({ ...this.dflowParams, [_key]: n });
    this.emit();
  }

  public stepDial(_key: keyof IDFlowParams, _direction: 1 | -1) {
    if (!this.dflowParams) {
      return;
    }
    const step = this.limits[_key].step;
    const value =
      Math.round((this.dflowParams[_key] + step * _direction) / step) * step;
    this.changeDial(_key, Math.round(value * 10) / 10);
  }

  private emit() {
    this.profile = DFlow.applyParams(this.profile, this.dflowParams);
    this.dflowParams = DFlow.getParams(this.profile);
    this.profileChange.emit(this.profile);
  }

  public profileTypeLabel(): string {
    switch (this.profile?.type) {
      case 'pressure':
        return 'DECENT_PROFILE.TYPE_PRESSURE';
      case 'flow':
        return 'DECENT_PROFILE.TYPE_FLOW';
      default:
        return 'DECENT_PROFILE.TYPE_ADVANCED';
    }
  }

  public stepTarget(_step: IDecentStep): string {
    return describeDecentStepTarget(this.translate, _step);
  }

  public stepConditions(_step: IDecentStep): string {
    return describeDecentStepConditions(this.translate, _step).join(' · ');
  }
}

/** Human readable "what the machine aims for" of a step. */
export function describeDecentStepTarget(
  _translate: TranslateService,
  _step: IDecentStep,
): string {
  const parts: string[] = [];
  if (_step.pump === 'pressure') {
    parts.push(
      _translate.instant('DECENT_PROFILE.TARGET_PRESSURE_VALUE', {
        value: fmt(_step.pressure),
      }),
    );
    if (_step.limiter?.value > 0) {
      parts.push(
        _translate.instant('DECENT_PROFILE.LIMIT_FLOW', {
          value: fmt(_step.limiter.value),
        }),
      );
    }
  } else {
    parts.push(
      _translate.instant('DECENT_PROFILE.TARGET_FLOW_VALUE', {
        value: fmt(_step.flow),
      }),
    );
    if (_step.limiter?.value > 0) {
      parts.push(
        _translate.instant('DECENT_PROFILE.LIMIT_PRESSURE', {
          value: fmt(_step.limiter.value),
        }),
      );
    }
  }
  if (_step.transition === 'smooth') {
    parts.push(_translate.instant('DECENT_PROFILE.SMOOTH'));
  }
  if (_step.unsupported === 'power') {
    parts.push(_translate.instant('DECENT_PROFILE.UNSUPPORTED_POWER'));
  }
  return parts.join(', ');
}

/** Human readable list of everything that ends a step. */
export function describeDecentStepConditions(
  _translate: TranslateService,
  _step: IDecentStep,
): string[] {
  if (_step.seconds <= 0) {
    return [String(_translate.instant('DECENT_PROFILE.STEP_DISABLED'))];
  }
  const out: string[] = [];
  if (_step.exit) {
    out.push(
      _translate.instant(
        'DECENT_PROFILE.EXIT_' +
          _step.exit.type.toUpperCase() +
          '_' +
          _step.exit.condition.toUpperCase(),
        { value: fmt(_step.exit.value) },
      ),
    );
  }
  if (_step.weight > 0) {
    out.push(
      _translate.instant('DECENT_PROFILE.EXIT_WEIGHT', {
        value: fmt(_step.weight),
      }),
    );
  }
  out.push(
    _translate.instant('DECENT_PROFILE.EXIT_TIME', {
      value: fmt(_step.seconds),
    }),
  );
  if (_step.volume > 0) {
    out.push(
      _translate.instant('DECENT_PROFILE.EXIT_VOLUME', {
        value: fmt(_step.volume),
      }),
    );
  }
  return out;
}

function fmt(_n: number): string {
  if (!Number.isFinite(_n)) {
    return '-';
  }
  return String(Math.round(_n * 10) / 10);
}

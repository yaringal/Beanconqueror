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
  DFlowStyle,
  IDecentProfile,
  IDecentStep,
} from '../../../classes/decent/decentProfile';
import {
  describeDecentStepAction,
  describeDecentStepExits,
} from '../../../classes/decent/decentStepText';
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
    if (this.profile?.dose > 0) {
      this.dose = this.profile.dose;
    }
  }

  public applyFlavour(_value: unknown) {
    const x = Number(_value);
    if (!this.dflowParams || !Number.isFinite(x)) {
      return;
    }
    this.flavour = x;
    this.presetInfo = undefined;
    this.setStyle(undefined);
    this.dflowParams = DFlow.clampParams({
      ...this.dflowParams,
      ...DFlow.flavourParams(x),
      // the ratio moves with the slider (1:2 … 1:2.8 of the dose)
      ...this.stopWeightFor(DFlow.flavourRatio(x)),
    });
    this.emit();
  }

  /** what the last picked preset is and how to dial it in (translation key) */
  public presetInfo: string | undefined;

  public applyPreset(_preset: IDFlowFlavourPreset) {
    if (!this.dflowParams) {
      return;
    }
    this.presetInfo = _preset.info;
    // Damian's own profiles are dialled in for a 6–9 bar peak; the taste
    // presets for the pour's pressure limit
    this.setStyle(
      _preset.id === 'q' || _preset.id === 'la_pavoni' ? _preset.id : undefined,
    );
    this.dflowParams = DFlow.clampParams({
      ...this.dflowParams,
      ..._preset.params,
      ...this.stopWeightFor(_preset.ratio),
    });
    if (_preset.slider !== undefined) {
      this.flavour = _preset.slider;
    }
    this.emit();
  }

  /** the stop weight for a ratio, from the dose field (nothing without both) */
  private stopWeightFor(_ratio: number | undefined): { targetWeight?: number } {
    return _ratio > 0 && this.dose > 0
      ? { targetWeight: DFlow.stopWeightFor(this.dose, _ratio) }
      : {};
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
    if (Number.isFinite(n) && n > 0 && n !== this.dose) {
      this.dose = n;
      if (this.dflowParams && this.editable) {
        this.emit();
      }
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

  private setStyle(_style: DFlowStyle | undefined) {
    const profile = { ...this.profile };
    if (_style) {
      profile.dflow_style = _style;
    } else {
      delete profile.dflow_style;
    }
    this.profile = profile;
  }

  private emit() {
    this.profile = DFlow.applyParams(this.profile, this.dflowParams);
    // the stop weight is for the dose field: another dose keeps the ratio
    this.profile.dose = this.dose;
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

  /** What to do in the step, e.g. "Hold 3 bar". */
  public stepTarget(_step: IDecentStep): string {
    return describeDecentStepAction(this.translate, _step);
  }

  public isLastStep(_step: IDecentStep): boolean {
    return (
      [...this.profile.steps].reverse().find((s) => s.seconds > 0) === _step
    );
  }

  /** Every way the step ends ("Go to the next step when …"). */
  public stepExits(_step: IDecentStep): string[] {
    const lastRunnable = [...this.profile.steps]
      .reverse()
      .find((s) => s.seconds > 0);
    return describeDecentStepExits(this.translate, _step, {
      isLast: _step === lastRunnable,
      stopWeight: this.profile.target_weight,
    });
  }
}

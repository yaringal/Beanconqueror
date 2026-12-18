import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';

import {
  IonButton,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
} from '@ionic/angular/standalone';

import { TranslatePipe } from '@ngx-translate/core';

import {
  DECENT_MACHINE_PRESETS,
  decentMachineFromPreset,
  IDecentMachineSettings,
  normaliseDecentMachine,
} from '../../../classes/decent/decentMachine';

type NumericKey =
  | 'maxFlow'
  | 'minFlow'
  | 'maxPressure'
  | 'fillVolume'
  | 'actuationDelay';

/**
 * Machine settings for following Decent profiles, shown on the preparation
 * (machine) edit page for espresso preparations.
 */
@Component({
  selector: 'decent-machine-settings',
  templateUrl: './decent-machine-settings.component.html',
  imports: [
    FormsModule,
    TranslatePipe,
    IonItem,
    IonLabel,
    IonNote,
    IonInput,
    IonSelect,
    IonSelectOption,
    IonSegment,
    IonSegmentButton,
    IonButton,
  ],
})
export class DecentMachineSettingsComponent implements OnChanges {
  @Input() public machine: IDecentMachineSettings;
  @Output() public machineChange = new EventEmitter<IDecentMachineSettings>();

  public value: IDecentMachineSettings;
  public readonly presets = DECENT_MACHINE_PRESETS;
  public readonly fields: { key: NumericKey; label: string; step: number }[] = [
    { key: 'maxFlow', label: 'DECENT_MACHINE.MAX_FLOW', step: 0.1 },
    { key: 'minFlow', label: 'DECENT_MACHINE.MIN_FLOW', step: 0.1 },
    { key: 'maxPressure', label: 'DECENT_MACHINE.MAX_PRESSURE', step: 0.1 },
    { key: 'fillVolume', label: 'DECENT_MACHINE.FILL_VOLUME', step: 1 },
    {
      key: 'actuationDelay',
      label: 'DECENT_MACHINE.ACTUATION_DELAY',
      step: 0.1,
    },
  ];

  public ngOnChanges() {
    this.value = normaliseDecentMachine(this.machine);
  }

  public presetSource(): string {
    return this.presets.find((p) => p.id === this.value.preset)?.source ?? '';
  }

  public choosePreset(_id: string) {
    const learned = this.value.learnedFillVolume;
    this.value = decentMachineFromPreset(_id);
    // a learned fill volume belongs to this physical machine – keep it
    if (learned !== undefined) {
      this.value.learnedFillVolume = learned;
    }
    this.emit();
  }

  public setControl(_control: string) {
    if (_control === 'manual' || _control === 'automatic') {
      this.value = { ...this.value, control: _control };
      this.emit();
    }
  }

  public setNumber(_key: NumericKey, _raw: string | number | null | undefined) {
    const n = parseFloat(String(_raw).replace(',', '.'));
    if (!Number.isFinite(n)) {
      return;
    }
    this.value = { ...this.value, [_key]: n };
    this.emit();
  }

  public forgetLearnedFill() {
    const next = { ...this.value };
    delete next.learnedFillVolume;
    this.value = next;
    this.emit();
  }

  private emit() {
    this.value = normaliseDecentMachine(this.value);
    this.machineChange.emit(this.value);
  }
}

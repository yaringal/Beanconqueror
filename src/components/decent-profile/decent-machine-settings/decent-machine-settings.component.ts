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
  IonButton,
  IonInput,
  IonItem,
  IonLabel,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSelect,
  IonSelectOption,
  IonToggle,
} from '@ionic/angular/standalone';

import { TranslatePipe, TranslateService } from '@ngx-translate/core';

import {
  DECENT_FILL_REACH,
  decentFillModel,
  decentFillPoints,
  decentRobustFills,
} from '../../../classes/decent/decentFillModel';
import { decentLearnedValue } from '../../../classes/decent/decentLearning';
import {
  DECENT_CALIBRATION_KEYS,
  DECENT_MACHINE_USER_PRESETS,
  decentEffectiveMachine,
  decentForgetBean,
  decentForgetKeys,
  DecentLearnedKey,
  decentMachineFromPreset,
  IDecentMachineSettings,
  normaliseDecentMachine,
} from '../../../classes/decent/decentMachine';
import { UIBeanStorage } from '../../../services/uiBeanStorage';
import { UIBrewStorage } from '../../../services/uiBrewStorage';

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
  styleUrl: './decent-machine-settings.component.scss',
  imports: [
    FormsModule,
    TranslatePipe,
    IonItem,
    IonLabel,
    IonNote,
    IonToggle,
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
  /** Beanconqueror preparation type (picks the preset to start from). */
  @Input() public preparationType: string;
  @Output() public machineChange = new EventEmitter<IDecentMachineSettings>();

  public value: IDecentMachineSettings;
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiBeanStorage = inject(UIBeanStorage);
  private readonly translate = inject(TranslateService);
  public readonly presets = DECENT_MACHINE_USER_PRESETS;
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
    this.value = normaliseDecentMachine(this.machine, this.preparationType);
  }

  public presetSource(): string {
    return this.presets.find((p) => p.id === this.value.preset)?.source ?? '';
  }

  public choosePreset(_id: string) {
    const learned = this.value.learnedFillVolume;
    const stops = this.value.learned;
    const useLearned = this.value.useLearned;
    this.value = decentMachineFromPreset(_id);
    // what was learned belongs to this physical machine (and its person) –
    // keep it
    if (learned !== undefined) {
      this.value.learnedFillVolume = learned;
    }
    if (stops) {
      this.value.learned = stops;
      this.value.useLearned = useLearned;
    }
    this.emit();
  }

  public setNumber(_key: NumericKey, _raw: string | number | null | undefined) {
    const n = parseFloat(String(_raw).replace(',', '.'));
    if (!Number.isFinite(n)) {
      return;
    }
    this.value = { ...this.value, [_key]: n };
    this.emit();
  }

  /** Edit the flow at one paddle / valve position */
  public setPosition(_i: number, _raw: string | number | null | undefined) {
    const n = parseFloat(String(_raw).replace(',', '.'));
    if (!Number.isFinite(n) || !this.value.positions?.[_i]) {
      return;
    }
    const positions = this.value.positions.map((p, i) =>
      i === _i ? { ...p, flow: n } : p,
    );
    this.value = { ...this.value, positions: positions };
    this.emit();
  }

  /**
   * The water before the pressure builds, by grind and dose: the saved
   * shots, the prediction from them, and where shots are missing.
   */
  public fillByGrind():
    | {
        how: string;
        beans: { uuid: string; name: string; lines: string[]; note: string }[];
        notes: string[];
      }
    | undefined {
    let model: ReturnType<typeof decentFillModel>;
    try {
      model = decentFillModel(
        decentFillPoints(this.value, (_id) =>
          this.uiBrewStorage.getEntryByUUID(_id),
        ),
      );
    } catch {
      return undefined;
    }
    if (!model) return undefined;
    const t = (_k: string, _p?: object) =>
      this.translate.instant('DECENT_MACHINE.FILL_GRIND_' + _k, _p);
    const f1 = (_v: number) => (Math.round(_v * 10) / 10).toString();
    const beanName = (_uuid: string) => {
      try {
        return (
          (_uuid && this.uiBeanStorage.getEntryByUUID(_uuid)?.name) ||
          t('NO_BEAN')
        );
      } catch {
        return t('NO_BEAN');
      }
    };
    const reach = DECENT_FILL_REACH;
    const beans = model.beans.map((b) => {
      const lines = model.cells
        .filter((c) => c.bean === b.bean)
        .map((c) =>
          t('CELL', {
            grind: c.grind,
            dose: Number.isFinite(c.dose) ? ' · ' + c.dose + ' g' : '',
            fill: f1(c.fill),
            spread: c.spread !== undefined ? ' ±' + f1(c.spread) : '',
            shots: t(c.n === 1 ? 'ONE_SHOT' : 'SHOTS', { n: c.n }),
          }),
        );
      const avg = f1(
        b.levels.reduce((x, l) => x + l.fill * l.n, 0) / Math.max(1, b.n),
      );
      let note: string;
      if (b.levels.length > 1) {
        note = t('BEAN_CURVE', {
          lo: b.grinds[0] - reach,
          hi: b.grinds[1] + reach,
          avg: avg,
        });
      } else if (model.perGrind !== undefined) {
        note = t('BEAN_ONE_SHARED', {
          grind: b.grinds[0],
          avg: avg,
          lo: b.grinds[0] - reach,
          hi: b.grinds[0] + reach,
        });
      } else {
        note = t('BEAN_ONE', { grind: b.grinds[0], avg: avg });
      }
      return { uuid: b.bean, name: beanName(b.bean), lines, note };
    });
    const notes: string[] = [];
    notes.push(
      model.perGrind !== undefined
        ? t('SHARED', {
            per: f1(Math.abs(model.perGrind)),
            max: f1(2 * Math.abs(model.perGrind)),
            dir: t(model.perGrind >= 0 ? 'COARSER' : 'FINER'),
          })
        : t('NO_SHARED'),
    );
    if (model.perDose !== undefined) {
      notes.push(t('FIT_DOSE', { per: f1(model.perDose) }));
    }
    notes.push(t('NEW_BEAN', { fill: f1(model.median) }));
    if (!model.cells.some((c) => c.n >= 2)) notes.push(t('REPEAT'));
    const doses = new Set(
      model.cells.map((c) => c.dose).filter(Number.isFinite),
    );
    if (doses.size === 1) {
      notes.push(t('ONE_DOSE', { dose: [...doses][0] }));
    }
    const noGrind = model.n - model.cells.reduce((s, c) => s + c.n, 0);
    if (noGrind > 0) notes.push(t('NO_GRIND', { n: noGrind }));
    if (model.dropped.length) {
      notes.push(
        t('DROPPED', {
          values: model.dropped.map((p) => f1(p.fill)).join(', '),
        }),
      );
    }
    return { how: t('HOW', { reach: reach }), beans, notes };
  }

  /** What was measured on this machine, as used (decentEffectiveMachine). */
  public learnedList(): {
    key: string;
    value: string;
    n: number;
    limit?: string;
    first?: string;
  }[] {
    const l = this.value.learned;
    if (!l) return [];
    const eff = decentEffectiveMachine({ ...this.value, useLearned: true });
    const rows: {
      key: string;
      value: string;
      n: number;
      limit?: string;
      first?: string;
    }[] = [];
    const add = (_k: DecentLearnedKey, _v: number, _unit: string) => {
      const n = l[_k]?.length ?? 0;
      if (!n) return;
      // as used, then the range of what was measured
      // (fills gone wrong are left out of what is used: and of the range)
      const m =
        _k === 'fillVolume'
          ? decentRobustFills(l[_k] ?? [])
          : (l[_k] ?? []).filter(Number.isFinite);
      const range =
        m.length > 1
          ? ` (${Math.min(...m).toFixed(1)}–${Math.max(...m).toFixed(1)})`
          : '';
      // measured once: halfway between it and the setting is used (one
      // reading may be off) – say what was measured, and what is used
      if (m.length === 1 && Math.abs(_v - m[0]) > 0.05) {
        rows.push({
          key: _k,
          value: m[0].toFixed(1) + ' ' + _unit,
          n: n,
          first: _v.toFixed(1) + ' ' + _unit,
        });
        return;
      }
      // measured beyond the model's limits: say what was measured, and the
      // limit used in its place
      if (
        m.length > 1 &&
        (_v < Math.min(...m) - 0.05 || _v > Math.max(...m) + 0.05)
      ) {
        const measured = decentLearnedValue(m, _v);
        rows.push({
          key: _k,
          value: measured.toFixed(1) + ' ' + _unit + range,
          n: n,
          limit: _v.toFixed(1) + ' ' + _unit,
        });
        return;
      }
      rows.push({ key: _k, value: _v.toFixed(1) + ' ' + _unit + range, n: n });
    };
    const pos = (_at: number) =>
      eff.positions?.find((p) => p.at === _at)?.flow ?? 0;
    const med = (_k: DecentLearnedKey) => decentLearnedValue(l[_k], NaN);
    add('delay', eff.actuationDelay, 's');
    add('maxFlow', eff.maxFlow, 'g/s');
    add('pos75', pos(0.75), 'g/s');
    add('pos50', pos(0.5), 'g/s');
    add('pos25', pos(0.25), 'g/s');
    add('minFlow', eff.minFlow, 'g/s');
    add('flowLag', eff.learnedFlowLag ?? 0, 's');
    add('flowCutLag', eff.learnedFlowCutLag ?? 0, 's');
    add('maxPressure', eff.maxPressure, 'bar');
    add('airVolume', eff.learnedAirVolume ?? 0, 'ml');
    add('deadVolume', med('deadVolume'), 'ml');
    add('groupVent', med('groupVent'), 's');
    add('ventTau', eff.learnedVentTau ?? 0, 's');
    add('fillVolume', eff.learnedFillVolume ?? 0, 'ml');
    // the puck calibration: what ½ open passes with 6 bar on the puck, by
    // the fitted curve – then how well the curve fits the run
    if (l.valveExp?.length && eff.learnedValveExp !== undefined) {
      const half = pos(0.5);
      const pm = eff.maxPressure;
      const q =
        pm > 6 ? half * Math.pow((pm - 6) / pm, eff.learnedValveExp) : 0;
      rows.push({
        key: 'valveExp',
        value: `${q.toFixed(1)} g/s (exponent ${eff.learnedValveExp.toFixed(2)})`,
        n: l.valveExp.length,
      });
    }
    add('valveRms', med('valveRms'), 'g/s');
    add('valveRepeat', med('valveRepeat'), 'g/s');
    // how each position given for the pre-infusion hold went
    // (per saved brew: a deleted brew's go is gone with it)
    const told: number[] = [];
    const how: number[] = [];
    for (const b of Object.values(this.value.learnedBy ?? {})) {
      if (b.preHoldTold?.length && b.preHoldOutcome?.length) {
        told.push(b.preHoldTold[0]);
        how.push(b.preHoldOutcome[0]);
      }
    }
    if (told.length && told.length === how.length) {
      const names: Record<number, string> = {
        0.25: '¼',
        0.5: '½',
        0.75: '¾',
        1: 'full',
      };
      const words: Record<number, string> = {
        1: 'too open',
        0: 'right',
        [-1]: 'too closed',
      };
      const parts: string[] = [];
      for (const at of [0.25, 0.5, 0.75, 1]) {
        const mine = how.filter((_o, i) => told[i] === at);
        if (!mine.length) continue;
        const counts = [1, 0, -1]
          .map((o) => [o, mine.filter((x) => x === o).length])
          .filter(([, c]) => c > 0)
          .map(([o, c]) => `${words[o]} ${c}×`);
        parts.push(`${names[at]}: ${counts.join(', ')}`);
      }
      rows.push({
        key: 'preHoldHistory',
        value: parts.join(' · '),
        n: told.length,
      });
    }
    // a paddle position: by its name
    if (l.preHoldPos?.length) {
      const at = eff.learnedPreHoldPos ?? 0.25;
      rows.push({
        key: 'preHoldPos',
        value:
          at >= 1 ? 'full' : ({ 0.25: '¼', 0.5: '½', 0.75: '¾' }[at] ?? ''),
        n: l.preHoldPos.length,
      });
    }
    return rows;
  }

  /**
   * The learned value used in place of a setting (switch on and measured),
   * e.g. "6.2 g/s" – the setting stays as the fallback.
   */
  public learnedInUse(_key: NumericKey): string {
    const key: Partial<Record<NumericKey, DecentLearnedKey>> = {
      maxFlow: 'maxFlow',
      minFlow: 'minFlow',
      maxPressure: 'maxPressure',
      actuationDelay: 'delay',
    };
    const k = key[_key];
    const l = this.value.learned;
    if (!k || this.value.useLearned === false || !l?.[k]?.length) return '';
    const eff = decentEffectiveMachine(this.value);
    const unit =
      _key === 'actuationDelay' ? 's' : _key === 'maxPressure' ? 'bar' : 'g/s';
    return `${(eff[_key] as number).toFixed(1)} ${unit}`;
  }

  public learnedPositionInUse(_at: number): string {
    const k = (
      { 0.25: 'pos25', 0.5: 'pos50', 0.75: 'pos75' } as Record<
        number,
        DecentLearnedKey
      >
    )[_at];
    const l = this.value.learned;
    if (!k || this.value.useLearned === false || !l?.[k]?.length) return '';
    const p = decentEffectiveMachine(this.value).positions?.find(
      (x) => x.at === _at,
    );
    return p ? `${p.flow.toFixed(1)} g/s` : '';
  }

  /**
   * What was learned, by where it came from: each calibration, then the
   * shots (each value with its own Forget) – the reaction time comes from all of them
   * and is shown with the shots.
   */
  public learnedGroups(): {
    kind: 'water' | 'blind' | 'puck' | 'shots';
    rows: ReturnType<DecentMachineSettingsComponent['learnedList']>;
  }[] {
    const rows = this.learnedList();
    const of = (_k: string) =>
      (
        Object.keys(DECENT_CALIBRATION_KEYS) as ('water' | 'blind' | 'puck')[]
      ).find((c) => (DECENT_CALIBRATION_KEYS[c] as string[]).includes(_k)) ??
      'shots';
    return (['water', 'blind', 'puck', 'shots'] as const)
      .map((kind) => ({ kind, rows: rows.filter((r) => of(r.key) === kind) }))
      .filter((g) => g.rows.length);
  }

  /** forget one row of what was learned (its measurements only) */
  public forgetRow(_key: string) {
    const keys: Record<string, DecentLearnedKey[]> = {
      preHoldHistory: ['preHoldTold', 'preHoldOutcome'],
    };
    const next = JSON.parse(JSON.stringify(this.value));
    if (!decentForgetKeys(next, keys[_key] ?? [_key as DecentLearnedKey])) {
      return;
    }
    this.value = next;
    this.emit();
  }

  public setUseLearned(_on: boolean) {
    this.value = { ...this.value, useLearned: _on };
    this.emit();
  }

  /** forget what a bean's shots taught about the bean (its fills) */
  public forgetBean(_bean: string) {
    const next = JSON.parse(JSON.stringify(this.value));
    if (
      decentForgetBean(next, _bean, (_id) =>
        this.uiBrewStorage.getEntryByUUID(_id),
      )
    ) {
      this.value = next;
      this.emit();
    }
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

import { inject, Injectable } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import {
  BUILT_IN_DECENT_CLEANING,
  BUILT_IN_DECENT_PROFILES,
  DECENT_REFERENCE_DOSE,
  RETIRED_BUILT_IN_DECENT_PROFILE_IDS,
} from '../classes/decent/builtInDecentProfiles';
import {
  DECENT_CALIBRATION_IDS,
  DecentCalibrationKind,
  decentCalibrationProfile,
} from '../classes/decent/decentCalibration';
import { normaliseDecentMachine } from '../classes/decent/decentMachine';
import { IDecentProfile } from '../classes/decent/decentProfile';
import { DecentProfileGraph } from '../classes/decent/decentProfileGraph';
import { DecentProfileParser } from '../classes/decent/decentProfileParser';
import { DFlow } from '../classes/decent/dFlow';
import { Graph } from '../classes/graph/graph';
import { REFERENCE_GRAPH_TYPE } from '../enums/brews/referenceGraphType';
import { UIBrewStorage } from './uiBrewStorage';
import { UIFileHelper } from './uiFileHelper';
import { UIGraphHelper } from './uiGraphHelper';
import { UIGraphStorage } from './uiGraphStorage.service';
import { UISettingsStorage } from './uiSettingsStorage';

const SEEDED_KEY = 'beanconqueror_decent_builtin_profiles_seeded';
/**
 * Retired built-ins that were read-only (never changed by the person): removed
 * unless a brew uses them.
 */
const READ_ONLY_RETIRED_IDS = ['dflow-default'];

/** the three D-Flow built-ins, one per taste preset */
const DFLOW_BUILT_INS: {
  id: string;
  preset: 'chocolate' | 'balanced' | 'fruit';
  forKey: string;
}[] = [
  {
    id: 'dflow-chocolate',
    preset: 'chocolate',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_DFLOW_CHOCOLATE',
  },
  {
    id: 'dflow-balanced',
    preset: 'balanced',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_DFLOW_BALANCED',
  },
  {
    id: 'dflow-fruit',
    preset: 'fruit',
    forKey: 'DECENT_PROFILE.BUILTIN_FOR_DFLOW_FRUIT',
  },
];
/** built-in ids that replace a retired id of the same profile */
const SUPERSEDES: Record<string, string[]> = {
  'decent-milky-flow': ['buckman-milky'],
};

interface ICandidate {
  id: string;
  profile: IDecentProfile;
  name: string;
  note: string;
}

/**
 * Adds the Decent profiles that come with Beanconqueror (Decent's
 * recommended profiles plus D-Flow / default) as graphs, so they can be
 * followed straight away. They are read-only and can't be deleted (the graph
 * card offers neither): each start keeps their name, note and profile those
 * of this version, and adds back one that is missing. Names say who made the
 * profile and what it is for.
 */
@Injectable({
  providedIn: 'root',
})
export class DecentBuiltInProfilesService {
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiBrewStorage = inject(UIBrewStorage);
  private readonly uiFileHelper = inject(UIFileHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);
  private running: Promise<number> | undefined = undefined;

  /** Add / update built-in profiles. Returns how many graphs changed. */
  public ensure(): Promise<number> {
    if (this.running === undefined) {
      this.running = this.sync().finally(() => {
        this.running = undefined;
      });
    }
    return this.running;
  }

  private candidates(): ICandidate[] {
    const list: ICandidate[] = [];
    for (const d of DFLOW_BUILT_INS) {
      const dflow = DFlow.presetProfile(d.preset);
      dflow.builtin_id = d.id;
      list.push({
        id: d.id,
        profile: dflow,
        name: this.name(dflow.title, 'Damian Brakel', d.forKey),
        note: this.tr('DECENT_PROFILE.BUILTIN_NOTE_DFLOW'),
      });
    }
    // calibration runs (decentCalibration): learn the machine and the person
    for (const kind of ['water', 'blind', 'puck'] as DecentCalibrationKind[]) {
      const profile = decentCalibrationProfile(kind);
      list.push({
        id: DECENT_CALIBRATION_IDS[kind],
        profile: profile,
        name: this.name(
          profile.title,
          'Beanconqueror',
          kind === 'water'
            ? 'DECENT_PROFILE.BUILTIN_FOR_CALIBRATE_WATER'
            : kind === 'blind'
              ? 'DECENT_PROFILE.BUILTIN_FOR_CALIBRATE_BLIND'
              : 'DECENT_PROFILE.BUILTIN_FOR_CALIBRATE_PUCK',
        ),
        note: this.tr(
          kind === 'puck'
            ? 'DECENT_PROFILE.BUILTIN_NOTE_CALIBRATE_PUCK'
            : 'DECENT_PROFILE.BUILTIN_NOTE_CALIBRATE',
        ),
      });
    }
    for (const entry of [
      ...BUILT_IN_DECENT_PROFILES,
      ...BUILT_IN_DECENT_CLEANING,
    ]) {
      const profile = DecentProfileParser.parseText(entry.tcl);
      if (!profile?.steps?.length) {
        continue;
      }
      profile.builtin_id = entry.id;
      if (entry.says) {
        for (const step of profile.steps) {
          step.say = step.pressure > 0 ? entry.says.pressure : entry.says.pause;
        }
      }
      let note = this.tr('DECENT_PROFILE.BUILTIN_NOTE', {
        credit: entry.credit,
        origin: entry.origin,
        source: entry.source,
      });
      if (!(profile.target_weight > 0) && entry.stopWeight > 0) {
        profile.target_weight = entry.stopWeight;
        note +=
          '\n' +
          this.tr('DECENT_PROFILE.BUILTIN_NOTE_STOP_WEIGHT', {
            weight: entry.stopWeight,
            reason: entry.stopWeightReason,
          });
      }
      // the stop weight from the ratio, for Decent's usual dose: another
      // dose keeps the ratio (decentStopWeightForDose)
      if (entry.ratio > 0) {
        profile.dose = DECENT_REFERENCE_DOSE;
        profile.target_weight = Math.round(DECENT_REFERENCE_DOSE * entry.ratio);
        note +=
          '\n' +
          this.tr('DECENT_PROFILE.BUILTIN_NOTE_RATIO', {
            ratio: entry.ratio,
            weight: profile.target_weight,
            dose: DECENT_REFERENCE_DOSE,
            source: entry.ratioSource,
          });
      }
      list.push({
        id: entry.id,
        profile: profile,
        name: this.name(profile.title, entry.credit, entry.forKey),
        note: note,
      });
    }
    return list;
  }

  /** "Rao Allongé · Scott Rao · light roasts, long and fruity" */
  private name(_title: string, _credit: string, _forKey: string): string {
    // "* " marks the profiles that come with Beanconqueror
    return ['* ' + _title, _credit, this.tr(_forKey)].join(' · ');
  }

  private async sync(): Promise<number> {
    const seeded = new Set<string>(this.readSeeded());
    const graphs = this.uiGraphStorage.getAllEntries();
    const byId = new Map<string, Graph>();
    for (const g of graphs) {
      const id = g.decent_profile?.builtin_id;
      if (id) {
        byId.set(id, g);
      }
    }
    let changed = 0;

    // profiles that are no longer included: remove the ones that are still
    // exactly as added and that no brew uses
    const usedUuids = new Set<string>(
      this.uiBrewStorage
        .getAllEntries()
        .filter(
          (b) => b.reference_flow_profile?.type === REFERENCE_GRAPH_TYPE.GRAPH,
        )
        .map((b) => b.reference_flow_profile.uuid),
    );
    for (const id of RETIRED_BUILT_IN_DECENT_PROFILE_IDS) {
      const g = byId.get(id);
      if (
        g &&
        (g.name === g.decent_profile?.title ||
          READ_ONLY_RETIRED_IDS.includes(id)) &&
        !usedUuids.has(g.config.uuid)
      ) {
        try {
          if (g.flow_profile) {
            await this.uiFileHelper.deleteInternalFile(g.flow_profile);
          }
        } catch (ex) {
          // the preview file may not exist
        }
        try {
          await this.uiGraphStorage.removeByObject(g);
          changed++;
        } catch (ex) {
          // keep it
        }
      }
    }

    let added = 0;
    for (const c of this.candidates()) {
      const existing = byId.get(c.id);
      if (existing) {
        // read-only: it stays as this version has it
        const sameProfile =
          JSON.stringify(existing.decent_profile) === JSON.stringify(c.profile);
        if (
          existing.name !== c.name ||
          existing.note !== c.note ||
          !sameProfile
        ) {
          existing.name = c.name;
          existing.note = c.note;
          existing.decent_profile = c.profile;
          try {
            if (!sameProfile) {
              await this.savePreview(existing);
            }
            await this.uiGraphStorage.update(existing);
            changed++;
          } catch (ex) {
            // try again next time
          }
        }
        seeded.add(c.id);
        continue;
      }
      // an earlier version's copy of the same profile that was kept (changed
      // or used by a brew) stands in for it
      const keptOld = (SUPERSEDES[c.id] || []).some((old) =>
        this.uiGraphStorage
          .getAllEntries()
          .some((g) => g.decent_profile?.builtin_id === old),
      );
      // (one deleted before built-ins were read-only comes back)
      if (keptOld) {
        continue;
      }
      try {
        const graph = new Graph();
        graph.name = c.name;
        graph.note = c.note;
        graph.decent_profile = c.profile;
        const stored: Graph = await this.uiGraphStorage.add(graph);
        try {
          await this.savePreview(stored);
          await this.uiGraphStorage.update(stored);
        } catch (ex) {
          // the preview file is optional – the profile itself is stored
        }
        seeded.add(c.id);
        added++;
      } catch (ex) {
        // try again next time
      }
    }
    this.writeSeeded([...seeded]);
    if (added > 0) {
      // the profiles can be managed (or deleted) in the graph section
      const settings = this.uiSettingsStorage.getSettings();
      if (settings?.show_graph_section === false) {
        settings.show_graph_section = true;
        await this.uiSettingsStorage.update(settings);
      }
    }
    return added + changed;
  }

  /** The profile's preview shot, as the graph's flow file. */
  private async savePreview(_graph: Graph) {
    _graph.flow_profile = await this.uiGraphHelper.saveGraph(
      _graph.config.uuid,
      DecentProfileGraph.toPreviewBrewFlow(_graph.decent_profile, {
        machine: normaliseDecentMachine(undefined),
      }),
    );
  }

  private tr(_key: string, _params?: object): string {
    return String(this.translate.instant(_key, _params));
  }

  private readSeeded(): string[] {
    try {
      const raw = window.localStorage.getItem(SEEDED_KEY);
      const list: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(list)
        ? list.filter((id): id is string => typeof id === 'string')
        : [];
    } catch (ex) {
      return [];
    }
  }

  private writeSeeded(_ids: string[]) {
    try {
      window.localStorage.setItem(SEEDED_KEY, JSON.stringify(_ids));
    } catch (ex) {
      // storage unavailable: profiles may be offered again, never duplicated
    }
  }
}

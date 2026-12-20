import { inject, Injectable } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import {
  BUILT_IN_DECENT_PROFILES,
  RETIRED_BUILT_IN_DECENT_PROFILE_IDS,
} from '../classes/decent/builtInDecentProfiles';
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
const DFLOW_ID = 'dflow-default';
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
    const dflow = DFlow.defaultProfile();
    dflow.builtin_id = DFLOW_ID;
    list.push({
      id: DFLOW_ID,
      profile: dflow,
      name: this.name(
        dflow.title,
        'Damian Brakel',
        'DECENT_PROFILE.BUILTIN_FOR_DFLOW',
      ),
      note: this.tr('DECENT_PROFILE.BUILTIN_NOTE_DFLOW'),
    });
    for (const entry of BUILT_IN_DECENT_PROFILES) {
      const profile = DecentProfileParser.parseText(entry.tcl);
      if (!profile?.steps?.length) {
        continue;
      }
      profile.builtin_id = entry.id;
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
    return [_title, _credit, this.tr(_forKey)].join(' · ');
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
        g.name === g.decent_profile?.title &&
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

    // someone who already made a D-Flow / default does not need a second one
    const hasOwnDFlowDefault = graphs.some(
      (g) =>
        g.decent_profile?.title === 'D-Flow / default' &&
        !g.decent_profile?.builtin_id,
    );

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
      if (keptOld || (c.id === DFLOW_ID && hasOwnDFlowDefault)) {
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

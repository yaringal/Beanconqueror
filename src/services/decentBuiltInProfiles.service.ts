import { inject, Injectable } from '@angular/core';

import { TranslateService } from '@ngx-translate/core';

import { BUILT_IN_DECENT_PROFILES } from '../classes/decent/builtInDecentProfiles';
import { normaliseDecentMachine } from '../classes/decent/decentMachine';
import { IDecentProfile } from '../classes/decent/decentProfile';
import { DecentProfileGraph } from '../classes/decent/decentProfileGraph';
import { DecentProfileParser } from '../classes/decent/decentProfileParser';
import { DFlow } from '../classes/decent/dFlow';
import { Graph } from '../classes/graph/graph';
import { UIGraphHelper } from './uiGraphHelper';
import { UIGraphStorage } from './uiGraphStorage.service';
import { UISettingsStorage } from './uiSettingsStorage';

const SEEDED_KEY = 'beanconqueror_decent_builtin_profiles_seeded';
const DFLOW_ID = 'dflow-default';

/**
 * Adds the Decent profiles that come with Beanconqueror (A-Flow, Gagné's
 * adaptive, Rao's, Buckman's flow profiles and D-Flow / default) as graphs,
 * so they can be followed straight away. Each profile is added once; a
 * profile the person deletes is not added again.
 */
@Injectable({
  providedIn: 'root',
})
export class DecentBuiltInProfilesService {
  private readonly uiGraphStorage = inject(UIGraphStorage);
  private readonly uiGraphHelper = inject(UIGraphHelper);
  private readonly uiSettingsStorage = inject(UISettingsStorage);
  private readonly translate = inject(TranslateService);
  private running: Promise<number> | undefined = undefined;

  /** Add missing built-in profiles. Returns how many were added. */
  public ensure(): Promise<number> {
    if (this.running === undefined) {
      this.running = this.seed().finally(() => {
        this.running = undefined;
      });
    }
    return this.running;
  }

  private async seed(): Promise<number> {
    const seeded = new Set<string>(this.readSeeded());
    const existing = new Set<string>(
      this.uiGraphStorage
        .getAllEntries()
        .map((g) => g.decent_profile?.builtin_id)
        .filter((id) => !!id),
    );
    const candidates: { id: string; profile: IDecentProfile; note: string }[] =
      [];

    // someone who already made a D-Flow / default does not need a second one
    const hasDFlowDefault = this.uiGraphStorage
      .getAllEntries()
      .some((g) => g.decent_profile?.title === 'D-Flow / default');
    if (!seeded.has(DFLOW_ID) && !existing.has(DFLOW_ID) && !hasDFlowDefault) {
      const profile = DFlow.defaultProfile();
      profile.builtin_id = DFLOW_ID;
      candidates.push({
        id: DFLOW_ID,
        profile: profile,
        note: this.tr('DECENT_PROFILE.BUILTIN_NOTE_DFLOW'),
      });
    }
    for (const entry of BUILT_IN_DECENT_PROFILES) {
      if (seeded.has(entry.id) || existing.has(entry.id)) {
        continue;
      }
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
      candidates.push({ id: entry.id, profile: profile, note: note });
    }

    let added = 0;
    for (const c of candidates) {
      try {
        const graph = new Graph();
        graph.name = c.profile.title;
        graph.note = c.note;
        graph.decent_profile = c.profile;
        const stored: Graph = await this.uiGraphStorage.add(graph);
        try {
          stored.flow_profile = await this.uiGraphHelper.saveGraph(
            stored.config.uuid,
            DecentProfileGraph.toPreviewBrewFlow(c.profile, {
              machine: normaliseDecentMachine(undefined),
            }),
          );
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
    if (added > 0) {
      this.writeSeeded([...seeded]);
      // the profiles can be managed (or deleted) in the graph section
      const settings = this.uiSettingsStorage.getSettings();
      if (settings?.show_graph_section === false) {
        settings.show_graph_section = true;
        await this.uiSettingsStorage.update(settings);
      }
    }
    return added;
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

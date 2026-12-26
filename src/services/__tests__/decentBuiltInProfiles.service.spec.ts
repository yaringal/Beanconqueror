import { TestBed } from '@angular/core/testing';

import { TranslateService } from '@ngx-translate/core';

import { BUILT_IN_DECENT_PROFILES } from '../../classes/decent/builtInDecentProfiles';
import { Graph } from '../../classes/graph/graph';
import { DecentBuiltInProfilesService } from '../decentBuiltInProfiles.service';
import { UIBrewStorage } from '../uiBrewStorage';
import { UIFileHelper } from '../uiFileHelper';
import { UIGraphHelper } from '../uiGraphHelper';
import { UIGraphStorage } from '../uiGraphStorage.service';
import { UISettingsStorage } from '../uiSettingsStorage';

describe('DecentBuiltInProfilesService', () => {
  let graphs: Graph[];
  let service: DecentBuiltInProfilesService;
  const builtIns = () => graphs.filter((g) => g.decent_profile?.builtin_id);

  beforeEach(() => {
    graphs = [];
    let n = 0;
    window.localStorage.removeItem(
      'beanconqueror_decent_builtin_profiles_seeded',
    );
    TestBed.configureTestingModule({
      providers: [
        {
          provide: UIGraphStorage,
          useValue: {
            getAllEntries: () => graphs,
            add: (g: Graph) => {
              g.config.uuid = 'g' + n++;
              graphs.push(g);
              return Promise.resolve(g);
            },
            update: () => Promise.resolve(true),
            removeByObject: (g: Graph) => {
              graphs = graphs.filter((x) => x !== g);
              return Promise.resolve();
            },
          },
        },
        {
          provide: UIGraphHelper,
          useValue: {
            saveGraph: (uuid: string) => Promise.resolve(uuid + '.json'),
          },
        },
        { provide: UIBrewStorage, useValue: { getAllEntries: () => [] } },
        {
          provide: UIFileHelper,
          useValue: { deleteInternalFile: () => Promise.resolve() },
        },
        {
          provide: UISettingsStorage,
          useValue: {
            getSettings: () => ({}),
            update: () => Promise.resolve(),
          },
        },
        { provide: TranslateService, useValue: { instant: (k: string) => k } },
      ],
    });
    service = TestBed.inject(DecentBuiltInProfilesService);
  });

  it('adds the profiles that come with Beanconqueror', async () => {
    await service.ensure();
    // three D-Flow profiles (chocolate & body, balanced, fruit & clarity)
    // plus Decent's recommended profiles
    expect(builtIns().length).toBe(BUILT_IN_DECENT_PROFILES.length + 3 + 2 + 1); // D-Flow ×3, calibration ×2, cleaning
    const titles = builtIns().map((g) => g.decent_profile.title);
    expect(titles).toContain('D-Flow / balanced');
    expect(titles).not.toContain('D-Flow / default');
    // their names start with "* "
    for (const g of builtIns()) {
      expect(g.name.startsWith('* ')).toBeTrue();
    }
    // balanced: 43 g from 18 g (1:2.4)
    const balanced = builtIns().find(
      (g) => g.decent_profile.title === 'D-Flow / balanced',
    );
    expect(balanced.decent_profile.target_weight).toBe(43);
  });

  it('keeps them as this version has them (read-only)', async () => {
    await service.ensure();
    const g = builtIns()[1];
    const name = g.name;
    const title = g.decent_profile.title;
    g.name = 'mine now';
    g.decent_profile = { ...g.decent_profile, title: 'changed' };
    await service.ensure();
    expect(g.name).toBe(name);
    expect(g.decent_profile.title).toBe(title);
  });

  it('adds back one that was deleted', async () => {
    await service.ensure();
    const gone = builtIns()[1].decent_profile.builtin_id;
    graphs = graphs.filter((g) => g.decent_profile?.builtin_id !== gone);
    await service.ensure();
    expect(
      builtIns().some((g) => g.decent_profile.builtin_id === gone),
    ).toBeTrue();
  });
});

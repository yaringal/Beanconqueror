import { BUILT_IN_DECENT_PROFILES } from '../builtInDecentProfiles';
import {
  decentDialInAdvice,
  decentDialInGuide,
  decentDialInId,
  IDecentShotSample,
} from '../decentDialIn';
import { decentMachineFromPreset } from '../decentMachine';
import { IDecentProfile } from '../decentProfile';
import { DecentProfileParser } from '../decentProfileParser';
import { DecentProfileTracker } from '../decentProfileTracker';
import { DecentShotModel } from '../decentShotModel';
import { DFlow } from '../dFlow';

function builtIn(_id: string): IDecentProfile {
  const entry = BUILT_IN_DECENT_PROFILES.find((e) => e.id === _id);
  const p = DecentProfileParser.parseText(entry.tcl);
  p.builtin_id = _id;
  return p;
}

/** a shot: `_n` samples a second, values from the callbacks */
function shot(
  _seconds: number,
  _f: (t: number) => Partial<IDecentShotSample>,
): IDecentShotSample[] {
  const out: IDecentShotSample[] = [];
  for (let t = 0; t <= _seconds; t += 0.5) {
    out.push({ t, step: 0, ..._f(t) });
  }
  return out;
}

describe('Decent dial-in notes', () => {
  it('has a card for every profile that comes with Beanconqueror', () => {
    const profiles = [
      DFlow.defaultProfile(),
      ...BUILT_IN_DECENT_PROFILES.map((e) => builtIn(e.id)),
    ];
    for (const p of profiles) {
      const g = decentDialInGuide(p);
      expect(g).withContext(p.title).toBeDefined();
      expect(g.lines.length).toBeGreaterThan(1);
      expect(g.credit).toContain('decentespresso.com');
      expect(g.taste.length).toBeGreaterThan(0);
      // numbers stay with their units
      expect(g.lines.map((l) => l.text).join(' ')).not.toMatch(
        /\d (s|bar|g\/s)\b/,
      );
    }
  });

  it('recognises an imported copy by its title, and nothing else', () => {
    const p = builtIn('decent-gentle-sweet');
    delete p.builtin_id;
    expect(decentDialInId(p)).toBe('gentle');
    p.title = 'My own profile';
    expect(decentDialInId(p)).toBeUndefined();
  });

  it('milk-drink profile: judges the peak pressure, or the time', () => {
    const p = builtIn('decent-milky-flow');
    const low = shot(28, (t) => ({ step: 2, pressure: 4.5, weight: t }));
    expect(decentDialInAdvice(p, low, { byWeight: true })).toContain(
      'grind finer',
    );
    // the peak is the end of the fast fill once it drips (a real Milky shot:
    // 7 bar there, then ~2 bar while it pours at 1.2 g/s)
    const fillPeak = shot(28, (t) => ({
      step: t < 8 ? 1 : 2,
      pressure: t < 10 ? 7.5 : 2,
      weight: Math.max(0, (t - 6) * 1.6),
    }));
    expect(decentDialInAdvice(p, fillPeak, { byWeight: true })).not.toContain(
      'grind',
    );
    // a jump before the drops come doesn't count
    const dryJump = shot(28, (t) => ({
      step: t < 8 ? 1 : 2,
      pressure: t < 6 ? 7.5 : 4.5,
      weight: Math.max(0, (t - 7) * 1.6),
    }));
    expect(decentDialInAdvice(p, dryJump, { byWeight: true })).toContain(
      'grind finer',
    );
    // at the 8.6 bar cap with the flow held back: too fine
    const capped = shot(28, () => ({ step: 2, pressure: 8.6, flow: 0.7 }));
    expect(decentDialInAdvice(p, capped, { byWeight: true })).toContain(
      'too fine',
    );
    const high = shot(28, () => ({ step: 2, pressure: 9.6 }));
    expect(decentDialInAdvice(p, high, { byWeight: true })).toContain(
      'grind coarser',
    );
    // the flow is fixed: the time doesn't judge the grind
    const scaleOnly = shot(20, (t) => ({ step: 2, weight: t * 1.8 }));
    expect(decentDialInAdvice(p, scaleOnly, { byWeight: true })).toContain(
      'Without a pressure sensor',
    );
  });

  it('Gentle and sweet: names the style the shot time gives', () => {
    const p = builtIn('decent-gentle-sweet');
    expect(
      decentDialInAdvice(
        p,
        shot(18, () => ({})),
        { byWeight: true },
      ),
    ).toContain('brighter style');
    expect(
      decentDialInAdvice(
        p,
        shot(35, () => ({})),
        { byWeight: true },
      ),
    ).toContain('mellower, sweeter style');
  });

  it('Adaptive: the grams dripped before the pressure builds', () => {
    const p = builtIn('decent-adaptive-v3');
    const s = shot(30, (t) => ({
      step: t < 15 ? 3 : 6,
      weight: t < 15 ? (t / 15) * 7 : 7 + t,
    }));
    expect(decentDialInAdvice(p, s, { byWeight: true })).toContain(
      'grind a little finer',
    );
  });

  it('Extractamundo: the flow at the end of the shot', () => {
    const p = builtIn('joe-d-extractamundo-dos');
    const s = shot(20, () => ({ step: 3, flow: 1.6 }));
    expect(decentDialInAdvice(p, s, { byWeight: true })).toContain(
      'grind coarser',
    );
  });

  it('LRv3: switching to the flow limit means too coarse', () => {
    const p = builtIn('damian-lrv3');
    const s = shot(25, (t) => ({ step: t < 20 ? 4 : 7, pressure: 4 }));
    expect(decentDialInAdvice(p, s, { byWeight: true })).toContain(
      'too coarse',
    );
  });

  it('says nothing about a profile without notes', () => {
    const p = builtIn('decent-gentle-sweet');
    p.title = 'Something else';
    delete p.builtin_id;
    expect(
      decentDialInAdvice(
        p,
        shot(30, () => ({})),
        { byWeight: true },
      ),
    ).toBe('');
  });

  it("idealised shots are ground for each profile's own target", () => {
    const machine = decentMachineFromPreset('lelit_bianca');
    const pred = (_id: string) =>
      DecentProfileTracker.buildPrediction(builtIn(_id), { machine });
    const peak = (_id: string) =>
      Math.max(
        ...pred(_id)
          .curve.filter((c) => c.weight >= 0.5)
          .map((c) => c.pressure),
      );
    // Rao Allongé: the 8–9 bar peak under its 8.6 bar cap
    expect(peak('rao-allonge')).toBeGreaterThan(8);
    // milk-drink flow profile: inside 6–9 bar
    expect(peak('decent-milky-flow')).toBeGreaterThan(6.5);
    expect(peak('decent-milky-flow')).toBeLessThan(8.5);
    // Extractamundo Dos: 2.5–4 g/s at the end
    const ex = pred('joe-d-extractamundo-dos');
    const tail = ex.curve.filter(
      (c) => c.t >= ex.finishAt - 4 && c.t <= ex.finishAt - 0.5,
    );
    const endFlow = tail.reduce((a, c) => a + c.flow, 0) / tail.length;
    expect(endFlow).toBeGreaterThan(2.4);
    expect(endFlow).toBeLessThan(4);
    // LRv3 about 30–35 s, Gentle and sweet about 35 s
    expect(pred('damian-lrv3').finishAt).toBeGreaterThan(29);
    expect(pred('damian-lrv3').finishAt).toBeLessThan(36);
    expect(pred('decent-gentle-sweet').finishAt).toBeGreaterThan(32);
    expect(pred('decent-gentle-sweet').finishAt).toBeLessThan(38);
  });

  it("a limit is soft over its range, as in Decent's simulated DE1", () => {
    const lim = (v: number, l: number, r: number) =>
      DecentShotModel.applyLimiter(v, l, r);
    // nothing happens up to the limit
    expect(lim(1.5, 2, 4)).toBe(1.5);
    // range 0: a hard limit
    expect(lim(6, 2, 0)).toBe(2);
    // above it the value approaches limit + range but never passes it:
    // Decent's example, a 2 ml/s limit with a 4 ml/s range, ~6 ml/s
    expect(lim(100, 2, 4)).toBeGreaterThan(5.5);
    expect(lim(1000, 2, 4)).toBeLessThan(6);
    // half the range is used when the excess equals the range
    expect(lim(6, 2, 4)).toBeCloseTo(4, 6);
  });
});

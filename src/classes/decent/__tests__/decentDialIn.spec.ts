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

describe('D-Flow advice', () => {
  const p = DFlow.defaultProfile();
  /** infuse until 25 s, then the pour (step 2) */
  const pour = (
    _p: (t: number) => number,
    _f: (t: number) => number,
    _end = 50,
  ) =>
    shot(_end, (t) =>
      t < 25
        ? { step: 1, pressure: 3, flow: 0.2, weight: 2 }
        : { step: 2, pressure: _p(t), flow: _f(t), weight: (t - 25) * 1.6 },
    );
  const lerp = (t: number, t0: number, t1: number, a: number, b: number) =>
    a + (b - a) * Math.min(1, Math.max(0, (t - t0) / (t1 - t0)));

  it('calls a lever-style shot well dialled', () => {
    // at the limit, then easing off to 6 bar while the flow holds at 1.7
    const advice = decentDialInAdvice(
      p,
      pour(
        (t) => (t < 32 ? 8.5 : lerp(t, 32, 50, 8.5, 6)),
        (t) => lerp(t, 25, 32, 1.2, 1.7),
      ),
      { byWeight: true },
    );
    expect(advice).toContain('Well dialled');
    expect(advice).toMatch(/eased off to 6\sbar/);
  });

  it('scale only: a pour that runs well over the target flow is not called good', () => {
    const fast = shot(40, (t) =>
      t < 25
        ? { step: 1, flow: 0.2, weight: 2 }
        : { step: 2, flow: 3.5 + Math.sin(t), weight: (t - 25) * 3.5 },
    );
    const advice = decentDialInAdvice(p, fast, { byWeight: true });
    expect(advice).toContain('well over');
    expect(advice).not.toContain('close to');
    const steady = shot(50, (t) =>
      t < 25
        ? { step: 1, flow: 0.2, weight: 2 }
        : { step: 2, flow: 1.7, weight: (t - 25) * 1.7 },
    );
    expect(decentDialInAdvice(p, steady, { byWeight: true })).toContain(
      'close to',
    );
  });

  it('calls a shot held at the limit a touch fine, even if the flow gets up at the end', () => {
    // the pressure never leaves 8.5 bar; the flow creeps to 1.6 g/s
    const advice = decentDialInAdvice(
      p,
      pour(
        () => 8.5,
        (t) => lerp(t, 25, 50, 1.4, 1.6),
      ),
      { byWeight: true },
    );
    expect(advice).toContain('A touch fine');
    expect(advice).not.toContain('Well dialled');
  });

  it('calls a shot whose flow never comes up too fine', () => {
    const advice = decentDialInAdvice(
      p,
      pour(
        () => 8.5,
        () => 1.0,
      ),
      { byWeight: true },
    );
    expect(advice).toContain('Traditional flat shot');
    expect(advice).toContain('grind coarser');
  });

  it('says when the pressure went over the limit (by hand)', () => {
    const limit = p.steps[2].limiter.value;
    const advice = decentDialInAdvice(
      p,
      pour(
        () => limit + 2,
        () => 1.0,
      ),
      { byWeight: true },
    );
    expect(advice).toContain('Over the limit');
    expect(advice).toContain('grind coarser');
    expect(advice).not.toContain('stayed at the');
  });

  it('calls a shot that never reaches the limit too coarse', () => {
    const advice = decentDialInAdvice(
      p,
      pour(
        () => 6.5,
        () => 1.7,
      ),
      { byWeight: true },
    );
    expect(advice).toContain('Sweet and gentle');
    expect(advice).toContain('grind finer');
  });

  it('calls a shot just under the limit, flow at target, good, lighter body', () => {
    const advice = decentDialInAdvice(
      p,
      pour(
        () => 7.6,
        () => 1.7,
      ),
      { byWeight: true },
    );
    expect(advice).toContain('lighter body');
    expect(advice).not.toContain('Sweet and gentle');
  });

  it('gives the simulated shots near the ideal grind a good verdict', () => {
    // near the ideal puck (10% coarser to a little finer, on the Bianca)
    // the shot is good: well dialled or lighter body
    const machine = decentMachineFromPreset('lelit_bianca');
    const ideal = new DecentProfileTracker(p, { machine: machine }).puck;
    for (const k of [0.9, 1, 1.04]) {
      const pred = DecentProfileTracker.buildPrediction(p, {
        machine: machine,
        puck: { ...ideal, resistance: ideal.resistance * k },
      });
      // the step each moment is in, from the step changes
      const stepAt = (t: number) =>
        pred.events
          .filter((e) => e.t <= t && e.toStep >= 0)
          .reduce((_s, e) => e.toStep, 0);
      const samples: IDecentShotSample[] = pred.curve.map((c) => ({
        t: c.t,
        step: stepAt(c.t),
        pressure: c.pressure,
        flow: c.flow,
        weight: c.weight,
      }));
      const advice = decentDialInAdvice(p, samples, {
        byWeight: true,
        endAt: pred.finishAt,
      });
      expect(advice)
        .withContext(`resistance ×${k}`)
        .toMatch(/Well dialled|lighter body/);
    }
  });

  it("judges Damian's Q and La Pavoni by the 6–9 bar peak", () => {
    const q: IDecentProfile = {
      ...DFlow.applyParams(p, {
        ...DFlow.getParams(p),
        infusePressure: 6,
        infuseSeconds: 1,
        infuseWeight: 0,
        pourFlow: 1.8,
        pourPressure: 10,
        targetWeight: 36,
      }),
      dflow_style: 'q',
    };
    // 7 bar under a 10 bar limit: on target (the plain D-Flow advice would
    // call it too coarse)
    const fine = decentDialInAdvice(
      q,
      pour(
        () => 7,
        () => 1.8,
      ),
      { byWeight: true },
    );
    expect(fine).toMatch(/within the 6–9\sbar/);
    expect(
      decentDialInAdvice(
        q,
        pour(
          () => 9.6,
          () => 1.6,
        ),
        { byWeight: true },
      ),
    ).toContain('grind coarser');
    expect(
      decentDialInAdvice(
        q,
        pour(
          () => 5.2,
          () => 1.8,
        ),
        { byWeight: true },
      ),
    ).toContain('grind finer');
    expect(decentDialInGuide(q).title).toBe('Dialling in D-Flow / Q');
    // de1app's own file, by its title
    expect(DFlow.style({ ...p, title: 'D-Flow / La Pavoni' })).toBe(
      'la_pavoni',
    );
    expect(DFlow.style(p)).toBeUndefined();
  });

  it("doesn't count the drop after the double ding as easing off", () => {
    // held at the limit until the ding at 50 s; then the water is shut
    const samples = pour(
      (t) => (t <= 50 ? 8.5 : 8.5 * Math.exp(-(t - 50) / 0.65)),
      (t) => (t <= 50 ? lerp(t, 25, 50, 1.5, 1.7) : 1.7),
      53,
    );
    const advice = decentDialInAdvice(p, samples, {
      byWeight: true,
      endAt: 50,
    });
    expect(advice).toContain('A touch fine');
  });
});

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
    // Decent's guide: also 25–30 s. A peak in range but a fast shot: finer;
    // a long one: coarser
    const fillAt = (_peak: number) => (t: number) => ({
      step: t < 8 ? 1 : 2,
      pressure: t < 10 ? _peak : 2,
      weight: Math.max(0, (t - 6) * 1.6),
    });
    expect(
      decentDialInAdvice(p, shot(20, fillAt(7.5)), { byWeight: true }),
    ).toContain('grind a little finer');
    expect(
      decentDialInAdvice(p, shot(34, fillAt(7.5)), { byWeight: true }),
    ).toContain('grind a little coarser');
    // a high peak yet a fast shot, followed by hand: the fill ran on past
    // 5 bar (not the grind)
    const overFill = shot(20, fillAt(9.4));
    const byHand = decentDialInAdvice(p, overFill, {
      byWeight: true,
      manual: true,
    });
    expect(byHand).toMatch(/passes 5\sbar/);
    expect(byHand).not.toContain('grind coarser');
    // the shot's time ends at the double ding, not with the last drops
    expect(
      decentDialInAdvice(p, shot(31, fillAt(7.5)), {
        byWeight: true,
        endAt: 28,
      }),
    ).toContain('both what to aim for');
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

  it('Blooming Espresso: the grams dripped before the ramp, then the peak', () => {
    const p = builtIn('rao-blooming-espresso');
    expect(decentDialInId(p)).toBe('blooming');
    expect(decentDialInGuide(p).title).toBe('Dialling in Blooming Espresso');
    // ramp is step 3: 12 g dripped during the bloom, then 7.5 bar
    const much = shot(60, (t) => ({
      step: t < 38 ? 2 : 3,
      weight: t < 38 ? (t / 38) * 12 : 12 + (t - 38) * 2,
      pressure: t < 38 ? 1 : 7.5,
    }));
    const advice = decentDialInAdvice(p, much, { byWeight: true });
    expect(advice).toMatch(/1\d(\.\d)?\sg dripped before the ramp/);
    expect(advice).toContain('grind finer');
    expect(advice).toMatch(/within the 6–9\sbar/);
    // 4 g during the bloom, then over 9 bar: too fine
    const little = shot(60, (t) => ({
      step: t < 38 ? 2 : 3,
      weight: t < 38 ? (t / 38) * 4 : 4 + (t - 38) * 1.5,
      pressure: t < 38 ? 1 : 9.4,
    }));
    const fine = decentDialInAdvice(p, little, { byWeight: true });
    expect(fine).toContain('grind coarser');
    expect(fine).not.toContain('grind finer');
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
    // Blooming Espresso: 8 g (±2) dripped before the ramp, then 6–9 bar,
    // about 60–70 s
    const bl = pred('rao-blooming-espresso');
    const rampAt = bl.events.find((e) => e.toStep === 3).t;
    const drip = Math.max(
      ...bl.curve.filter((c) => c.t <= rampAt).map((c) => c.weight),
    );
    expect(drip).toBeGreaterThan(6);
    expect(drip).toBeLessThan(10);
    expect(peak('rao-blooming-espresso')).toBeGreaterThan(6.5);
    expect(peak('rao-blooming-espresso')).toBeLessThan(8.5);
    expect(bl.finishAt).toBeGreaterThan(58);
    expect(bl.finishAt).toBeLessThan(72);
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

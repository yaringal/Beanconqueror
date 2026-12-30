import { DFlowStyle, IDecentProfile } from './decentProfile';
import { DFlow } from './dFlow';

/**
 * How to dial in the profiles that come with Beanconqueror: a card shown
 * before the shot (what the profile is for, what to aim at, how to tell
 * too fine from too coarse) and one line of advice read from the shot
 * itself once it is done.
 *
 * Written in our own words from Decent Espresso's guides – the profile
 * guide (decentespresso.com/profile_guide), "Your first Decent espresso"
 * (decentespresso.com/first_decent_espresso) and "How to dial in D-Flow"
 * (decentespresso.com/docs/how_to_dial_in_dflow) – and from each
 * profile's own notes (de1app, GPL v3). Credits are shown on the card.
 */
export interface IDecentDialInLine {
  label: string;
  text: string;
}

export interface IDecentDialInGuide {
  id: DecentDialInId;
  /** "Dialling in Rao Allongé" */
  title: string;
  /** what the profile is for */
  purpose: string;
  lines: IDecentDialInLine[];
  /** shown under the advice after the shot */
  taste: string;
  credit: string;
}

export type DecentDialInId =
  | 'dflow'
  | 'adaptive'
  | 'extractamundo'
  | 'allonge'
  | 'blooming'
  | 'lrv3'
  | 'milky'
  | 'gentle';

export interface IDecentShotSample {
  t: number;
  step: number;
  /** the step on the screen then (by hand: the next one from its ding) */
  shown?: number;
  pressure?: number;
  flow?: number;
  weight?: number;
}

export interface IDecentShotEnd {
  /** the shot stopped at the profile's stop weight */
  byWeight: boolean;
  /**
   * When the shot ended (the double ding, s). The samples may run on past
   * it – the last drops; without it the last sample ends the shot.
   */
  endAt?: number;
  /** the machine is followed by hand (the person times each change) */
  manual?: boolean;
}

const BY_ID: Record<string, DecentDialInId> = {
  'decent-adaptive-v3': 'adaptive',
  'joe-d-extractamundo-dos': 'extractamundo',
  'rao-allonge': 'allonge',
  'rao-blooming-espresso': 'blooming',
  'damian-lrv3': 'lrv3',
  'decent-milky-flow': 'milky',
  'decent-gentle-sweet': 'gentle',
};
const BY_TITLE: Record<string, DecentDialInId> = {
  'adaptive v3': 'adaptive',
  'extractamundo dos!': 'extractamundo',
  'rao allongé': 'allonge',
  'blooming espresso': 'blooming',
  "damian's lrv3": 'lrv3',
  'flow profile for milky drinks': 'milky',
  'gentle and sweet': 'gentle',
};

const DECENT = 'decentespresso.com';
const SOUR_BITTER = 'Sour: grind finer. Bitter: grind coarser.';

/** Which built-in profile this is (also for copies and imports of it). */
export function decentDialInId(
  _profile: IDecentProfile,
): DecentDialInId | undefined {
  if (!_profile?.steps?.length) {
    return undefined;
  }
  if (DFlow.isDFlow(_profile)) {
    return 'dflow';
  }
  return (
    BY_ID[_profile.builtin_id || ''] ||
    BY_TITLE[(_profile.title || '').trim().toLowerCase()]
  );
}

const f1 = (_n: number) => String(Math.round(_n * 10) / 10);

/** keep "25–30 s", "1.2 g/s", "8.6 bar" on one line */
function keepUnits(_text: string): string {
  return _text.replace(/(\d) (g\/s|bar|s|g)(?=[\s.,;:)–-]|$)/g, '$1\u00a0$2');
}

export function decentDialInGuide(
  _profile: IDecentProfile,
): IDecentDialInGuide | undefined {
  const guide = buildGuide(_profile);
  if (guide) {
    guide.purpose = keepUnits(guide.purpose);
    guide.taste = keepUnits(guide.taste);
    guide.lines = guide.lines.map((l) => ({ ...l, text: keepUnits(l.text) }));
  }
  return guide;
}

function buildGuide(_profile: IDecentProfile): IDecentDialInGuide | undefined {
  const id = decentDialInId(_profile);
  switch (id) {
    case 'dflow': {
      const style = DFlow.style(_profile);
      if (style) {
        return damianStyleGuide(_profile, style);
      }
      const infuse = _profile.steps[1];
      const pour = _profile.steps[2];
      const limit = f1(pour.limiter?.value ?? 0);
      const target = f1(pour.flow ?? 0);
      const infuseWeight = infuse.weight ?? 4;
      return {
        id,
        title: 'Dialling in D-Flow',
        purpose:
          'Soaks the puck until the first drops, then pours at a set flow under a pressure limit – you choose the shot style with the grind.',
        lines: [
          {
            label: 'Finer: a flat shot',
            text: `pressure stays at ${limit} bar and the flow never reaches ${target} g/s – a good traditional 9-bar-style shot, not the lever style. Grind coarser for that.`,
          },
          {
            label: 'Right',
            text: `pressure reaches ${limit} bar, then eases off as the puck opens up and the flow rises to ${target} g/s – a lever-style shot.`,
          },
          {
            label: 'Lighter body',
            text: `pressure peaks just under ${limit} bar while the flow holds at ${target} g/s – a good, lighter shot. Grind a touch finer for more body.`,
          },
          {
            label: 'Coarser: sweet and gentle',
            text: `pressure stays well under ${limit} bar and the flow sits at ${target} g/s from the start – a low-pressure shot. Grind finer for the lever style and more body.`,
          },
          {
            label: 'Then by taste',
            text: `sour – grind finer or soak longer (infuse until ${f1(infuseWeight + 2)} g instead of ${f1(infuseWeight)} g); bitter – grind coarser or lower the infuse pressure (now ${f1(infuse.pressure ?? 3)} bar).`,
          },
          {
            label: 'Light roasts',
            text: 'go for the flow, even at lower pressure; if the pressure won’t rise after the soak, set the infuse pressure to its lowest (1.2 bar) and soak longer.',
          },
          {
            label: 'Medium roasts and milk drinks',
            text: 'grind as coarse as you can while the pressure stays near the limit for most of the pour.',
          },
          {
            label: 'To change the style',
            text: 'edit the profile: its flavour slider and presets (chocolate & body … fruit & clarity, light roast, Damian’s Q and La Pavoni) set the pressure, flow, soak and stop weight, with a hint on each dial.',
          },
        ],
        taste:
          'If it tasted sour: grind finer or soak longer. Bitter: grind coarser or lower the infuse pressure.',
        credit: `From Decent’s “How to dial in D-Flow” and tips by Damian Brakel, D-Flow’s author (${DECENT})`,
      };
    }
    case 'adaptive':
      return {
        id,
        title: 'Dialling in Adaptive v3',
        purpose:
          'Light to medium roasts. Decent’s all-rounder: the extraction flow follows your grind.',
        lines: [
          {
            label: 'How it works',
            text: 'soaks the puck and lets it drip, then builds pressure. When the pressure passes 7.7 bar the pour starts at whatever flow your grind gives and slowly rises towards 3.5 g/s, never above 8.6 bar.',
          },
          {
            label: 'Aim',
            text: 'about 4 g (±1 g) in the cup before the pressure builds, about 1.5 g/s as it does, a peak of 8–9 bar and a shot of about 25–32 s.',
          },
          {
            label: 'Too coarse',
            text: 'more than 5 g drips early, the peak stays under 7 bar and it tastes sharp and sour. Grind finer.',
          },
          {
            label: 'Too fine',
            text: 'hardly anything drips, the shot runs long and bitterness takes over. Grind coarser.',
          },
          {
            label: 'Start with',
            text: '15 g in, 33 g out for a medium roast.',
          },
        ],
        taste: SOUR_BITTER,
        credit: `From the profile’s notes and Decent’s “Your first Decent espresso” guide (${DECENT})`,
      };
    case 'extractamundo':
      return {
        id,
        title: 'Dialling in Extractamundo Dos',
        purpose:
          'Light to medium (Nordic-style) roasts: vibrant, fragrant and sweet, with a lighter body. Tolerates a wide range of grind.',
        lines: [
          {
            label: 'How it works',
            text: 'fills until 4.5 bar, blooms with the water off until the pressure falls to 2.2 bar, then pours at up to 6 bar – most shots never get there.',
          },
          {
            label: 'Aim',
            text: 'a flow of 2.5–4 g/s at the end of the shot. Set the grind for that first: under 2.5 g/s, grind coarser; over 4 g/s, grind finer.',
          },
          {
            label: 'Then',
            text: 'change the taste with the ratio – 1:2.2 to 1:4 is common. At 1:2.2 the shot often takes under 20 s.',
          },
          {
            label: 'Note',
            text: 'a turbo-style shot – don’t judge it by time the way you would a traditional espresso.',
          },
        ],
        taste:
          'Once the end flow is in range, adjust the taste with the ratio rather than the grind.',
        credit: `From the profile’s notes by Joe D and Decent’s profile guide (${DECENT})`,
      };
    case 'allonge':
      return {
        id,
        title: 'Dialling in Rao Allongé',
        purpose:
          'Light roasts as a long 1:5 shot – very fruity. Too dilute for milk drinks.',
        lines: [
          {
            label: 'How it works',
            text: 'pours at a steady 4.5 g/s, with the pressure capped at 8.6 bar.',
          },
          {
            label: 'Aim',
            text: 'a peak of 8–9 bar, 1:5, about 30–40 s. Grind coarser than for espresso.',
          },
          {
            label: 'When close',
            text: 'change the dose by 0.5 g rather than the grind – at this flow a small grind change moves the pressure a lot. Peak too low: 0.5 g more; too high: 0.5 g less.',
          },
        ],
        taste: 'Change the ratio to taste.',
        credit: `From the profile’s notes by Scott Rao and Decent’s profile guide (${DECENT})`,
      };
    case 'blooming':
      return {
        id,
        title: 'Dialling in Blooming Espresso',
        purpose:
          'Nordic light to medium light roasts: a 30 s bloom gives the water time with the coffee, for a high extraction. A tricky shot to dial in, and it needs good beans.',
        lines: [
          {
            label: 'How it works',
            text: 'fills until the pressure reaches 4 bar, then no water for 30 s while the puck blooms and drips, then ramps to a steady 2.2 g/s with the pressure capped at 8.6 bar.',
          },
          {
            label: 'Aim',
            text: 'about 8 g (±2) dripped before the ramp, then a peak of 6–9 bar with a gentle decline; about 60–70 s for 1:2.',
          },
          {
            label: 'Too fine',
            text: 'little drips during the bloom, or a peak over 9 bar. Grind coarser.',
          },
          {
            label: 'Too coarse',
            text: 'much more than 10 g drips during the bloom, or the peak stays under 6 bar. Grind finer.',
          },
        ],
        taste: SOUR_BITTER,
        credit: `From the profile’s notes and Decent’s profile guide; the technique is Scott Rao’s (${DECENT})`,
      };
    case 'lrv3':
      return {
        id,
        title: 'Dialling in LRv3',
        purpose:
          'Medium to dark roasts: a Londinium-style lever shot – big body, smooth and balanced. Extra steps help with less-than-perfect puck prep.',
        lines: [
          {
            label: 'How it works',
            text: 'soaks at about 3 bar for 12 s, jumps to 9 bar, then eases to 5.5 bar as the flow rises. If the flow passes 2.8 g/s it holds 2.2 g/s instead.',
          },
          {
            label: 'Aim',
            text: 'a peak around 9 bar with a slow, steady decline, a flow that doesn’t sag, and about 30–35 s for 1:2 (e.g. 18 g in, 36 g out).',
          },
          {
            label: 'Too coarse',
            text: 'the pressure crashes and the flow runs past 2.8 g/s. Grind finer.',
          },
          {
            label: 'Too fine',
            text: 'the flow stays low at 9 bar and the shot runs long. Grind coarser.',
          },
        ],
        taste: SOUR_BITTER,
        credit: `From Decent’s “Your first Decent espresso” guide (written for LRv2, the earlier version) and profile guide (${DECENT})`,
      };
    case 'milky':
      return {
        id,
        title: 'Dialling in the milk-drink flow profile',
        purpose:
          'Milk drinks, medium-light to medium-dark roasts: more body, less acidity. Forgiving while your technique is still settling.',
        lines: [
          {
            label: 'How it works',
            text: 'a short, fast fill, then a steady 1.2 g/s. The pressure follows your grind and falls as the puck opens up.',
          },
          {
            label: 'Aim',
            text: `a peak of 6–9 bar and a shot of about 25–30 s. A finer grind reaches the ${f1(milkyFillEnd(_profile))} bar that ends the fill sooner, so it peaks higher and runs longer.`,
          },
          {
            label: 'Too coarse',
            text: 'the peak stays under 6 bar, or the shot runs fast. Grind finer.',
          },
          {
            label: 'Too fine',
            text: 'the peak goes over 9 bar, or the shot runs long. Grind coarser.',
          },
          {
            label: 'By hand',
            text: `a peak over 9 bar in a fast shot means the fill ran on: close down to 1.2 g/s as soon as the gauge passes ${f1(milkyFillEnd(_profile))} bar.`,
          },
        ],
        taste: SOUR_BITTER,
        credit: `From Decent’s profile guide; profile by John Buckman (${DECENT})`,
      };
    case 'gentle':
      return {
        id,
        title: 'Dialling in Gentle and sweet',
        purpose:
          'Medium-light to medium-dark roasts. An easy first profile: forgiving of imperfect puck prep and budget grinders.',
        lines: [
          {
            label: 'How it works',
            text: 'fills, rises to only 6 bar, then eases to 4 bar.',
          },
          {
            label: 'Brighter',
            text: 'grind coarser: under 20 s, 1:2 to 1:3.',
          },
          {
            label: 'Mellower and sweeter',
            text: 'grind finer: about 35 s, 1:2.',
          },
          {
            label: 'Bright beans',
            text: 'if it turns out too acidic, go the mellower way.',
          },
        ],
        taste: 'Too acidic: grind finer for the mellower, longer shot.',
        credit: `From Decent’s profile guide (${DECENT})`,
      };
  }
  return undefined;
}

/**
 * One line of advice from the finished shot, using whatever sensors there
 * were. Empty when there is nothing reliable to say.
 */
export function decentDialInAdvice(
  _profile: IDecentProfile,
  _samples: IDecentShotSample[],
  _end: IDecentShotEnd,
): string {
  const id = decentDialInId(_profile);
  if (!id || _samples.length < 10) {
    return '';
  }
  return keepUnits(adviceFor(id, _profile, _samples, _end));
}

function adviceFor(
  id: DecentDialInId,
  _profile: IDecentProfile,
  _samples: IDecentShotSample[],
  _end: IDecentShotEnd,
): string {
  const s = new ShotFacts(_profile, _samples, _end.endAt, _end.manual);
  const advice = profileAdvice(id, _profile, s, _end);
  // a spike before the pour compacts the puck: the pour runs tighter than
  // the grind gives, so "grind coarser" would be wrong (shots after it, with
  // no spike, would run too open)
  const spike = s.spikeBeforePour();
  if (spike && /grind coarser/i.test(advice)) {
    return (
      `The pressure spiked to ${f1(spike.peak)} bar before the pour (the profile asks for ${f1(spike.target)}), which compacted the puck – this pour was tighter than your grind alone would give, so keep the grind` +
      (s.manual ? ' and close the paddle at the ding next time.' : '.')
    );
  }
  return advice;
}

function profileAdvice(
  id: DecentDialInId,
  _profile: IDecentProfile,
  s: ShotFacts,
  _end: IDecentShotEnd,
): string {
  switch (id) {
    case 'dflow':
      return DFlow.style(_profile)
        ? damianStyleAdvice(_profile, s)
        : dflowAdvice(_profile, s);
    case 'adaptive':
      return adaptiveAdvice(s);
    case 'extractamundo':
      return extractamundoAdvice(s);
    case 'allonge':
      return allongeAdvice(s, _end);
    case 'blooming':
      return bloomingAdvice(s);
    case 'lrv3':
      return lrv3Advice(s, _end);
    case 'milky':
      return milkyAdvice(s);
    case 'gentle':
      return gentleAdvice(s);
  }
  return '';
}

class ShotFacts {
  public readonly hasP: boolean;
  public readonly hasF: boolean;
  public readonly hasW: boolean;
  public readonly end: number;
  /**
   * `samples` run past the double ding (the water still runs while the
   * person reacts, then the last drops land): measurements read all of
   * them, the shot's time and its end flow stop at `_endAt`.
   */
  constructor(
    public readonly profile: IDecentProfile,
    public readonly samples: IDecentShotSample[],
    _endAt?: number,
    public readonly manual = false,
  ) {
    this.hasP = samples.some((x) => Number.isFinite(x.pressure));
    this.hasF = samples.some((x) => Number.isFinite(x.flow));
    this.hasW = samples.some((x) => Number.isFinite(x.weight));
    this.end = _endAt ?? samples[samples.length - 1].t;
  }
  public stepIndex(_name: string, _fallback: number): number {
    const i = (this.profile.steps || []).findIndex(
      (st) => (st.name || '').toLowerCase() === _name.toLowerCase(),
    );
    return i >= 0 ? i : _fallback;
  }
  public peakPressure(_from = 0): number {
    return Math.max(
      0,
      ...this.samples
        .filter((x) => x.step >= _from)
        .map((x) => x.pressure ?? 0),
    );
  }
  public weightBefore(_step: number): number {
    return Math.max(
      0,
      ...this.samples.filter((x) => x.step < _step).map((x) => x.weight ?? 0),
    );
  }
  public finalWeight(): number {
    return Math.max(0, ...this.samples.map((x) => x.weight ?? 0));
  }
  /** mean flow over the last `_seconds` of the shot */
  public endFlow(_seconds: number): number | undefined {
    const pts = this.samples.filter(
      (x) =>
        x.t >= this.end - _seconds &&
        x.t <= this.end &&
        Number.isFinite(x.flow),
    );
    return pts.length
      ? pts.reduce((a, x) => a + (x.flow ?? 0), 0) / pts.length
      : undefined;
  }
  /**
   * A pressure spike before the pour: the highest pressure up to 3 s after
   * the first drops, more than 2.5 bar over what the profile asks for
   * before them (D-Flow: 3 bar infusion – a spike past 5.5 bar). A slow
   * creep to 4–5 bar in the infusion is not one; 6–8 bar spikes measurably
   * compacted the puck (Billy-Bob, 28 Dec: 30–40% tighter pour).
   */
  public spikeBeforePour(): { peak: number; target: number } | undefined {
    if (!this.hasP || !this.hasW) return undefined;
    const drops = this.samples.find((x) => (x.weight ?? 0) >= 0.5);
    if (!drops) return undefined;
    const before = (this.profile.steps || []).slice(0, drops.step + 1);
    const asked = Math.max(
      0,
      ...before.map((st) =>
        st.pump === 'pressure'
          ? (st.pressure ?? 0)
          : st.limiter?.value > 0
            ? st.limiter.value
            : 0,
      ),
    );
    if (!(asked > 0)) return undefined;
    // up to 3 s after the drops (the pressure keeps rising a moment), while
    // the screen still showed a step before the pour – once it shows the
    // pour, the pressure is the pour's (its own limit), not a spike
    const peak = Math.max(
      0,
      ...this.samples
        .filter((x) => x.t <= drops.t + 3 && (x.shown ?? x.step) <= drops.step)
        .map((x) => x.pressure ?? 0),
    );
    return peak > asked + 2.5 ? { peak, target: asked } : undefined;
  }
  public reached(_step: number): boolean {
    return this.samples.some((x) => x.step >= _step);
  }
}

function timeText(_s: ShotFacts): string {
  const w = _s.hasW ? ` to ${Math.round(_s.finalWeight())} g` : '';
  return `The shot took ${Math.round(_s.end)} s${w}.`;
}

/**
 * Damian Brakel's own D-Flow profiles, Q and La Pavoni: his notes say to
 * grind for a pressure peak between 6 and 9 bar (not for the pour's limit).
 */
function damianStyleGuide(
  _profile: IDecentProfile,
  _style: DFlowStyle,
): IDecentDialInGuide {
  const pour = _profile.steps[2];
  const limit = f1(pour.limiter?.value ?? 0);
  const target = f1(pour.flow ?? 0);
  const stop = _profile.target_weight > 0 ? f1(_profile.target_weight) : '';
  return {
    id: 'dflow',
    title:
      _style === 'q'
        ? 'Dialling in D-Flow / Q'
        : 'Dialling in D-Flow / La Pavoni',
    purpose:
      _style === 'q'
        ? `Damian Brakel’s everyday profile: a quick fill and barely a soak, then a ${target} g/s pour under a ${limit} bar limit${stop ? `, stopping at ${stop} g` : ''}.`
        : `Damian Brakel’s copy of his La Pavoni lever: the group fills and soaks at about boiler pressure until the first drops, then a ${target} g/s pour under a ${limit} bar limit${stop ? `, stopping at ${stop} g` : ''}.`,
    lines: [
      {
        label: 'Aim',
        text: 'a pressure peak between 6 and 9 bar during the pour.',
      },
      {
        label: 'Too fine',
        text: `the peak goes over 9 bar, or the pressure sits at the ${limit} bar limit with the flow short of ${target} g/s. Grind coarser.`,
      },
      {
        label: 'Too coarse',
        text: 'the peak stays under 6 bar. Grind finer.',
      },
      ...(_style === 'q'
        ? [
            {
              label: 'Grind',
              text: 'Damian grinds Q about 10 µm coarser than his other profiles.',
            },
          ]
        : []),
    ],
    taste: 'If it tasted sour: grind finer. Bitter: grind coarser.',
    credit: `From Damian Brakel’s notes on his D-Flow profiles (D-Flow plugin for de1app, ${DECENT})`,
  };
}

function damianStyleAdvice(_profile: IDecentProfile, s: ShotFacts): string {
  if (!s.hasP) {
    return 'Without a pressure sensor this shot can’t be judged: the 6–9 bar peak is the check for this profile.';
  }
  const pour = _profile.steps[2];
  const target = pour.flow;
  const limit = pour.limiter?.value ?? 0;
  // the pour, up to the double ding
  const pts = s.samples.filter((x) => x.step >= 2 && x.t <= s.end);
  if (pts.length < 10) {
    return '';
  }
  const peak = Math.max(...pts.map((x) => x.pressure ?? 0));
  const atLimit = pts.filter(
    (x) => limit > 0 && (x.pressure ?? 0) >= limit - 0.4,
  );
  const flowAtLimit =
    s.hasF && atLimit.length >= 5
      ? atLimit.reduce((a, x) => a + (x.flow ?? 0), 0) / atLimit.length
      : undefined;
  if (peak > 9) {
    return `Pressure peaked at ${f1(peak)} bar, over the 6–9 bar to aim for – grind coarser.`;
  }
  if (flowAtLimit !== undefined && flowAtLimit < target - 0.3) {
    return `Pressure sat at the ${f1(limit)} bar limit and the flow only reached ${f1(flowAtLimit)} g/s instead of ${f1(target)} – too fine: grind coarser.`;
  }
  if (peak < 6) {
    return `Pressure peaked at ${f1(peak)} bar, under the 6–9 bar to aim for – grind finer.`;
  }
  return `Pressure peaked at ${f1(peak)} bar – within the 6–9 bar to aim for.`;
}

function dflowAdvice(_profile: IDecentProfile, s: ShotFacts): string {
  const pour = _profile.steps[2];
  const target = pour.flow;
  const limit = pour.limiter?.value;
  if (!(target > 0) || !(limit > 0)) {
    return '';
  }
  // the pour, up to the double ding (after it the water is shut)
  const pts = s.samples.filter((x) => x.step === 2 && x.t <= s.end);
  if (pts.length < 10) {
    return '';
  }
  const t0 = pts[0].t + 3;
  const body = pts.filter((x) => x.t >= t0);
  if (body.length < 5) {
    return '';
  }
  const pMax = s.hasP ? Math.max(...body.map((x) => x.pressure ?? 0)) : 0;
  const atLimit = s.hasP
    ? body.filter((x) => (x.pressure ?? 0) >= limit - 0.4)
    : [];
  const flowAvg = s.hasF
    ? body.reduce((a, x) => a + (x.flow ?? 0), 0) / body.length
    : undefined;
  const flowAtLimit =
    s.hasF && atLimit.length
      ? atLimit.reduce((a, x) => a + (x.flow ?? 0), 0) / atLimit.length
      : undefined;
  if (s.hasP && s.hasF) {
    // by hand the pressure can go over the limit (the paddle opened further
    // than the limit allows): say so – the limit is the profile's
    if (pMax > limit + 0.7) {
      const over = body.filter((x) => (x.pressure ?? 0) > limit + 0.4);
      const flowOver =
        over.reduce((a, x) => a + (x.flow ?? 0), 0) / Math.max(1, over.length);
      return flowOver < target - 0.3
        ? `Over the limit: pressure went up to ${f1(pMax)} bar, past the ${f1(limit)} bar limit, and even so the flow only reached ${f1(flowOver)} g/s instead of ${f1(target)} – too fine: grind coarser. Close the paddle a little when the pressure passes ${f1(limit)} bar.`
        : `Over the limit: pressure went up to ${f1(pMax)} bar, past the ${f1(limit)} bar limit, with the flow at ${f1(flowOver)} g/s – the paddle was open further than needed. Close it a little when the pressure passes ${f1(limit)} bar.`;
    }
    const reached = pMax >= limit - 0.4;
    if (!reached && pMax >= limit - 1.5) {
      // the flow held and the pressure came close: a sound, lighter shot
      // (Decent's tip for light roasts: go for the flow, even at lower
      // pressure)
      return `Good, lighter body: pressure peaked at ${f1(pMax)} bar, just under the ${f1(limit)} bar limit, while the flow held at ${f1(flowAvg)} g/s (target ${f1(target)}). Grind a touch finer if you want more body.`;
    }
    if (!reached) {
      return `Sweet and gentle: pressure peaked at ${f1(pMax)} bar, well under the ${f1(limit)} bar limit, while the flow sat at ${f1(flowAvg)} g/s (target ${f1(target)}) – a low-pressure shot. For the lever-style shot D-Flow aims for, and more body, grind finer.`;
    }
    const firstLimit = atLimit[0].t;
    const after = body.filter((x) => x.t >= firstLimit);
    const flowing = (x: IDecentShotSample) => (x.flow ?? 0) >= target - 0.15;
    if (!after.some(flowing)) {
      return `Traditional flat shot: pressure stayed at the ${f1(limit)} bar limit and the flow never reached ${f1(target)} g/s (it stayed around ${f1(flowAtLimit ?? flowAvg)}) – a good 9-bar-style shot, but not the lever style D-Flow aims for. For that, grind coarser.`;
    }
    // lever style: once the flow is up, the pressure eases off the limit –
    // for a good part of the pour (a fifth or more), not just its last
    // seconds
    const eased = after.filter(
      (x) => flowing(x) && (x.pressure ?? 0) < limit - 0.4,
    );
    const pourTime = after[after.length - 1].t - after[0].t;
    const easedTime = eased.length ? eased[eased.length - 1].t - eased[0].t : 0;
    const pEnd = after[after.length - 1].pressure ?? 0;
    if (pourTime > 0 && easedTime >= 0.2 * pourTime) {
      return `Well dialled: pressure reached ${f1(limit)} bar, then eased off to ${f1(pEnd)} bar while the flow held at ${f1(target)} g/s – the lever-style shot D-Flow aims for.`;
    }
    const flowEnd = Math.max(
      ...after.slice(-Math.min(after.length, 6)).map((x) => x.flow ?? 0),
    );
    return `A touch fine: pressure stayed at the ${f1(limit)} bar limit for most of the pour and the flow only reached ${f1(flowEnd)} g/s near the end – close to a traditional flat shot. Grind a little coarser, so the pressure eases off as the flow reaches ${f1(target)} g/s.`;
  }
  if (s.hasP) {
    return pMax >= limit - 0.4
      ? `Pressure reached the ${f1(limit)} bar limit at ${Math.round(atLimit[0].t)} s (no scale to check the flow).`
      : `Pressure peaked at ${f1(pMax)} bar, below the ${f1(limit)} bar limit – a finer grind adds body.`;
  }
  if (s.hasF) {
    if (flowAvg < target - 0.25) {
      return `The flow averaged ${f1(flowAvg)} g/s, under the ${f1(target)} g/s target – probably too fine (no pressure sensor to confirm).`;
    }
    // by hand the flow can run well ahead of the target (paddle too open,
    // or a coarse puck): that is not a good shot
    if (flowAvg > target + 0.5) {
      return `The flow averaged ${f1(flowAvg)} g/s, well over the ${f1(target)} g/s target – the shot ran fast. Close the paddle more when the flow runs ahead; if it still runs fast with the paddle nearly closed, grind finer.`;
    }
    return `The flow averaged ${f1(flowAvg)} g/s, close to the ${f1(target)} g/s target (no pressure sensor to see how close it came to the limit).`;
  }
  return '';
}

function adaptiveAdvice(s: ShotFacts): string {
  const pressurize = s.stepIndex('Pressurize', 4);
  const out: string[] = [];
  if (s.hasW && s.reached(pressurize)) {
    const drip = s.weightBefore(pressurize);
    if (drip < 3) {
      out.push(
        `Only ${f1(drip)} g dripped before the pressure built (aim for about 4 g) – grind a little coarser.`,
      );
    } else if (drip > 5) {
      out.push(
        `${f1(drip)} g dripped before the pressure built (aim for about 4 g) – grind a little finer.`,
      );
    } else {
      out.push(
        `${f1(drip)} g dripped before the pressure built – right around the 4 g to aim for.`,
      );
    }
  }
  if (s.hasP) {
    const peak = s.peakPressure();
    if (peak < 7) {
      out.push(
        `Pressure peaked at only ${f1(peak)} bar – too coarse: grind finer.`,
      );
    } else {
      out.push(`Pressure peaked at ${f1(peak)} bar (8–9 is the aim).`);
    }
  }
  return out.join(' ');
}

function extractamundoAdvice(s: ShotFacts): string {
  const flow = s.endFlow(5);
  if (flow === undefined) {
    return '';
  }
  if (flow < 2.5) {
    return `The shot ended at ${f1(flow)} g/s, under the 2.5–4 g/s to aim for – grind coarser.`;
  }
  if (flow > 4) {
    return `The shot ended at ${f1(flow)} g/s, over the 2.5–4 g/s to aim for – grind finer.`;
  }
  return `The shot ended at ${f1(flow)} g/s – in the 2.5–4 g/s range. Now tune the taste with the ratio.`;
}

function allongeAdvice(s: ShotFacts, _end: IDecentShotEnd): string {
  if (s.hasP) {
    const peak = s.peakPressure();
    if (peak < 8) {
      return `Pressure peaked at ${f1(peak)} bar, under the 8–9 bar to aim for – grind finer, or once close, add 0.5 g.`;
    }
    const flow = s.endFlow(10);
    if (s.hasF && peak >= 8.2 && flow !== undefined && flow < 4) {
      return `Pressure reached the 8.6 bar cap and the flow held at ${f1(flow)} g/s instead of 4.5 – grind coarser, or once close, take 0.5 g off.`;
    }
    return `Pressure peaked at ${f1(peak)} bar – right in the 8–9 bar to aim for.`;
  }
  if (_end.byWeight) {
    if (s.end < 30) {
      return `${timeText(s)} Faster than the 30–40 s to aim for – grind finer (no pressure sensor to check the 8–9 bar peak).`;
    }
    if (s.end > 40) {
      return `${timeText(s)} Slower than the 30–40 s to aim for – grind coarser (no pressure sensor to check the 8–9 bar peak).`;
    }
  }
  return '';
}

/**
 * Blooming Espresso: the profile's notes aim for about 8 g (±2) dripped
 * before the ramp, Decent's guide for a 6–9 bar peak.
 */
function bloomingAdvice(s: ShotFacts): string {
  const ramp = s.stepIndex('ramp', 3);
  const out: string[] = [];
  if (s.hasW && s.reached(ramp)) {
    const drip = s.weightBefore(ramp);
    if (drip < 6) {
      out.push(
        `Only ${f1(drip)} g dripped before the ramp (aim for about 8 g) – grind coarser.`,
      );
    } else if (drip > 10) {
      out.push(
        `${f1(drip)} g dripped before the ramp (aim for about 8 g) – grind finer.`,
      );
    } else {
      out.push(
        `${f1(drip)} g dripped before the ramp – within the 8 g (±2) to aim for.`,
      );
    }
  }
  if (s.hasP && s.reached(ramp)) {
    const peak = s.peakPressure(ramp);
    if (peak > 9) {
      out.push(
        `Pressure peaked at ${f1(peak)} bar, over the 6–9 bar to aim for – grind coarser.`,
      );
    } else if (peak < 6) {
      out.push(
        `Pressure peaked at ${f1(peak)} bar, under the 6–9 bar to aim for – grind finer.`,
      );
    } else {
      out.push(`Pressure peaked at ${f1(peak)} bar – within the 6–9 bar.`);
    }
  }
  return out.join(' ');
}

function lrv3Advice(s: ShotFacts, _end: IDecentShotEnd): string {
  const flowLimit = s.stepIndex('Flow Limit', 7);
  if (s.reached(flowLimit)) {
    return 'The flow ran past 2.8 g/s and the profile switched to holding 2.2 g/s – too coarse: grind finer.';
  }
  if (s.hasP && s.peakPressure() > 9.5) {
    return `Pressure went up to ${f1(s.peakPressure())} bar, over the 9 bar peak – grind coarser.`;
  }
  if (_end.byWeight) {
    if (s.end > 38) {
      return `${timeText(s)} Longer than the 30–35 s to aim for – grind coarser.`;
    }
    if (s.end < 27) {
      return `${timeText(s)} Quicker than the 30–35 s to aim for – grind finer.`;
    }
    return `${timeText(s)} Within the 30–35 s to aim for.`;
  }
  return '';
}

/** the pressure the milk-drink profile's fast fill ends at (5 bar in Decent's file) */
function milkyFillEnd(_profile: IDecentProfile): number {
  return (
    (_profile.steps || []).find(
      (st) => st.exit?.type === 'pressure' && st.exit.condition === 'over',
    )?.exit.value ?? 5
  );
}

function milkyAdvice(s: ShotFacts): string {
  if (!s.hasP) {
    // the flow is fixed, so the shot time says little about the grind
    return 'Without a pressure sensor this shot can’t be judged: the 6–9 bar peak is the check for this profile.';
  }
  // Decent's guide: a 6–9 bar peak and 25–30 s. The peak is the end of the
  // fast fill, once the drops come (a real Milky shot peaks at 7 bar there,
  // then pours at ~2 bar; without a scale: from the hold on). A finer grind
  // reaches the fill's 5 bar sooner: a higher peak, less water early, a
  // longer shot – so the two agree, unless the fill ran on past 5 bar.
  const hold = s.stepIndex('hold', 2);
  const dripping = s.hasW
    ? s.samples.filter((x) => (x.weight ?? 0) >= 0.5 && x.t <= s.end)
    : s.samples.filter((x) => x.step >= hold && x.t <= s.end);
  const peak = Math.max(0, ...dripping.map((x) => x.pressure ?? 0));
  // what the pour reached: the 90th percentile once the drops came
  const pour = s.samples
    .filter((x) => x.step >= hold && x.t <= s.end && (x.flow ?? 0) > 0.1)
    .map((x) => x.flow)
    .sort((a, b) => a - b);
  const flow =
    pour.length >= 5 ? pour[Math.floor(pour.length * 0.9)] : undefined;
  const time = Math.round(s.end);
  const fillEnd = milkyFillEnd(s.profile);
  const fast = time < 25;
  const slow = time > 30;
  if (peak >= 8.3 && flow !== undefined && flow < 1.0) {
    return `Pressure sat at the 8.6 bar cap and the flow only reached ${f1(flow)} g/s instead of 1.2 – too fine: grind coarser.`;
  }
  if (peak > 9) {
    if (fast && s.manual) {
      return `Pressure peaked at ${f1(peak)} bar, over the 6–9 bar to aim for, yet the shot ran fast (${time} s, 25–30 s to aim for) – the fill ran on past ${f1(fillEnd)} bar and pushed water through, not the grind. Close down to the 1.2 g/s hold as soon as the gauge passes ${f1(fillEnd)} bar.`;
    }
    return `Pressure peaked at ${f1(peak)} bar, over the 6–9 bar to aim for – grind coarser.`;
  }
  if (peak < 6) {
    return `Pressure peaked at ${f1(peak)} bar, under the 6–9 bar to aim for – grind finer.`;
  }
  if (fast) {
    return `Pressure peaked at ${f1(peak)} bar – within the 6–9 bar – but the shot ran fast (${time} s, 25–30 s to aim for): grind a little finer.`;
  }
  if (slow) {
    return `Pressure peaked at ${f1(peak)} bar – within the 6–9 bar – but the shot ran long (${time} s, 25–30 s to aim for): grind a little coarser.`;
  }
  return `Pressure peaked at ${f1(peak)} bar and the shot took ${time} s – both what to aim for (6–9 bar, 25–30 s).`;
}

function gentleAdvice(s: ShotFacts): string {
  if (s.end < 22) {
    return `${timeText(s)} That’s the brighter style (under 20 s). For mellower and sweeter, grind finer and aim for about 35 s.`;
  }
  if (s.end >= 30) {
    return `${timeText(s)} That’s the mellower, sweeter style (about 35 s). For brighter, grind coarser and aim for under 20 s.`;
  }
  return `${timeText(s)} That’s between the two styles: grind coarser for brighter (under 20 s) or finer for mellower and sweeter (about 35 s).`;
}

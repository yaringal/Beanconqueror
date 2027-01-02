/**
 * A short, soft bell for step cues – no speech, nothing to listen to,
 * just "look now". Uses Web Audio, so it needs no asset and works in the
 * Android/iOS web view. Fails silently where audio is unavailable.
 */
let context: AudioContext | undefined;

function audio(): AudioContext | undefined {
  try {
    if (!context) {
      const Ctor =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!Ctor) {
        return undefined;
      }
      context = new Ctor();
    }
    if (context.state === 'suspended') {
      context.resume().catch(() => undefined);
    }
    return context;
  } catch (ex) {
    return undefined;
  }
}

function bell(_ctx: AudioContext, _at: number, _frequency: number) {
  const gain = _ctx.createGain();
  gain.gain.setValueAtTime(0.0001, _at);
  gain.gain.exponentialRampToValueAtTime(0.22, _at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, _at + 1.1);
  gain.connect(_ctx.destination);
  // fundamental plus a quiet inharmonic partial gives a small-bell timbre
  for (const [ratio, level] of [
    [1, 1],
    [2.76, 0.18],
  ] as const) {
    const osc = _ctx.createOscillator();
    const partial = _ctx.createGain();
    partial.gain.value = level;
    osc.type = 'sine';
    osc.frequency.value = _frequency * ratio;
    osc.connect(partial);
    partial.connect(gain);
    osc.start(_at);
    osc.stop(_at + 1.2);
  }
}

/** One gentle ding: "next step coming up". */
export function playDecentDing() {
  const ctx = audio();
  if (ctx) {
    bell(ctx, ctx.currentTime + 0.01, 1046.5);
  }
}

/** Two lower dings: "stop". */
export function playDecentDoneDing() {
  const ctx = audio();
  if (ctx) {
    bell(ctx, ctx.currentTime + 0.01, 784);
    bell(ctx, ctx.currentTime + 0.28, 784);
  }
}

/** Browsers only allow audio after a tap: call this from the start tap. */
export function unlockDecentAudio() {
  const ctx = audio();
  // not allowed yet (no tap in reach): the next tap anywhere starts it
  if (ctx && ctx.state !== 'running' && typeof document !== 'undefined') {
    document.addEventListener('pointerdown', () => audio(), {
      capture: true,
      once: true,
    });
  }
}

/**
 * The ding seen as well as heard (a quiet phone, a noisy kitchen): the
 * screen's edges glow green, once for a ding, twice for the stop.
 */
export function flashDecentCue(_times: 1 | 2, _warn = false) {
  // green for a cue, amber for a warning (over the limit)
  const rgb = _warn ? '240,150,0' : '5,199,147';
  if (typeof document === 'undefined' || !document.body) {
    return;
  }
  const el = document.createElement('div');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:2147483647;' +
    `box-shadow:inset 0 0 0 10px rgba(${rgb},0.95),inset 0 0 60px rgba(${rgb},0.6);` +
    'opacity:0;';
  document.body.appendChild(el);
  const frames: Keyframe[] = [];
  for (let i = 0; i < _times; i++) {
    frames.push({ opacity: 0 }, { opacity: 1 }, { opacity: 1 }, { opacity: 0 });
  }
  try {
    const anim = el.animate(frames, {
      duration: 700 * _times,
      easing: 'ease-in-out',
    });
    anim.onfinish = () => el.remove();
  } catch (ex) {
    el.remove();
  }
  // in case the animation never ends (e.g. a backgrounded page)
  setTimeout(() => el.remove(), 700 * _times + 500);
}

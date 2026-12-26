import { DecentProfileLiveSession } from './decentProfileLiveSession';

interface IXY {
  x: (Date | number | string | null)[];
  y: (number | null)[];
}

/**
 * Touching or dragging over a Decent chart: a thin vertical line with the
 * time and the pressure, flow and weight at that moment – measured where the
 * shot has got to, expected beyond. Fades 2 s after the touch ends.
 * Drawn as plain elements over the chart (Plotly's own hover doesn't work
 * well on touch, and the live chart redraws many times a second).
 */
export class DecentCrosshair {
  private readonly line: HTMLDivElement;
  private readonly box: HTMLDivElement;
  private hideTimer: ReturnType<typeof setTimeout> = undefined;
  // on the document, capturing: the chart's own layers (Plotly, the modal's
  // gestures) don't let a listener on the chart see the touch
  private touching = false;
  private readonly onDown = (e: PointerEvent) => {
    if (!this.onChart(e)) return;
    this.touching = true;
    this.safeShow(e.clientX);
  };
  private readonly onMove = (e: PointerEvent) => {
    if (this.touching || (e.buttons > 0 && this.onChart(e))) {
      this.safeShow(e.clientX);
    }
  };
  // a finger: once the page starts to pan, the browser cancels the pointer
  // and sends no more pointer moves – but touch moves still come, so the
  // line follows the finger smoothly; the touch's end hides it
  private readonly onTouchMove = (e: TouchEvent) => {
    const x = e.touches?.[0]?.clientX;
    if (this.touching && Number.isFinite(x)) {
      this.safeShow(x);
    }
  };
  private readonly onCancel = (e: PointerEvent) => {
    if (e.pointerType !== 'touch') this.onUp();
  };
  private readonly onUp = () => {
    if (!this.touching) return;
    this.touching = false;
    this.hideSoon();
  };
  private onChart(e: PointerEvent): boolean {
    if (!this.gd.isConnected) return false;
    const r = this.gd.getBoundingClientRect();
    return (
      e.clientX >= r.left &&
      e.clientX <= r.right &&
      e.clientY >= r.top &&
      e.clientY <= r.bottom
    );
  }

  constructor(
    private readonly gd: HTMLElement,
    private readonly session: () => DecentProfileLiveSession | undefined,
  ) {
    if (getComputedStyle(gd).position === 'static') {
      gd.style.position = 'relative';
    }
    this.line = document.createElement('div');
    this.line.style.cssText =
      'position:absolute;width:1px;background:#9e9e9e;pointer-events:none;display:none;z-index:5';
    this.box = document.createElement('div');
    this.box.style.cssText =
      'position:absolute;pointer-events:none;display:none;z-index:6;background:rgba(255,255,255,0.94);' +
      'border:1px solid #ddd;border-radius:8px;padding:4px 8px;font-size:12px;line-height:1.4;' +
      'color:#333;white-space:nowrap;box-shadow:0 1px 4px rgba(0,0,0,0.12)';
    gd.appendChild(this.line);
    gd.appendChild(this.box);
    document.addEventListener('pointerdown', this.onDown, true);
    document.addEventListener('pointermove', this.onMove, true);
    document.addEventListener('pointerup', this.onUp, true);
    document.addEventListener('pointercancel', this.onCancel, true);
    document.addEventListener('touchmove', this.onTouchMove, {
      capture: true,
      passive: true,
    });
    document.addEventListener('touchend', this.onUp, true);
    document.addEventListener('touchcancel', this.onUp, true);
  }

  public destroy() {
    clearTimeout(this.hideTimer);
    document.removeEventListener('pointerdown', this.onDown, true);
    document.removeEventListener('pointermove', this.onMove, true);
    document.removeEventListener('pointerup', this.onUp, true);
    document.removeEventListener('pointercancel', this.onCancel, true);
    document.removeEventListener('touchmove', this.onTouchMove, true);
    document.removeEventListener('touchend', this.onUp, true);
    document.removeEventListener('touchcancel', this.onUp, true);
    this.line.remove();
    this.box.remove();
  }

  private safeShow(_clientX: number) {
    try {
      this.show(_clientX);
    } catch (ex) {
      // a crosshair must never break the brew screen
      (
        window as unknown as { decentCrosshairError?: string }
      ).decentCrosshairError = String(ex);
    }
  }

  private show(_clientX: number) {
    const s = this.session();
    const area = this.gd.querySelector('.nsewdrag');
    const ax = (this.gd as any)._fullLayout?.xaxis;
    if (!s || !area || !ax) return;
    const r = area.getBoundingClientRect();
    if (_clientX < r.left || _clientX > r.right) return;
    const g = this.gd.getBoundingClientRect();
    const t = ax.p2l(_clientX - r.left) as number;
    const seconds = Math.max(0, Math.round((t - ax.p2l(0)) / 1000));
    const tr = s.traces;
    // a finished shot shows what was measured only – nothing beyond its end
    const done = s.tracker.isFinished();
    const pick = (_live: IXY, _expected: IXY) =>
      DecentCrosshair.at(_live, t) ??
      (done ? undefined : DecentCrosshair.at(_expected, t));
    const p = pick(tr.livePressure, tr.idealPressure);
    const f = pick(tr.liveFlow, tr.idealFlow);
    const w = pick(tr.liveWeight, tr.idealWeight);
    const f1 = (v: number | undefined) =>
      v === undefined ? '–' : (Math.round(v * 10) / 10).toFixed(1);
    this.box.innerHTML = `<b>${seconds} s</b><br>${f1(p)} bar<br>${f1(f)} g/s<br>${f1(w)} g`;
    const x = _clientX - g.left;
    this.line.style.left = `${x}px`;
    this.line.style.top = `${r.top - g.top}px`;
    this.line.style.height = `${r.height}px`;
    this.line.style.display = 'block';
    this.box.style.display = 'block';
    // beside the line, on the side with room
    const right = _clientX < r.left + r.width / 2;
    this.box.style.top = `${r.top - g.top + 4}px`;
    this.box.style.left = right ? `${x + 8}px` : '';
    this.box.style.right = right ? '' : `${g.right - _clientX + 8}px`;
    clearTimeout(this.hideTimer);
  }

  private hideSoon() {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      this.line.style.display = 'none';
      this.box.style.display = 'none';
    }, 2000);
  }

  /** a trace's value at time t (ms), between its points; none outside */
  public static at(_trace: IXY, _t: number): number | undefined {
    const xs = _trace?.x ?? [];
    const ys = _trace?.y ?? [];
    let prev = -1;
    for (let i = 0; i < xs.length; i++) {
      if (!xs[i] || ys[i] === null || ys[i] === undefined) continue;
      const xi = new Date(xs[i]).getTime();
      if (xi >= _t) {
        if (xi === _t || prev < 0) return xi === _t ? ys[i] : undefined;
        const x0 = new Date(xs[prev]).getTime();
        const k = (_t - x0) / (xi - x0);
        return ys[prev] + (ys[i] - ys[prev]) * k;
      }
      prev = i;
    }
    return undefined;
  }
}

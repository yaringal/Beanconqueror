// usage: node drive.js '<json actions>'
// actions: {go:url} {click:text, within?:selector} {type:{sel,text}} {wait:ms} {shot:name} {dump:1} {eval:js}
const puppeteer = require('puppeteer-core');
(async () => {
  const actions = JSON.parse(process.argv[2]);
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'], headless: 'new', userDataDir: '/home/claude/shots/profile' });
  const p = await b.newPage();
  // the profile persists between runs: never serve an old build's files
  await p.setCacheEnabled(false);
  const vp = actions.find(a => a.viewport)?.viewport || {};
  await p.setViewport({ width: vp.w || 390, height: vp.h || 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on('pageerror', e => console.log('PAGEERR', e.message.slice(0, 160)));
  await p.goto(actions[0].go || 'http://localhost:8100/', { waitUntil: 'networkidle2', timeout: 60000 });
  await new Promise(r => setTimeout(r, 4000));
  for (const a of actions.slice(actions[0].go ? 1 : 0)) {
    if (a.click !== undefined) {
      const ok = await p.evaluate((t, within, nth) => {
        const root = within ? [...document.querySelectorAll(within)].pop() : document;
        const sel = 'ion-button,button,ion-item,ion-segment-button,ion-chip,ion-select-option,ion-tab-button,ion-menu-button,ion-radio,ion-checkbox,a,ion-label,ion-card,ion-fab-button,[tappable],div.alert-radio-label,button.alert-button,ion-icon';
        const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
        const all = [...root.querySelectorAll(sel)].filter(vis);
        let m = all.filter(e => (e.innerText || e.getAttribute('aria-label') || '').trim() === t);
        if (!m.length) m = all.filter(e => (e.innerText || e.getAttribute('aria-label') || '').trim().includes(t));
        const el = m[Math.min(nth || 0, m.length - 1)];
        if (!el) return false;
        el.scrollIntoView({ block: 'center' }); el.click(); return true;
      }, a.click, a.within, a.nth);
      console.log('click', a.click, ok);
      await new Promise(r => setTimeout(r, a.after ?? 1200));
    }
    if (a.type) {
      await p.evaluate((sel, text, nth) => {
        const els = [...document.querySelectorAll(sel)];
        const el = els[nth || 0]; if (!el) return;
        const inp = el.querySelector('input,textarea') || el;
        inp.focus(); inp.value = text; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true }));
        el.dispatchEvent(new CustomEvent('ionInput', { bubbles: true, detail: { value: text } }));
        el.dispatchEvent(new CustomEvent('ionChange', { bubbles: true, detail: { value: text } }));
      }, a.type.sel, a.type.text, a.type.nth);
      await new Promise(r => setTimeout(r, 400));
    }
    if (a.tap) {
      const r = await p.evaluate(async (css, nth, text) => {
        let els = [...document.querySelectorAll(css)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; });
        if (text) els = els.filter(e => (e.innerText || '').includes(text));
        const e = nth === 'last' ? els[els.length - 1] : els[nth || 0];
        if (!e) return null; e.scrollIntoView({ block: 'center' }); await new Promise(res => setTimeout(res, 400)); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      }, a.tap, a.nth, a.text);
      if (r) await p.mouse.click(r.x, r.y);
      console.log('tap', a.tap, !!r);
      await new Promise(res => setTimeout(res, a.after ?? 1200));
    }
    if (a.wait) await new Promise(r => setTimeout(r, a.wait));
    if (a.eval) console.log('eval:', await p.evaluate(a.eval));
    if (a.scroll !== undefined) { await p.evaluate(y => { const c = [...document.querySelectorAll('ion-content')].pop(); c && c.scrollToPoint ? c.scrollToPoint(0, y, 0) : window.scrollTo(0, y); }, a.scroll); await new Promise(r => setTimeout(r, 600)); }
    if (a.shot) { await p.screenshot({ path: a.shot + '.png' }); console.log('shot', a.shot); }
    if (a.dump) console.log('---\n' + (await p.evaluate(() => { const m = [...document.querySelectorAll('ion-modal, ion-alert, ion-action-sheet, ion-popover')].pop(); return (m || document.body).innerText; })).slice(0, a.dump === 1 ? 1500 : a.dump));
  }
  await b.close();
})();

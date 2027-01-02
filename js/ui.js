// Små byggeklosser som alle sidene deler.

/** h('button', { class: 'btn', onclick: fn, 'aria-label': 'Lukk' }, 'tekst', node, [noder]) */
export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'style' && typeof v === 'object') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
    else if (['value', 'checked', 'disabled', 'hidden'].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

const PATHS = {
  dumbbell: '<path d="M8 12h8M8 6.5v11M5 9v6M16 6.5v11M19 9v6M3 12h2M19 12h2"/>',
  swap: '<path d="M5 9h13l-3.5-3.5M19 15H6l3.5 3.5"/>',
  figure: '<circle cx="12" cy="5" r="2.2"/><path d="M12 8.5v6M6.5 10.5L12 9.5l5.5 1M12 14.5L8.5 20.5M12 14.5l3.5 6"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  contrast: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5a8.5 8.5 0 010 17z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  next: '<path d="M9 5l7 7-7 7"/>',
  down: '<path d="M5 9l7 7 7-7"/>',
  play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/>',
  pause: '<path d="M8.5 5.5v13M15.5 5.5v13" stroke-width="2.6"/>',
  skipNext: '<path d="M6 6v12l9-6z" fill="currentColor"/><path d="M18.5 6v12"/>',
  skipPrev: '<path d="M18 6v12l-9-6z" fill="currentColor"/><path d="M5.5 6v12"/>',
  chart: '<path d="M5 20v-6M12 20V9M19 20V4" stroke-width="2"/>',
  edit: '<path d="M4.5 19.5l1-4.2L16 4.8a1.8 1.8 0 012.6 0l.6.6a1.8 1.8 0 010 2.6L8.7 18.5z"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l.8 12.5h9.4L17.5 7M10.3 11v5M13.7 11v5"/>',
  sound: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4.2 4.2 0 010 6M18 6.5a7.8 7.8 0 010 11"/>',
  mute: '<path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M16 9.8l4.5 4.5M20.5 9.8L16 14.3"/>',
  more: '<path d="M5.5 12h.01M12 12h.01M18.5 12h.01" stroke-width="2.6"/>',
  save: '<path d="M12 3.5v11M7.5 10.5l4.5 4.5 4.5-4.5M4.5 19.5h15"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
};

/** Ikon som SVG-element. Alltid dekorativt: gi knappen rundt en aria-label. */
export function icon(name) {
  const t = document.createElement('template');
  t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PATHS[name]}</svg>`;
  return t.content.firstChild;
}

// Siden hun kom fra, uten #. Lytteren her står før app.js sin, så den er oppdatert når siden tegnes.
let from = '';
export const cameFrom = () => from;
/** Tegner siden hun står på, på nytt. */
export const redraw = () => dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }));

// Hvert åpne ark har sitt eget steg i historikken, { sheet: antall åpne ark }, så et sveip tilbake lukker det øverste
// arket i stedet for å forlate siden. Lukkes arket på en annen måte, går vi tilbake ett steg selv.
const sheets = []; // åpne ark, nederste først
let closed = -1000; // da det siste arket ble lukket
let tap = {}; // det siste trykket hennes
let waiting = []; // lukkede ark som ikke kan svare før historikken er på plass
let leaving = 0; // tidsur mens vi venter på at history.go skal virke

const level = () => history.state?.sheet ?? 0;
const closeAbove = (n) => { while (sheets.length > n) sheets.pop().close(); };

function settle() {
  if (leaving) return;
  const extra = level() - sheets.length;
  if (extra > 0) {
    // Kommer det aldri noe popstate, finnes ikke steget, og da skal arkene likevel svare.
    leaving = setTimeout(() => { leaving = 0; history.replaceState({ ...history.state, sheet: sheets.length }, ''); settle(); }, 1000);
    history.go(-extra);
    return;
  }
  for (let n = level() + 1; n <= sheets.length; n++) history.pushState({ sheet: n }, '');
  const done = waiting;
  waiting = [];
  done.forEach((resolve) => resolve());
}

if (globalThis.history) {
  addEventListener('hashchange', (e) => { if (e.oldURL !== e.newURL) from = e.oldURL.split('#')[1] ?? ''; });
  // Det andre trykket på knappen som lukket et ark, skal ikke treffe siden som kommer fram under.
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    const same = Math.hypot(e.clientX - tap.clientX, e.clientY - tap.clientY) < 40;
    if (same && performance.now() - closed < 500) { e.preventDefault(); e.stopImmediatePropagation(); } else tap = e;
  }, true);
  addEventListener('popstate', () => {
    clearTimeout(leaving);
    if (!leaving) closeAbove(level());
    leaving = 0;
    settle();
  });
  settle(); // lastet siden på nytt med et ark åpent
}

/**
 * Ark nedenfra. Svaret kommer når steget i historikken er borte, så det er trygt å bytte side rett etterpå. actions: [{ label, value, kind: 'primary'|'danger'|'plain', onclick }]
 * Resolver med valgt value, eller null hvis arket lukkes. onclick som returnerer false holder arket åpent.
 * body kan være tekst eller node(r). Gir også tilgang til dialog-elementet via onopen(dialog).
 */
export function sheet({ title, body, actions = [], onopen }) {
  return new Promise((resolve) => {
    let result = null;
    const opened = performance.now();
    const dlg = h('dialog', { class: 'sheet', 'aria-label': title },
      h('h2', {}, title),
      body && h('div', { class: 'sheet-body' }, body),
      actions.length > 0 && h('div', { class: 'sheet-actions' }, actions.map((a) => h('button', {
        type: 'button',
        class: `btn btn-block ${a.kind ? `btn-${a.kind}` : ''}`,
        onclick: () => {
          if (a.onclick?.() === false) return;
          result = a.value ?? null;
          dlg.close();
        },
      }, a.label))),
    );
    // Det andre trykket i et dobbelttrykk skal verken velge noe i arket det første åpnet, eller lukke det.
    dlg.addEventListener('click', (e) => { if (performance.now() - opened < 350) { e.preventDefault(); e.stopImmediatePropagation(); } }, true);
    dlg.addEventListener('click', (e) => { if (e.target === dlg && outside(dlg, e)) dlg.close(); });
    dlg.addEventListener('close', () => {
      closed = performance.now();
      dlg.remove();
      if (sheets.includes(dlg)) sheets.splice(sheets.indexOf(dlg), 1);
      waiting.push(() => resolve(result));
      settle();
    });
    holdPage(dlg);
    document.body.append(dlg);
    dlg.showModal();
    sheets.push(dlg);
    settle();
    onopen?.(dlg);
  });
}

/** iOS ruller siden bak når det under fingeren ikke kan rulle den veien. Da skal ingenting skje. */
function holdPage(dlg) {
  let from;
  const scrolls = (el, dx, dy) => {
    const { overflowX, overflowY } = getComputedStyle(el);
    const has = (overflow, size, view, at, d) => /auto|scroll/.test(overflow) && size > view + 1 && (d > 0 ? at > 0 : at + view < size - 1);
    return Math.abs(dx) > Math.abs(dy)
      ? has(overflowX, el.scrollWidth, el.clientWidth, el.scrollLeft, dx)
      : has(overflowY, el.scrollHeight, el.clientHeight, el.scrollTop, dy);
  };
  dlg.addEventListener('touchstart', (e) => { from = e.touches[0]; }, { passive: true });
  dlg.addEventListener('touchmove', (e) => {
    const [to] = e.touches;
    if (e.touches.length > 1 || !e.cancelable) return;
    for (let el = e.target; el && !outside(dlg, from); el = el === dlg ? null : el.parentElement) {
      if (scrolls(el, to.clientX - from.clientX, to.clientY - from.clientY)) return;
    }
    e.preventDefault();
  }, { passive: false });
}

function outside(el, e) {
  const r = el.getBoundingClientRect();
  return e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right;
}

/** Datofelt uten framtid. onpick(dag) kalles med «2026-12-30», og kan si nei med false. */
export function dateField(value, onpick) {
  let day = value;
  return h('div', {},
    h('label', { class: 'label', for: 'date' }, 'Dato'),
    h('input', {
      class: 'input input-line', id: 'date', type: 'date', value, max: isoDay(Date.now()),
      onchange: (e) => {
        const future = e.target.value > isoDay(Date.now()); // iOS håndhever ikke max
        if (future || !e.target.value) {
          e.target.value = day;
          if (future) toast('Datoen kan ikke være fram i tid');
          return;
        }
        if (onpick(e.target.value) === false) e.target.value = day; else day = e.target.value;
      },
    }));
}

let toastTimer;
/** toast('Økta er slettet', { label: 'Angre', onclick }) */
export function toast(message, action, ms = action ? 7000 : 3000) {
  document.querySelector('.toast')?.remove();
  clearTimeout(toastTimer);
  const el = h('div', { class: 'toast', role: 'status' }, message,
    action && h('button', { type: 'button', onclick: () => { el.remove(); action.onclick(); } }, action.label));
  document.body.append(el);
  toastTimer = setTimeout(() => el.remove(), ms);
}

// ---------- Formatering ----------

const nf = new Intl.NumberFormat('nb-NO', { maximumFractionDigits: 2 });
export const num = (n) => nf.format(n);

/** «42,5» → 42.5, tomt eller ugyldig → null */
export function parseNum(text) {
  const n = parseFloat(String(text).replace(',', '.').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** 1695 → «28:15» */
export const clock = (sec) => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;

/** Som clock, men med timer når det trengs: «1:05:30» */
export function duration(sec) {
  const s = Math.round(sec);
  return s < 3600 ? clock(s) : `${Math.floor(s / 3600)}:${clock(s % 3600).padStart(5, '0')}`;
}

/** Datoen slik <input type="date"> vil ha den, i lokal tid, og midt på den dagen. */
export const isoDay = (date) => {
  const d = new Date(date);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};
export const noon = (day) => new Date(`${day}T12:00`);

/** En dag som har vært, og ikke i dag. */
export const isPastDay = (day) => /^\d{4}-\d\d-\d\d$/.test(day ?? '') && !Number.isNaN(noon(day).getTime()) && day < isoDay(Date.now());

const df = (opts) => { const f = new Intl.DateTimeFormat('nb-NO', opts); return (d) => f.format(new Date(d)); };
export const dateShort = df({ day: 'numeric', month: 'short' });
export const dateLong = df({ weekday: 'long', day: 'numeric', month: 'long' });
export const upper = (text) => text[0].toUpperCase() + text.slice(1);
/** «Onsdag 30. desember 2026», uten årstall når det er i år. */
export function dateFull(date) {
  const year = new Date(date).getFullYear();
  return upper(dateLong(date)) + (year === new Date().getFullYear() ? '' : ` ${year}`);
}

/** «i dag», «i går», «for 3 dager siden», ellers «12. mars» */
export function dateRelative(d) {
  const day = (x) => { const t = new Date(x); t.setHours(0, 0, 0, 0); return t; };
  const days = Math.round((day(Date.now()) - day(d)) / 864e5);
  if (days === 0) return 'i dag';
  if (days === 1) return 'i går';
  if (days > 1 && days < 7) return `for ${days} dager siden`;
  return dateShort(d);
}

/** Øvelser med en vekt i hver hånd føres per hånd. Hardt mellomrom, så «per hånd» aldri deles. */
export const kgUnit = (ex) => (ex.perHand ? 'kg per\u00a0hånd' : 'kg');
/** Hvor mange ganger et sett teller i «løftet til sammen». */
export const timesLifted = (ex) => (ex.each ? 2 : 1) * (ex.perHand ? 2 : 1);

/** Ett sett som tekst: «40 kg × 10», «10 reps», «35 sek» */
export function setText(set) {
  if (set.sec != null) return `${num(set.sec)} sek`;
  if (set.kg) return `${num(set.kg)} kg × ${set.reps ?? 0}`;
  return `${set.reps ?? 0} reps`;
}

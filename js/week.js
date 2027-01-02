// Én kalenderuke, mandag til søndag: hvilke dager hun har trent, og hvor mange økter det ble.

import { getSessions, mondayOf } from './store.js';
import { dateLong, dateShort, h, icon, isoDay, sheet, upper } from './ui.js';

export const PER_WEEK = 3; // målet hennes

// ---------- Beregninger ----------

export const addDays = (date, days) => { const d = new Date(date); d.setDate(d.getDate() + days); return d; };

/** ISO-ukenummer: uka tilhører året torsdagen ligger i. */
export function weekNumber(date) {
  const thursday = addDays(mondayOf(date), 3);
  const day = (Date.UTC(thursday.getFullYear(), thursday.getMonth(), thursday.getDate()) - Date.UTC(thursday.getFullYear(), 0, 1)) / 864e5;
  return Math.floor(day / 7) + 1;
}

/** «14.–20. des.» eller «28. des.–3. jan.» */
export function weekDates(date) {
  const from = mondayOf(date);
  const to = addDays(from, 6);
  return `${from.getMonth() === to.getMonth() ? `${from.getDate()}.` : dateShort(from)}–${dateShort(to)}`;
}

/** De sju dagene i uka, med øktene som startet den dagen: styrke før intervaller og løpeturer, så nyeste først. */
export function weekDays(sessions, date) {
  const alone = (s) => ['interval', 'run'].includes(s.workoutId);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(mondayOf(date), i);
    const key = day.toDateString();
    return {
      date: day,
      sessions: sessions.filter((s) => new Date(s.startedAt).toDateString() === key)
        .sort((a, b) => alone(a) - alone(b) || b.startedAt.localeCompare(a.startedAt)),
    };
  });
}

/** «2 av 3», men «4» når hun har tatt flere enn målet. */
export const weekCount = (n) => [String(n), n > PER_WEEK ? 'økter' : `av ${PER_WEEK} økter`];

export function weekName(date, now = new Date()) {
  const monday = mondayOf(date).getTime();
  if (monday === mondayOf(now).getTime()) return 'Denne uka';
  if (monday === addDays(mondayOf(now), -7).getTime()) return 'Forrige uke';
  return `Uke ${weekNumber(date)}`;
}

// ---------- Visning ----------

const LETTERS = 'MTOTFLS';

function dayView({ date, sessions }, now) {
  const today = date.toDateString() === now.toDateString();
  const names = sessions.map((s) => (s.workoutId === 'interval' ? s.title : s.name));
  const props = {
    class: 'week-day',
    'data-state': sessions.length ? 'done' : date > now && 'ahead',
    'aria-current': today && 'date',
    'aria-label': `${dateLong(date)}${today ? ', i dag' : ''}: ${names.join(' og ') || 'ingen økt'}`,
  };
  const inside = [
    h('span', { class: 'week-letter', 'aria-hidden': 'true' }, LETTERS[(date.getDay() + 6) % 7]),
    h('span', { class: 'week-date num', 'aria-hidden': 'true' }, String(date.getDate()),
      sessions.length > 1 && h('span', { class: 'week-more' }, sessions.map(() => h('i')))),
  ];
  if (!sessions.length && date > now) return h('span', { ...props, role: 'img' }, inside);
  if (!sessions.length) {
    return h('a', { ...props, 'aria-label': `${props['aria-label']}. Legg til`, href: today ? '#ny' : `#ny-${isoDay(date)}` }, inside);
  }
  const open = (s) => { location.hash = `#logg-${s.id}`; };
  if (sessions.length === 1) return h('a', { ...props, href: `#logg-${sessions[0].id}` }, inside);
  return h('button', {
    ...props,
    type: 'button',
    onclick: () => sheet({
      title: upper(dateLong(date)),
      actions: sessions.map((s, i) => ({ label: names[i], onclick: () => open(s) })),
    }),
  }, inside);
}

/**
 * Uka som element. navigable gir forrige og neste uke.
 * element.show(dato) bytter uke, og onchange(mandag) kalles når hun blar.
 */
export function weekView({ navigable = false, onchange } = {}) {
  const sessions = getSessions();
  let now = new Date();
  // Et år bakover, så hun kan føre inn økter fra før hun fikk appen.
  const first = Math.min(mondayOf(sessions.at(-1)?.startedAt ?? now), mondayOf(addDays(now, -364)));
  let monday;

  const title = h('h2', { class: 'week-title' });
  const dates = h('p', { class: 'week-dates num' });
  const days = h('div', { class: 'week-days' });
  const count = h('p', { class: 'week-count' });
  const reached = h('p', { class: 'week-reached' }, 'Målet for uka er nådd');

  const hint = h('p', { class: 'week-hint' }, 'Trykk på en dag for å føre en økt der.');

  const step = (glyph, label, delta) => h('button', {
    type: 'button', class: 'icon-btn', 'aria-label': label,
    onclick: () => { show(addDays(monday, delta)); onchange?.(monday); },
  }, icon(glyph));
  const back = step('back', 'Forrige uke', -7);
  const forward = step('next', 'Neste uke', 7);

  const show = (date) => {
    monday = mondayOf(date);
    const week = weekDays(sessions, monday);
    const n = week.reduce((sum, d) => sum + d.sessions.length, 0);
    const name = weekName(monday, now);
    const [number, rest] = weekCount(n);
    const year = now - monday > 300 * 864e5 ? ` ${addDays(monday, 3).getFullYear()}` : '';
    title.textContent = name;
    dates.textContent = `${/\d/.test(name) ? '' : `Uke ${weekNumber(monday)}, `}${weekDates(monday)}${year}`;
    days.replaceChildren(...week.map((d) => dayView(d, now)));
    count.replaceChildren(h('strong', { class: 'num' }, number), ` ${rest}`);
    reached.hidden = n < PER_WEEK;
    hint.hidden = monday >= mondayOf(now);
    back.disabled = monday <= first;
    forward.disabled = monday >= mondayOf(now);
  };
  show(now);

  const view = h('section', { class: 'week', 'aria-label': 'Uka di' },
    h('div', { class: 'week-head' },
      h('div', { 'aria-live': navigable && 'polite' }, title, dates),
      navigable && h('div', { class: 'week-nav' }, back, forward)),
    days,
    h('div', { class: 'week-foot' }, count, reached),
    hint);
  view.show = show;

  // iOS holder appen åpen i dagevis: våkner den en annen dag, er det en ny dag og kanskje ei ny uke.
  const wake = () => {
    if (!view.isConnected) { document.removeEventListener('visibilitychange', wake); return; }
    if (new Date().toDateString() === now.toDateString()) return;
    const current = monday.getTime() === mondayOf(now).getTime();
    now = new Date();
    show(current ? now : monday);
  };
  document.addEventListener('visibilitychange', wake);
  return view;
}

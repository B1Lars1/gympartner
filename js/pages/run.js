// Løpetur ute: #lop for en ny, #lop-<dag> i ettertid, og #logg-<id> for en som er lagret.
// Hun skriver distanse og tid. Tempo og fart regnes alltid ut, og lagres ikke.

import { addRun, getRunDraft, getSession, getSessions, lastSaveOk, moveSession, setRunDraft, updateSession } from '../store.js';
import { dateField, duration, h, icon, isoDay, isPastDay, num, parseNum, sheet } from '../ui.js';
import { confetti } from '../confetti.js';
import { pace, readRun, speed, speedText } from '../pace.js';
import { PER_WEEK, weekDays } from '../week.js';
import { backLink, dayOf, noteField, notSaved, removeSession, saveWarning } from './workout.js';

const typedOf = ({ km, sec }) => ({
  km: num(km).replace(/\s/g, ''), h: sec >= 3600 ? String(Math.floor(sec / 3600)) : '', m: String(Math.floor(sec / 60) % 60), s: String(sec % 60).padStart(2, '0'),
});

/** Feltene, og linja med tempo og fart. typed endres mens hun skriver. */
function runFields(typed, oninput) {
  const result = h('p', { class: 'run-result num', role: 'status' });
  const sync = () => {
    const run = readRun(typed);
    const odd = run && (speed(run) > 25 || speed(run) < 2);
    result.textContent = run ? `${pace(run)} · ${speedText(run)} km/t${odd ? '. Stemmer tallene?' : ''}` : 'Tempo og fart regnes ut for deg';
  };
  const field = (key, label, unit, maxlength) => h('label', { class: 'run-field' },
    h('input', {
      type: 'text', inputmode: key === 'km' ? 'decimal' : 'numeric', autocomplete: 'off', maxlength, 'aria-label': label, placeholder: '0', value: typed[key], 'data-key': key,
      onfocus: (e) => { const el = e.target; requestAnimationFrame(() => el.setSelectionRange(0, el.value.length)); },
      oninput: (e) => { typed[key] = e.target.value; sync(); oninput(); },
    }), h('span', { 'aria-hidden': 'true' }, unit));
  const el = h('div', { class: 'run-fields' },
    h('p', { class: 'label' }, 'Distanse'), field('km', 'Distanse i kilometer', 'km', 6),
    h('p', { class: 'label' }, 'Tid'), h('div', { class: 'run-time' }, field('h', 'Timer', 't', 2), field('m', 'Minutter', 'min', 3), field('s', 'Sekunder', 'sek', 2)),
    result);
  sync();
  return { el, focus: () => el.querySelector(`[data-key="${parseNum(typed.km) ? 'm' : 'km'}"]`).focus() };
}

const head = (sub) => h('header', { class: 'page-head' }, h('h1', {}, 'Løpetur'), sub);

export function runPage(root, day) {
  const today = isoDay(Date.now());
  if (day && !isPastDay(day)) { location.replace('#lop'); return; }
  const date = day ?? today;
  const draft = getRunDraft();
  // Det hun rakk å skrive, står der hvis hun var innom en annen app. Dagen etter begynner hun på nytt.
  const typed = draft?.typed === today && draft.date === date ? draft : { typed: today, date, km: '', h: '', m: '', s: '', note: '' };
  const warning = saveWarning();
  const keep = () => warning.report(setRunDraft(typed));
  const fields = runFields(typed, () => { missing.textContent = ''; keep(); });
  const missing = h('p', { class: 'run-missing', role: 'alert' });
  let saved = false;

  async function save() {
    if (saved) return;
    const run = readRun(typed);
    if (!run) {
      missing.textContent = parseNum(typed.km) ? 'Skriv inn hvor lang tid du brukte.' : 'Skriv inn hvor langt du løp.';
      fields.focus();
      return;
    }
    saved = true;
    document.activeElement?.blur();
    const before = getSessions().flatMap((s) => s.run ?? []);
    const session = addRun({ ...run, date: typed.date, note: typed.note });
    const here = location.hash;
    const goTo = lastSaveOk() ? await showSummary(session, before) : await notSaved();
    if (location.hash === here) location.replace(goTo ?? '#hjem');
  }

  root.append(
    backLink(day ? `#ny-${day}` : '#ny', 'Velg økt'),
    head(),
    warning.el,
    fields.el,
    h('section', { class: 'section' }, dateField(date, (d) => {
      typed.date = d;
      history.replaceState(history.state, '', d === today ? '#lop' : `#lop-${d}`);
      keep();
    })),
    noteField(typed, keep),
    h('footer', { class: 'wo-end' }, missing,
      h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: save }, 'Lagre løpeturen')));
}

/** Resolver med siden hun skal til. */
function showSummary({ startedAt, run }, before) {
  const goal = weekDays(getSessions(), startedAt).reduce((n, d) => n + d.sessions.length, 0) === PER_WEEK;
  const best = before.length > 0 && [
    before.every((r) => run.km > r.km) && 'Den lengste turen din til nå',
    before.every((r) => speed(run) > speed(r)) && 'Den raskeste snittfarten din til nå',
  ].filter(Boolean);
  const stat = (value, unit, label) => h('div', {}, h('dt', {}, label), h('dd', { class: 'num' }, value, h('small', {}, unit)));
  return sheet({
    title: 'Bra løpt',
    body: [
      h('p', { class: 'num' }, `${num(run.km)} km på ${duration(run.sec)} er lagret.`),
      goal && h('p', { class: 'wo-goal' }, 'Ukas tredje økt. Målet er nådd.'),
      h('dl', { class: 'wo-totals' }, stat(duration(run.sec / run.km), 'per km', 'Tempo'), stat(speedText(run), 'km/t', 'Snittfart')),
      best && best.map((text) => h('p', { class: 'run-best' }, text)),
    ].filter(Boolean),
    actions: [
      { label: 'Ferdig', kind: 'primary' },
      { label: 'Se statistikk', value: '#statistikk', kind: 'plain' },
    ],
    onopen: (dlg) => {
      const title = dlg.querySelector('h2');
      title.tabIndex = -1;
      title.focus();
      if (goal) setTimeout(confetti, 280, dlg);
    },
  });
}

export function savedRunPage(root, id) {
  const session = getSession(id);
  const typed = typedOf(session.run);
  const warning = saveWarning();
  const sub = h('p', { class: 'sub' }, dayOf(session));
  const missing = h('p', { class: 'run-missing', role: 'alert' });
  const changed = () => {
    const run = readRun(typed);
    missing.textContent = run ? '' : 'Fyll ut både distanse og tid, så lagres endringen.';
    if (run) session.run = run;
    warning.report(updateSession(session));
    sub.textContent = dayOf(session);
  };
  root.append(
    backLink('#statistikk', 'Statistikk'),
    head(sub),
    warning.el,
    runFields(typed, changed).el,
    missing,
    h('section', { class: 'section' }, dateField(isoDay(session.startedAt), (day) => { moveSession(session, day); changed(); })),
    noteField(session, changed),
    h('footer', { class: 'wo-end' },
      h('p', { class: 'muted' }, 'Endringer lagres med en gang.'),
      h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: () => removeSession(session) }, icon('trash'), 'Slett løpeturen')));
}

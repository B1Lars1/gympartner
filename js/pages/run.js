// Løpetur ute: #lop for en ny, #lop-<dag> i ettertid, og #logg-<id> for en som er lagret.
// Hun skriver distanse og tid. Tempo og fart regnes alltid ut, og lagres ikke.

import {
  addRun, discardRunDraft, getRunDraft, getSession, getSessions, lastSaveOk, moveSession, saveRunDraft, updateSession,
} from '../store.js';
import { dateField, dateFull, duration, h, icon, isoDay, isPastDay, num, parseNum, redraw, sheet, toast } from '../ui.js';
import { confetti } from '../confetti.js';
import { pace, readRun, speed, speedText } from '../pace.js';
import { PER_WEEK, weekDays } from '../week.js';
import { backLink, noteField, notSaved, removeSession, saveWarning, wayBack } from './workout.js';

const typedOf = ({ km, sec }) => ({
  km: num(km).replace(/\s/g, ''), h: sec >= 3600 ? String(Math.floor(sec / 3600)) : '', m: String(Math.floor(sec / 60) % 60), s: String(sec % 60).padStart(2, '0'),
});

const hashOf = (date) => (isPastDay(date) ? `#lop-${date}` : '#lop');
/** Trolig en skrivefeil, som 52 for 5,2. */
const isOdd = (run) => speed(run) > 25 || speed(run) < 2;

/** Feltene, og linja med tempo og fart. typed endres mens hun skriver. */
function runFields(typed, oninput) {
  const result = h('p', { class: 'run-result num', role: 'status' });
  const sync = () => {
    const run = readRun(typed);
    const odd = Boolean(run) && isOdd(run);
    result.classList.toggle('is-odd', odd);
    result.textContent = run ? `${odd ? 'Stemmer tallene? ' : ''}${pace(run)} · ${speedText(run)} km/t` : 'Tempo og fart regnes ut for deg';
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
  if (day && !isPastDay(day)) { location.replace('#lop'); return undefined; }
  const date = day ?? today;
  // Det hun rakk å skrive, står der når hun har vært innom en annen app.
  const typed = getRunDraft(date) ?? { date, km: '', h: '', m: '', s: '', note: '' };
  const warning = saveWarning();
  const discard = h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: () => {
    const backup = structuredClone(typed);
    discardRunDraft(typed.date);
    location.replace('#hjem');
    toast('Løpeturen er forkastet', { label: 'Angre', onclick: () => { saveRunDraft(backup); location.hash = hashOf(backup.date); } });
  } }, 'Forkast løpeturen');
  const keep = () => { warning.report(saveRunDraft(typed)); sync(); };
  const sync = () => { discard.hidden = !getRunDraft(typed.date); };
  const missing = h('p', { class: 'run-missing', role: 'alert' });
  const fields = runFields(typed, () => { missing.textContent = ''; keep(); });
  let saving = false;

  async function save() {
    if (saving) return;
    const run = readRun(typed);
    if (!run) {
      missing.textContent = parseNum(typed.km) ? 'Skriv inn hvor lang tid du brukte.' : 'Skriv inn hvor langt du løp.';
      fields.focus();
      return;
    }
    saving = true;
    document.activeElement?.blur();
    if (isOdd(run) && !await sheet({
      title: `Stemmer ${num(run.km)} km på ${duration(run.sec)}?`,
      body: `Det blir ${speedText(run)} km/t.`,
      actions: [{ label: 'Rett tallene', kind: 'primary' }, { label: 'Lagre likevel', value: true, kind: 'plain' }],
    })) { saving = false; return; }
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
      if (d !== typed.date && getRunDraft(d)) { // den dagen har alt en påbegynt løpetur
        if (!getRunDraft(typed.date)) { location.replace(hashOf(d)); return true; }
        toast('Du har alt en påbegynt løpetur den dagen');
        return false;
      }
      discardRunDraft(typed.date);
      typed.date = d;
      history.replaceState(history.state, '', hashOf(d));
      keep();
      return true;
    })),
    noteField(typed, keep),
    h('footer', { class: 'wo-end' }, missing,
      h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: save }, 'Lagre løpeturen'), discard));
  sync();

  // Har appen ligget åpen til en ny dag, gjelder siden i dag. Det hun alt har skrevet, hører til dagen hun skrev det.
  const wake = () => {
    if (document.hidden || saving || typed.date !== today || today === isoDay(Date.now())) return;
    if (getRunDraft(today)) location.replace(hashOf(today)); else redraw();
  };
  document.addEventListener('visibilitychange', wake);
  return () => document.removeEventListener('visibilitychange', wake);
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
      h('p', { class: 'num' }, `${num(run.km)} km på ${duration(run.sec)} er lagret${isoDay(startedAt) === isoDay(Date.now()) ? '' : ` på ${dateFull(startedAt).toLowerCase()}`}.`),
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
  const back = wayBack();
  const sub = h('p', { class: 'sub' }, dateFull(session.startedAt));
  const missing = h('p', { class: 'run-missing', role: 'alert' });
  const changed = () => {
    const run = readRun(typed);
    missing.textContent = run ? '' : 'Fyll ut både distanse og tid, så lagres endringen.';
    if (run) session.run = run;
    warning.report(updateSession(session));
    sub.textContent = dateFull(session.startedAt);
  };
  root.append(
    backLink(...back),
    head(sub),
    warning.el,
    runFields(typed, changed).el,
    missing,
    h('section', { class: 'section' }, dateField(isoDay(session.startedAt), (day) => { moveSession(session, day); changed(); })),
    noteField(session, changed),
    h('footer', { class: 'wo-end' },
      h('p', { class: 'muted' }, 'Endringer lagres med en gang.'),
      h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: () => removeSession(session, back[0]) }, icon('trash'), 'Slett løpeturen')));
}

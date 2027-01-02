// Økta hun holder på med (#okt-<id>), en økt hun fører i ettertid (#okt-<id>@<dag>) og redigering av en lagret økt (#logg-<id>).
//
// Utkastet eier innholdet: her legger hun til, bytter, flytter og fjerner øvelser uten at øktmalen endres.
// Byttes en øvelse, deler de to (eller flere) `slot`, id-en til den første. Bare én av dem har sett igjen å gjøre.
// De andre er parkert: `out` er antallet sett hun rakk, og `rest` settene hun ikke rakk, til hun eventuelt går
// tilbake. Har hun ikke gjort noe på øvelsen, flyttes den helt ut, til draft.stash. I en sirkel må alle ha like
// mange runder, så der merkes rundene en øvelse ikke skal ha, med `skip` i stedet.

import { cameFrom, clock, dateField, dateFull, dateLong, dateRelative, dateShort, h, icon, isoDay, isPastDay, kgUnit, num, parseNum, redraw, sheet, timesLifted, toast } from '../ui.js';
import { FREE_WORKOUT } from '../data/program.js';
import { totalSec } from '../data/presets.js';
import { pickAlternative, pickExercise, showHowTo } from '../exercise-sheets.js';
import { secText, timerForDraft } from '../timer/engine.js';
import { PER_WEEK, weekDays } from '../week.js';
import { confetti } from '../confetti.js';
import { intervalList, pauseSheet } from './timer.js';
import {
  buildDraft, buildEntry, defaultItem, deleteSession, differsFromWorkout, discardDraft, draftKey, evenRounds, finishDraft, getDraft,
  getExercise, getSession, getSessions, getTimer, getTimers, getWorkout, ideasFor, isLogged, lastEntry, lastSaveOk, moveSession,
  readKey, restoreSession, saveDraft, saveWorkout, subscribe, targetText, updateSession, workoutFrom,
} from '../store.js';

const isToday = (date) => new Date(date).toDateString() === new Date().toDateString();
const allDone = (sets) => sets.length > 0 && sets.every((s) => s.done);
const sum = (list, fn) => list.reduce((total, x) => total + fn(x), 0);
const facts = (...parts) => parts.filter(Boolean).join(' · ');
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

/** Navn midt i en setning: «knebøy», men «TRX-roing». */
const lower = (name) => (/^\p{Lu}\p{Ll}/u.test(name) ? name[0].toLowerCase() + name.slice(1) : name);
const listFormat = new Intl.ListFormat('nb-NO');
/** «Planke, utfall og hip thrust» */
const listNames = (names) => listFormat.format(names.map((n, i) => (i ? lower(n) : n)));

/** Øvelsen slik den er i økta: teksten der går foran den i biblioteket. */
const exerciseOf = ({ exerciseId, detail, tip }) => {
  const ex = getExercise(exerciseId);
  return { ...ex, detail: detail ?? ex.detail, tip: tip ?? ex.tip };
};
/** Settet er med i planen eller gjort, og ikke overlatt til øvelsen den ble byttet med. */
const inPlan = (set) => set.done || !set.skip;
const target = (entry) => targetText({ ...entry, sets: entry.sets.filter(inPlan) });

// ---------- Tekst om sett ----------

/** «40 kg × 12, 10 · 42,5 kg × 8», «10, 10, 9 reps», «45, 40, 30 sek» */
function setsText(ex, sets) {
  const each = ex.each ? ` per ${ex.each}` : '';
  if (ex.type === 'time') return `${sets.map((s) => num(s.sec ?? 0)).join(', ')} sek${each}`;
  const runs = [];
  for (const s of sets) {
    const kg = s.kg || null;
    if (runs.at(-1)?.kg !== kg) runs.push({ kg, reps: [] });
    runs.at(-1).reps.push(s.reps ?? 0);
  }
  if (runs.length === 1 && !runs[0].kg) return `${runs[0].reps.join(', ')} reps${each}`;
  return facts(...runs.map((r) => `${r.kg ? `${num(r.kg)} ${r === runs[0] ? kgUnit(ex) : 'kg'}` : 'uten vekt'} × ${r.reps.join(', ')}`.replaceAll(' ', '\u00a0'))) + each;
}

const lastText = (ex, last, workoutId) =>
  `${last.workoutId === workoutId ? 'Sist' : `Sist ${dateShort(last.startedAt)}`}: ${setsText(ex, last.sets)}`;

/**
 * Hva som er bedre enn forrige gang, eller null. Bare høyere toppvekt, flere reps med samme toppvekt
 * eller lengre tid teller. Flere kilo totalt med lettere vekt er ikke framgang.
 */
function improvement(ex, sets, last) {
  if (ex.type === 'time') {
    const [now, then] = [sets, last.sets].map((list) => Math.max(...list.map((s) => s.sec ?? 0)));
    return now > then ? `${num(now)} sek, mot ${num(then)} sist` : null;
  }
  const [now, then] = [sets, last.sets].map((list) => {
    const kg = Math.max(...list.map((s) => s.kg ?? 0));
    const reps = list.filter((s) => (s.kg ?? 0) === kg).map((s) => s.reps ?? 0);
    return { kg, best: Math.max(...reps), total: sum(reps, (r) => r), text: kg ? `${num(kg)} kg` : 'kroppsvekt' };
  });
  if (ex.type === 'weight' && !then.kg) return null; // vekten ble ikke ført sist
  if (now.kg > then.kg && now.best) return `${now.text} × ${now.best}, mot ${then.text} × ${then.best} sist`;
  if (now.kg === then.kg && now.total > then.total) return `${now.total} reps med ${now.text}, mot ${then.total} sist`;
  return null;
}

// ---------- Byggeklosser ----------
// Alt med sync() oppdaterer seg selv på stedet, så feltet hun skriver i, aldri bygges på nytt.

/** Endrer noe over el uten at el flytter seg på skjermen. */
function keepInPlace(el, change) {
  const before = el.getBoundingClientRect().top;
  change();
  window.scrollBy(0, el.getBoundingClientRect().top - before);
}

let undoToast;
function offerUndo(message, onclick) {
  toast(message, { label: 'Angre', onclick });
  undoToast = document.querySelector('.toast');
}
const clearUndo = () => undoToast?.remove();

const quietButton = (iconName, label, onclick) => h('button', { type: 'button', class: 'wo-quiet', onclick }, iconName && icon(iconName), label);

function checkButton(label, isDone, onclick) {
  const el = h('button', { type: 'button', class: 'wo-check', 'aria-label': label, onclick }, h('span', {}, icon('check')));
  return { el, sync: () => el.setAttribute('aria-pressed', isDone()) };
}

function numberField({ set, key, label, unit, placeholder, optional, onfocus, oninput }) {
  const input = h('input', {
    type: 'text',
    inputmode: key === 'kg' ? 'decimal' : 'numeric',
    autocomplete: 'off',
    maxlength: key === 'kg' ? 6 : 4,
    'aria-label': label,
    placeholder,
    onfocus: () => {
      onfocus?.();
      const before = input.value;
      input.select();
      // iOS flytter markøren etter fokus, så merk på nytt hvis hun ikke alt har begynt å skrive.
      requestAnimationFrame(() => { if (input.value === before) input.setSelectionRange(0, before.length); });
    },
    oninput: () => {
      const value = parseNum(input.value);
      set[key] = key === 'kg' || value == null ? value : Math.round(value);
      oninput();
    },
    onblur: () => sync(),
  });
  const sync = () => { if (document.activeElement !== input) input.value = set[key] == null ? '' : num(set[key]); };
  return {
    el: h('label', { class: `wo-field ${optional ? 'is-optional' : ''} ${/\bper\b/.test(unit) ? 'is-wide' : ''} ${unit.startsWith('kg per') ? 'is-hand' : ''}` }, input, h('span', { 'aria-hidden': 'true' }, unit)),
    input,
    isMissing: () => !optional && set[key] == null,
    sync,
  };
}

/** Feltene for ett sett. Ny vekt følger med til settene etter som hadde samme vekt og ikke er huket av. */
function setFields(ex, sets, set, label, onchange, timeUnit) {
  if (!isLogged(ex)) return [];
  const each = ex.each ? ` per ${ex.each}` : '';
  if (ex.type === 'time') {
    return [numberField({ set, key: 'sec', label: `${label}, sekunder${each}`, unit: timeUnit ?? `sek${each}`, placeholder: '–', oninput: onchange })];
  }
  const optional = ex.type === 'optional';
  let followers = [];
  return [
    numberField({
      set, key: 'kg', label: `${label}, kilo${ex.perHand ? ' per hånd' : ''}${optional ? ', tomt betyr kroppsvekt' : ''}`, unit: kgUnit(ex), placeholder: optional ? 'egenvekt' : '–', optional,
      onfocus: () => { followers = sets.slice(sets.indexOf(set) + 1).filter((s) => !s.done && s.kg === set.kg); },
      oninput: () => {
        followers.forEach((s) => { if (!s.done) s.kg = set.kg; });
        onchange();
      },
    }),
    numberField({ set, key: 'reps', label: `${label}, repetisjoner${each}`, unit: each.trim() || 'reps', placeholder: '–', oninput: onchange }),
  ];
}

const setNumber = (i) => h('span', { class: 'wo-n num', 'aria-hidden': 'true' }, i + 1);

/** Ett sett med avhukingsknapp. */
function logRow({ ex, sets, set, label, lead, onchange, oncheck }) {
  const fields = setFields(ex, sets, set, label, onchange);
  const check = checkButton(`${label}, ferdig`, () => set.done, () => {
    document.activeElement?.blur();
    set.done = !set.done;
    onchange();
    if (set.done && !focusMissing(fields)) oncheck(el);
  });
  const el = h('div', { class: 'wo-set' }, lead, fields.map((f) => f.el), check.el);
  return {
    el,
    sync: () => {
      el.classList.toggle('is-done', set.done);
      [...fields, check].forEach((x) => x.sync());
    },
  };
}

/** Mangler det et tall i det hun har huket av, får hun skrive det med en gang. */
function focusMissing(fields) {
  const missing = fields.find((f) => f.isMissing());
  missing?.input.focus();
  return Boolean(missing);
}

let crossedAt = 0;
/** Krysset på hver øvelse. Neste øvelse glir opp under fingeren, så det andre trykket i et dobbelttrykk gjelder ikke. */
const removeButton = (name, onremove) => onremove
  && h('button', { type: 'button', class: 'wo-x', 'aria-label': `Ta ut ${name}`, onclick: () => {
    if (performance.now() - crossedAt < 350) return;
    crossedAt = performance.now();
    onremove();
  } }, icon('close'));

/** Øvelse som foldes ut. meta(open) gir linja under navnet, pinned er synlig hele tiden, og opened er id-ene som er åpne. */
function fold({ id, name, meta, done, pinned, body, syncBody, opened, onremove }) {
  const metaEl = h('span', { class: 'wo-meta' });
  const mark = h('span', { class: 'wo-mark' });
  const button = h('button', { type: 'button', class: 'wo-head', onclick: () => setOpen(body.hidden) },
    h('span', { class: 'wo-head-text' }, h('span', { class: 'wo-name' }, name), metaEl), mark);
  const el = h('li', { class: 'wo-item', 'data-id': id }, h('div', { class: 'wo-row' }, h('h3', {}, button), removeButton(name, onremove)), pinned, body);
  body.hidden = !opened.has(id);
  const sync = () => {
    const isDone = done();
    button.setAttribute('aria-expanded', !body.hidden);
    el.classList.toggle('is-done', isDone);
    metaEl.textContent = meta(!body.hidden);
    mark.replaceChildren(icon(isDone ? 'check' : 'down'), isDone ? h('span', { class: 'sr-only' }, 'Ferdig') : '');
    syncBody();
  };
  const setOpen = (open) => {
    body.hidden = !open;
    if (open) opened.add(id); else opened.delete(id);
    sync();
  };
  return { el, done, sync, setOpen };
}

/** Rad som bare hukes av: oppvarming, tøying og intervaller. meta() gir linja under navnet. */
function checkItem({ ex, meta, isDone, toggle, extra, onremove, onedit }) {
  const check = checkButton(`${ex.name}, ferdig`, isDone, toggle);
  const metaEl = h('span', { class: 'wo-text' });
  const edit = onedit && h('button', { type: 'button', class: 'wo-edit', 'aria-label': `Endre ${lower(ex.name)}`, onclick: onedit }, 'Endre');
  const line = h('p', { class: 'wo-meta' }, metaEl, edit);
  const el = h('li', { class: 'wo-item', 'data-id': ex.id },
    h('div', { class: 'wo-single' },
      h('div', { class: 'wo-head-text' },
        h('h3', { class: 'wo-name' }, ex.name),
        line,
        ex.tip && h('p', { class: 'wo-tip' }, ex.tip)),
      check.el, removeButton(ex.name, onremove)),
    extra);
  const sync = () => {
    el.classList.toggle('is-done', isDone());
    metaEl.textContent = meta();
    line.hidden = !metaEl.textContent && !edit;
    check.sync();
  };
  return { el, done: isDone, sync };
}

/** Hva hun gjør som oppvarming eller tøying. entry.detail endres mens hun skriver, så ingenting går tapt om arket lukkes. */
function editActivity(entry, workoutId, { help, onchange }) {
  const { name } = getExercise(entry.exerciseId);
  const use = (text) => {
    if (text.trim()) entry.detail = text.trim(); else delete entry.detail;
    onchange();
  };
  const input = h('input', {
    class: 'input input-line', id: 'wo-activity', type: 'text', value: entry.detail ?? '', maxlength: 120, autocomplete: 'off', enterkeyhint: 'done',
    placeholder: 'F.eks. 10 min på romaskin', oninput: () => use(input.value), onkeydown: (e) => { if (e.key === 'Enter') input.blur(); },
  });
  const ideas = ideasFor(entry.exerciseId, workoutId).filter((text) => text !== entry.detail);
  return sheet({
    title: name,
    body: [
      help && h('p', {}, help),
      h('label', { class: 'label wo-activity', for: 'wo-activity' }, 'Hva gjør du?'), input,
      ideas.length > 0 && h('ul', { class: 'wo-times' }, ideas.map((text) => h('li', {}, h('button', {
        type: 'button', onclick: (e) => { use(text); e.currentTarget.closest('dialog').close(); },
      }, h('span', { class: 'wo-times-name' }, text))))),
    ].filter(Boolean),
    actions: [{ label: 'Ferdig', kind: 'primary' }],
    onopen: (dlg) => { // ellers kommer tastaturet opp over forslagene
      const title = dlg.querySelector('h2');
      title.tabIndex = -1;
      title.focus();
    },
  });
}

/** Blir stående til lagringen virker igjen. */
export function saveWarning() {
  const el = h('p', { class: 'wo-warning', role: 'alert', hidden: true });
  const report = (ok) => {
    el.hidden = ok;
    el.textContent = ok ? '' : 'Telefonen får ikke lagret det du skriver. Ikke lukk appen før du har frigjort plass.';
  };
  return { el, report };
}

export const noteField = (owner, onchange) => h('section', { class: 'section' },
  h('label', { class: 'label', for: 'wo-note' }, 'Notat'),
  h('textarea', {
    class: 'input input-line wo-note', id: 'wo-note', rows: 3, placeholder: 'Hvordan gikk det?', value: owner.note ?? '',
    oninput: (e) => { owner.note = e.target.value; onchange(); },
  }));

// ---------- Økt ----------

export function workoutPage(root, key) {
  const { workoutId, date } = readKey(key);
  if (!getDraft(key) && (!getWorkout(workoutId) || (date && !isPastDay(date)))) { location.replace('#ny'); return undefined; }
  let day;
  let page;
  const mount = () => {
    day = new Date().toDateString();
    clearUndo();
    page = renderWorkout(root, key, mount);
  };
  // Appen kan ligge åpen i dagevis. Da må «sist» og varselet om påbegynt økt regnes ut på nytt.
  const onVisible = () => { if (!document.hidden && day !== new Date().toDateString()) mount(); };
  document.addEventListener('visibilitychange', onVisible);
  mount();
  const unsubscribe = subscribe(() => page.onstore());
  requestAnimationFrame(() => page.resumeAt?.scrollIntoView()); // etter at app.js har gått til toppen, men før noe vises
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    unsubscribe();
    clearUndo();
  };
}

function renderWorkout(root, key, mount) {
  const { workoutId, date } = readKey(key);
  const template = getWorkout(workoutId); // mangler hvis malen er slettet mens hun har et utkast
  const fresh = template && buildDraft(key);
  const stored = getDraft(key);
  const draft = stored ?? structuredClone(fresh);
  const before = date && draft.startedAt; // i ettertid: det som var «sist» den dagen
  const isFree = workoutId === FREE_WORKOUT.id;
  const previous = !isFree && !date && getSessions().find((s) => s.workoutId === workoutId);

  let started = Boolean(stored);
  let sorting = false;
  let groups = [];
  const opened = new Set();

  const entriesIn = (index) => draft.entries.filter((e) => e.part === index);
  const ids = () => draft.entries.map((e) => e.exerciseId);
  const items = () => draft.entries.map((entry) => ({
    entry, part: draft.parts[entry.part], ex: exerciseOf(entry), sets: entry.sets.filter(inPlan),
  }));
  /** Frivillige øvelser teller først når hun har gjort noe med dem. */
  const numbers = (entry) => JSON.stringify(entry?.sets.map((s) => [s.kg, s.reps, s.sec]));
  const counts = ({ part, entry }) => !part.bonus || entry.sets.some((s) => s.done)
    || (fresh && numbers(entry) !== numbers(fresh.entries.find((e) => e.exerciseId === entry.exerciseId)));

  const warning = saveWarning();
  const save = () => {
    if (!started && !date) draft.startedAt = new Date().toISOString();
    return saveDraft(draft, fresh);
  };
  const changed = () => { save(); sync(); };

  // ---------- Det som står på siden ----------

  const sub = h('p', { class: 'sub' });
  const count = h('span', { class: 'num' });
  const fill = h('i');
  const sortButton = h('button', { type: 'button', class: 'wo-quiet', onclick: () => { clearUndo(); sorting = !sorting; build(); } });
  const row = h('div', { class: 'wo-progress-row' }, count, sortButton);
  const bar = h('span', { class: 'wo-bar', 'aria-hidden': 'true' }, fill);
  const progress = h('div', { class: 'wo-progress' }, row, warning.el, bar); // varselet må kunne stå alene
  const box = h('div', { class: 'wo-parts' });
  const note = noteField(draft, changed);
  const finishButton = h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: finish }, date ? 'Lagre økta' : 'Fullfør økta');
  const discardButton = h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: discard }, 'Forkast økta');
  const end = h('footer', { class: 'wo-end' }, draft.footnote && h('p', { class: 'muted' }, draft.footnote), finishButton, discardButton);

  function sync() {
    const sets = items().filter(counts).flatMap((it) => it.sets);
    const done = sets.filter((s) => s.done).length;
    const empty = !draft.entries.length;
    count.textContent = sets.length ? `${done} av ${sets.length} gjort` : ''; // bare det frivillige igjen
    fill.style.inlineSize = `${(done / (sets.length || 1)) * 100}%`;
    sub.textContent = date ? `${dateFull(draft.startedAt)}. ${empty ? 'Legg til øvelsene du gjorde.' : 'Rett tallene og huk av det du gjorde.'}`
      : empty ? 'Legg til øvelsene etter hvert som du gjør dem.'
      : previous ? `Sist gjort ${dateRelative(previous.startedAt)}`
        : isFree ? '' : draft.parts.some((p) => p.plan) ? 'Velg et program. Styrken etterpå er frivillig.' : 'Skriv inn tallene dine og huk av hvert sett. Neste gang er de fylt ut på forhånd.';
    sub.hidden = !sub.textContent;
    sortButton.textContent = sorting ? 'Ferdig' : 'Endre rekkefølge';
    progress.hidden = empty && !started;
    sortButton.hidden = !sorting && !draft.parts.some((_, i) => entriesIn(i).length > 1);
    row.hidden = bar.hidden = !sets.length && sortButton.hidden; // ellers blir det en tom rute
    note.hidden = sorting || (empty && !started);
    end.hidden = sorting || (empty && !started);
    finishButton.hidden = empty;
    discardButton.hidden = !started;
    groups.forEach((g) => g.sync());
  }

  const rowOf = (id) => box.querySelector(`[data-id="${CSS.escape(id)}"]`);

  /** Tegner delene på nytt. Øvelsen `from` (ellers den øverste hun ser) blir stående, eller `to` på dens plass. */
  function build(from, to = from) {
    const anchor = from ? rowOf(from) : [...box.querySelectorAll('[data-id]')].find((el) => el.getBoundingClientRect().bottom > 100);
    const before = anchor?.getBoundingClientRect().top;
    groups = draft.parts.map((part, index) => (sorting ? sortPart : renderPart)({ ...ctx, part, index, entries: entriesIn(index) }));
    box.replaceChildren(
      sorting && !isFree && template ? h('p', { class: 'wo-scope' }, 'Gjelder bare denne gangen. Vil du ha det sånn neste gang også, får du spørsmål når du er ferdig.') : '',
      ...groups.map((g) => g.el).filter(Boolean));
    sync();
    const after = anchor && rowOf(to ?? anchor.dataset.id);
    if (after) window.scrollBy(0, after.getBoundingClientRect().top - before);
  }

  /** Etter hver lagring. Timeren kan ha huket av noe mens siden er åpen, og det må med i utkastet her. */
  function onstore() {
    const saved = getDraft(key);
    started = Boolean(saved);
    warning.report(lastSaveOk());
    if (!saved) return;
    draft.startedAt = saved.startedAt;
    let news = false;
    for (const { exerciseId, sets, timerName } of saved.entries) {
      const entry = draft.entries.find((e) => e.exerciseId === exerciseId);
      entry?.sets.forEach((s, i) => {
        if (s.done || !sets[i]?.done) return;
        s.done = true;
        news = true;
      });
      if (entry && timerName) entry.timerName = timerName;
    }
    if (news) keepInPlace(root.querySelector(':is(input, textarea):focus') ?? root, sync);
  }

  /** Noe er huket av: lukk det som er ferdig fra før, og gå videre til neste når denne er i mål. */
  function oncheck(current, row) {
    const folds = groups.flatMap((g) => g.folds);
    keepInPlace(row, () => folds.forEach((f) => { if (f !== current && f.done()) f.setOpen(false); }));
    const next = current.done() && folds.slice(folds.indexOf(current) + 1).find((f) => !f.done());
    if (!next) return;
    next.setOpen(true);
    show(next.el);
  }

  const show = (el) => el.scrollIntoView({
    block: el.offsetHeight > innerHeight * .6 ? 'start' : 'nearest', behavior: calmMotion.matches ? 'auto' : 'smooth',
  });

  // ---------- Endringer i økta ----------

  function restructure(from, to) {
    clearUndo();
    evenRounds(draft);
    draft.edited = true; // uten dette får hun ikke spørsmål om malen
    save();
    build(from, to);
  }

  async function add(index) {
    const part = draft.parts[index];
    const id = await pickExercise({ title: 'Legg til øvelse', exclude: ids() });
    if (!id || !box.isConnected) return;
    const mates = part.rounds ? entriesIn(index) : [];
    const like = mates.length ? { sets: mates[0].sets.length, reps: mates.find((e) => e.reps)?.reps, sec: mates.find((e) => e.sec)?.sec } : undefined;
    // Kommer en øvelse hun har byttet bort, inn igjen for seg selv, har de to ikke lenger samme plass.
    const kin = draft.entries.filter((e) => e.slot === id);
    const first = kin.find((e) => e.out)?.exerciseId;
    for (const e of kin) if (first) e.slot = first; else delete e.slot;
    if (draft.stash) draft.stash = draft.stash.filter((e) => e.slot !== id);
    draft.entries.splice(draft.entries.findLastIndex((e) => e.part <= index) + 1, 0, buildEntry(defaultItem(id, like), index, workoutId, before));
    opened.add(id);
    restructure();
    show(rowOf(id));
  }

  const roundsIn = (entry) => draft.parts[entry.part].rounds;
  const slotIn = (entry) => draft.entries.filter((e) => e !== entry && e.slot && e.slot === entry.slot);

  /** Husker hvem som har hvilke sett, ikke tallene hun skriver. Returnerer angring. */
  function snapshot() {
    const { entries, stash = [] } = draft;
    const order = [...entries];
    const all = [...entries, ...stash].map((entry) => {
      const { out, slot, rest, sets } = entry;
      return { entry, was: { out, slot, rest }, sets: sets.map((set) => [set, set.skip]) };
    });
    return () => {
      for (const { entry, was, sets } of all) {
        for (const key in was) if (was[key] === undefined) delete entry[key]; else entry[key] = was[key];
        entry.sets = sets.map(([set, skip]) => { if (skip) set.skip = true; else delete set.skip; return set; });
      }
      draft.entries = order;
      draft.stash = stash;
    };
  }

  /** Øvelsen beholder bare settene som er gjort. */
  function park(entry) {
    const done = entry.sets.filter((s) => s.done);
    if (roundsIn(entry)) entry.sets.forEach((s) => { if (!s.done) s.skip = true; });
    else {
      entry.rest = entry.sets.filter((s) => !s.done);
      entry.sets = done;
    }
    entry.out = done.length;
  }

  /** Øvelsen får sett å gjøre: `free` sier hvilke runder i en sirkel, ellers bare hvor mange. */
  function give(entry, free) {
    const { sets, rest = [] } = entry;
    if (roundsIn(entry)) {
      while (sets.length < free.length) sets.push({ ...sets[0], done: false, skip: true });
      sets.length = free.length;
      sets.forEach((s, i) => { if (free[i]) delete s.skip; });
    } else {
      const count = isLogged(getExercise(entry.exerciseId)) ? free.filter(Boolean).length : 1 - sets.length;
      for (let i = 0; i < count; i++) sets.push(rest[i] ?? { ...sets.at(-1) ?? rest.at(-1), done: false });
    }
    delete entry.rest;
    delete entry.out;
    if (!slotIn(entry).length && entry.slot === entry.exerciseId) delete entry.slot; // alt er som før byttet
  }

  /** Intervallene inn igjen i delen der hun velger program. */
  function addIntervals(index) {
    draft.entries.splice(draft.entries.findLastIndex((e) => e.part < index) + 1, 0, buildEntry({ exerciseId: 'intervaller', sets: 1, timerId: 'plan' }, index, workoutId, before));
    restructure();
  }

  async function swap(entry) {
    const old = entry.exerciseId;
    const slot = entry.slot ?? old;
    const taken = draft.entries.filter((e) => (e.slot ?? e.exerciseId) !== slot).map((e) => e.exerciseId);
    const id = await pickAlternative(old, { exclude: taken, back: slot !== old && !taken.includes(slot) ? slot : undefined });
    if (!id || !box.isConnected) return;
    const undo = snapshot();
    const { part, sets, reps, sec } = entry;
    const free = sets.map((s) => !s.done && !s.skip);
    const stash = draft.stash ?? [];
    const known = [...draft.entries, ...stash].find((e) => e.slot === slot && e.exerciseId === id);
    const next = known ?? buildEntry(defaultItem(id, { sets: roundsIn(entry) ? sets.length : free.filter(Boolean).length, reps, sec }), part, workoutId, before);
    entry.slot = next.slot = slot;
    if (!known) park(next);
    park(entry);
    draft.stash = stash.filter((e) => e !== next);
    if (!draft.entries.includes(next)) draft.entries.splice(draft.entries.indexOf(entry) + 1, 0, next);
    if (!entry.out) {
      draft.entries = draft.entries.filter((e) => e !== entry);
      draft.stash.push(entry);
    }
    give(next, free);
    opened.delete(old);
    opened.add(id);
    restructure(old, entry.out ? old : id);
    show(rowOf(id));
    offerUndo(`${known ? 'Tilbake' : 'Byttet'} til ${getExercise(id).name}`, () => { undo(); opened.add(old); restructure(id, old); });
  }

  /**
   * Tas ut med en gang, og kan angres. Har hun gjort noe av øvelsen, spør vi først.
   * Har hun byttet til eller fra den, går settene tilbake til den hun byttet med.
   */
  async function remove(entry) {
    const { name, type } = getExercise(entry.exerciseId);
    const done = entry.sets.filter((s) => s.done).length;
    if (done && type !== 'check') {
      const ok = await sheet({
        title: `Ta ut ${lower(name)}?`,
        body: type === 'interval' ? 'Det du har løpt, blir borte fra økta.' : `${done === 1 ? 'Settet' : `De ${done} settene`} du har gjort, blir borte fra økta.`,
        actions: [{ label: 'Behold', kind: 'primary' }, { label: 'Ta ut', value: true, kind: 'danger' }],
      });
      if (!ok || !box.isConnected || !draft.entries.includes(entry)) return;
    }
    const undo = snapshot();
    const others = slotIn(entry);
    const heir = others.find((e) => !e.out) ?? others.find((e) => e.exerciseId === e.slot) ?? others.at(-1);
    const at = draft.entries.indexOf(entry);
    draft.entries = draft.entries.filter((e) => e !== entry);
    if (heir) give(heir, entry.sets.map(inPlan));
    // Sto hun på denne, er det den neste hun skal til.
    const next = draft.entries.slice(at).find((e) => isLogged(getExercise(e.exerciseId)) && !roundsIn(e) && !allDone(e.sets));
    if (opened.delete(entry.exerciseId) && next) opened.add(next.exerciseId);
    restructure();
    offerUndo(`${name} er tatt ut${isFree || !template || date ? '' : ' for i dag'}`, () => { undo(); restructure(); });
  }

  /** Økta slik den ville vært som mal: én øvelse per plass, med alle settene som hører til den. */
  const asPlan = () => ({
    ...draft,
    entries: draft.entries.filter((e) => !e.out).map((e) => ({
      ...e, sets: Array(!isLogged(getExercise(e.exerciseId)) ? 1 : e.sets.length + (roundsIn(e) ? 0 : sum(slotIn(e), (x) => x.out))),
    })),
  });

  /** Bytter plass med naboen i samme del. */
  function move(entry, step) {
    const mates = entriesIn(entry.part);
    const other = mates[mates.indexOf(entry) + step];
    if (!other) return;
    draft.entries = draft.entries.map((e) => (e === entry ? other : e === other ? entry : e));
    restructure(entry.exerciseId);
    rowOf(entry.exerciseId).querySelector(`[data-step="${step}"]`).focus({ preventScroll: true });
  }

  function remount() {
    const y = window.scrollY;
    mount();
    window.scrollTo(0, y);
  }

  // ---------- Slutt ----------

  async function discard() {
    const ok = await sheet({
      title: 'Forkaste økta?',
      body: 'Det du har ført i denne økta, blir borte. Tidligere økter beholdes.',
      actions: [
        { label: 'Behold økta', kind: 'primary' },
        { label: 'Forkast økta', value: true, kind: 'danger' },
      ],
    });
    if (!ok) return;
    discardDraft(key);
    location.replace('#hjem');
  }

  async function finish() {
    document.activeElement?.blur();
    const all = items();
    const left = all.filter(counts)
      .map((it) => ({ ...it, sets: it.sets.filter((s) => !s.done && (!isLogged(it.ex) || (s.reps ?? s.sec))) }))
      .filter((it) => it.sets.length);
    const noneDone = !all.some((it) => it.sets.some((s) => s.done));
    if (noneDone || left.some((it) => it.ex.type !== 'check')) {
      const choice = await askAboutUnchecked(left, noneDone, date && { bonus: !all.every(counts) });
      if (!choice) return;
      if (choice === 'all') left.forEach((it) => it.sets.forEach((s) => { s.done = true; }));
    }
    const saved = save();
    sync();
    if (!saved) { toast('Økta er ikke lagret'); return; }

    // Alt dette må regnes ut før finishDraft, som gjør økta til «sist» og utkastet borte.
    const summary = summarize(draft, items());
    const plan = asPlan();
    const changes = !isFree && draft.edited && differsFromWorkout(plan) && changesIn(template, plan);
    const session = finishDraft(key);
    const inWeek = sum(weekDays(getSessions(), session.startedAt), (day) => day.sessions.length);
    const offer = isFree ? newOffer(workoutFrom(plan), session) : changes && changes.list.length && updateOffer(changes);
    const here = location.hash;
    let goTo = '#hjem';
    if (lastSaveOk()) goTo = await showSummary(draft, { ...summary, goal: inWeek === PER_WEEK }, offer && offer.el);
    else await notSaved();
    if (location.hash === here) location.replace(goTo);
    offer?.onclose?.();
  }

  const ctx = { draft, opened, changed, build, restructure, add, addIntervals, swap, remove, move, oncheck, finish, sync, show: (id) => show(rowOf(id)) };
  root.replaceChildren(
    backLink('#hjem', 'Trening'),
    h('header', { class: 'page-head' }, pageTitle(draft.name, draft.title), sub),
    stored && !date && !isToday(stored.startedAt) ? h('section', { class: 'card wo-stale' },
      h('h2', {}, 'Du har en påbegynt økt'),
      h('p', { class: 'muted' }, `Den er fra ${dateLong(stored.startedAt)} og er ikke fullført.`),
      h('div', { class: 'wo-stale-actions' },
        h('button', { type: 'button', class: 'btn', onclick: finish }, 'Fullfør den'),
        h('button', { type: 'button', class: 'btn', onclick: () => { draft.startedAt = new Date().toISOString(); save(); remount(); } }, 'Fortsett i dag'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: discard }, 'Forkast'))) : '',
    progress, box, note, end);
  build();

  const mainDone = items().every((it) => it.part.bonus || it.ex.type === 'check' || allDone(it.sets));
  // Det frivillige åpner seg ikke av seg selv før hun er i gang med det.
  const steps = groups.filter((g) => !g.bonus || (mainDone && g.started)).flatMap((g) => g.steps);
  const next = steps.find((s) => !s.done());
  next?.setOpen?.(true);
  // Er hun i gang i dag, vil hun rett til det som gjenstår. Den første øvelsen synes alt fra toppen.
  const resume = stored && isToday(stored.startedAt) && steps.indexOf(next) > 0;
  return { onstore, resumeAt: resume ? next.el : null };
}

export const notSaved = () => sheet({
  title: 'Økta er ikke lagret på telefonen',
  body: 'Telefonen har trolig ikke mer plass. Ikke lukk appen. Frigjør plass, og ta en sikkerhetskopi under Statistikk.',
  actions: [{ label: 'Lukk' }],
});

/** Navnet står over tittelen, med mindre økta bare har det ene. */
const pageTitle = (name, title) => [
  title && title !== name && h('p', { class: 'kicker' }, name), h('h1', {}, title || name)].filter(Boolean);

/** late er satt når økta føres i ettertid. */
function askAboutUnchecked(left, noneDone, late) {
  if (noneDone && late) {
    return sheet({
      title: 'Gjorde du hele økta?',
      body: `Ingenting er huket av. Lagre ${late.bonus ? 'økta uten det frivillige' : 'alt slik det står'}, eller gå tilbake og huk av det du gjorde.`,
      actions: [
        { label: 'Lagre hele økta', value: 'all', kind: 'primary' },
        { label: 'Gå tilbake', kind: 'plain' },
      ],
    });
  }
  if (noneDone) {
    return sheet({
      title: 'Ingenting er huket av ennå',
      body: 'Gå tilbake og huk av det du har gjort, eller lagre hele økta slik den står nå.',
      actions: [
        { label: 'Gå tilbake', kind: 'primary' },
        { label: 'Lagre hele økta', value: 'all' },
      ],
    });
  }
  const unit = (n, part) => (part.rounds ? `${n} ${n === 1 ? 'runde' : 'runder'}` : `${n} sett`);
  const names = left.map(({ ex, sets, part }) => (isLogged(ex) ? `${ex.name} (${unit(sets.length, part)})` : ex.name));
  return sheet({
    title: 'Noe er ikke huket av',
    body: `${listNames(names.length > 5 ? [...names.slice(0, 4), `${names.length - 4} øvelser til`] : names)}.`,
    actions: [
      { label: 'Lagre bare det som er huket av', value: 'done', kind: 'primary' },
      { label: 'Ta med alt', value: 'all' },
      { label: 'Gå tilbake', kind: 'plain' },
    ],
  });
}

// ---------- Delene i økta ----------

const timerButton = (href, label, timer) => h('a', { class: 'btn btn-block wo-outline', href },
  icon('play'), label, h('span', { class: 'num' }, clock(totalSec(timer))));

const partSection = ({ part }, ...children) => h('section', { class: 'section' },
  h('div', { class: 'section-head' },
    part.title && h('h2', {}, part.title),
    part.subtitle && h('p', {}, part.subtitle),
    part.note && h('p', {}, part.bonus ? `Frivillig. ${part.note}` : part.note)),
  children);

function renderPart(ctx) {
  const { draft, part, index, entries, add } = ctx;
  if (!draft.entries.length && draft.parts.length === 1) {
    return {
      folds: [], steps: [], sync() {},
      el: h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: () => add(index) }, icon('plus'), 'Legg til øvelse'),
    };
  }
  if (part.plan) return planPart(ctx);
  const { list, folds, steps = folds, sync } = (part.rounds && entries.length ? circuit : exerciseList)(ctx);
  const timer = part.timerId && entries.length && !draft.date && getTimer(part.timerId) ? partTimer(ctx) : null;
  const el = partSection(ctx, timer?.el, list, addButton(ctx));
  if (part.rounds) folds.forEach((f) => { f.el = el; });
  return {
    bonus: part.bonus,
    started: entries.some((e) => e.sets.some((s) => s.done)),
    folds,
    steps, // det som skal gjøres, utenom oppvarming og tøying
    sync: () => { timer?.sync(); sync(); },
    el,
  };
}

/** Timeren som går gjennom delen, og pausene i den. Tiden følger rundene og sekundene som gjenstår. */
function partTimer({ draft, part: { timerId }, entries, sync: syncPage }) {
  const time = h('span', { class: 'num' });
  const label = h('span', {});
  const glyph = h('span', { class: 'wo-timer-glyph' });
  const link = h('a', { class: 'btn btn-block wo-outline' }, glyph, label, time);
  const pause = h('span', {});
  const sync = () => {
    const timer = getTimer(timerId);
    const fitted = timerForDraft(timer, draft, getExercise)?.timer ?? timer;
    const isDone = allDone(entries.flatMap((e) => e.sets.filter(inPlan)));
    // Knappen blir stående når alt er gjort, så det hun trykker på under, ikke flytter seg.
    link.classList.toggle('is-over', isDone);
    if (isDone) link.removeAttribute('href'); else link.href = `#timer-${timerId}~${draft.workoutId}`;
    glyph.replaceChildren(icon(isDone ? 'check' : 'play'));
    label.textContent = isDone ? 'Alle rundene er gjort' : fitted.skipped ? 'Fortsett med timer' : 'Start med timer';
    time.textContent = isDone ? '' : clock(totalSec(fitted));
    const pauses = [[timer.cycles[0]?.low, 'mellom øvelsene'], [timer.rest, 'mellom rundene']].filter(([sec]) => sec > 0).map(([sec, where]) => `${secText(sec).replace(' ', '\u00a0')} ${where}`);
    pause.textContent = pauses.length ? `Pause: ${pauses.join(', ')}` : 'Ingen pauser';
  };
  const edit = quietButton(null, 'Endre', async () => { await pauseSheet(timerId); syncPage(); });
  edit.setAttribute('aria-label', 'Endre pausene');
  return { el: h('div', { class: 'wo-part-timer' }, link, h('div', { class: 'wo-pause' }, pause, edit)), sync };
}

/** Delen med intervallprogrammene. Før hun har løpt: lista. Etterpå: det hun løp, med styrken rett under. */
function planPart(ctx) {
  const { draft, part, index, entries, changed, build, show, remove, addIntervals, finish } = ctx;
  const entry = entries.find((e) => exerciseOf(e).type === 'interval');
  const others = exerciseList({ ...ctx, entries: entries.filter((e) => e !== entry) }); // oppvarming i eldre utkast, eller øvelser hun har satt inn
  const hasOther = entries.some((e) => isLogged(exerciseOf(e))) || draft.parts.length === 1;
  const programs = () => intervalList({ workoutId: draft.workoutId });
  const set = entry?.sets[0];
  const mark = (done, timerName) => {
    set.done = done;
    if (timerName) entry.timerName = timerName; else delete entry.timerName;
    changed();
    build();
    if (done) show(entry.exerciseId);
  };

  let content;
  let finishButton;
  const strength = () => draft.entries.filter((e) => draft.parts[e.part].bonus);
  if (!entry) content = quietButton('plus', 'Legg til intervaller', () => addIntervals(index));
  else if (!set.done) {
    content = [!draft.date && programs(), h('div', { class: 'wo-foot' },
      quietButton('check', draft.date ? 'Huk av intervallene' : 'Huk av uten timer', () => pickProgram('Hva løp du?', { onpick: (name) => mark(true, name) })),
      quietButton('close', 'Ta ut', () => remove(entry)))];
    content[1].lastChild.setAttribute('aria-label', 'Ta ut intervallene');
  } else {
    const item = checkItem({
      ex: { id: entry.exerciseId, name: entry.timerName ?? 'Intervaller' },
      meta: () => 'Kjørt',
      isDone: () => set.done,
      toggle: () => mark(false),
      onremove: () => remove(entry),
    });
    item.sync();
    const again = h('div', { hidden: true });
    const toggle = quietButton('down', 'Velg et annet program', () => {
      if (again.hidden) again.replaceChildren(programs());
      again.hidden = !again.hidden;
      toggle.setAttribute('aria-expanded', String(!again.hidden));
    });
    toggle.classList.add('wo-again');
    toggle.setAttribute('aria-expanded', 'false');
    finishButton = h('button', { type: 'button', class: 'btn btn-block wo-outline', onclick: finish });
    content = [h('ul', { class: 'wo-list' }, item.el), !draft.date && [h('div', { class: 'wo-foot' }, toggle), again], strength().length > 0 && finishButton];
  }

  const el = h('section', { class: 'section' },
    h('div', { class: 'section-head' }, h('h2', {}, part.title)),
    part.subtitle && h('p', { class: 'muted' }, part.subtitle),
    part.note && h('p', { class: 'muted' }, part.note),
    others.list && h('div', { class: 'wo-others' }, others.list),
    content,
    hasOther && addButton(ctx));
  return {
    folds: others.folds,
    steps: [...others.steps, ...(entry ? [{ el, done: () => set.done }] : [])],
    sync: () => {
      others.sync();
      if (finishButton) finishButton.textContent = strength().some((e) => e.sets.some((s) => s.done)) ? (draft.date ? 'Lagre økta' : 'Fullfør økta') : (draft.date ? 'Lagre uten styrke' : 'Fullfør uten styrke');
    },
    el,
  };
}

const addButton = ({ index, add }) => h('div', { class: 'wo-foot' }, quietButton('plus', 'Legg til øvelse', () => add(index)));

/** «Endre rekkefølge»: bare delene der det er noe å flytte på. */
function sortPart(ctx) {
  const { entries, move } = ctx;
  const row = (entry, i) => {
    const { name } = exerciseOf(entry);
    const moveButton = (glyph, label, step) => h('button', {
      type: 'button', class: 'icon-btn', 'aria-label': `Flytt ${name} ${label}`, onclick: () => move(entry, step),
      'data-step': step, 'aria-disabled': String(!entries[i + step]),
    }, icon(glyph));
    return h('li', { class: 'wo-sort-row', 'data-id': entry.exerciseId },
      h('div', { class: 'wo-head-text' }, h('h3', { class: 'wo-name' }, name), h('p', { class: 'wo-meta' }, target(entry))),
      moveButton('up', 'opp', -1), moveButton('down', 'ned', 1));
  };
  return {
    folds: [], steps: [], sync() {},
    el: entries.length > 1 && partSection(ctx, h('ul', { class: 'wo-list' }, entries.map(row))),
  };
}

/** Øvelsene under hverandre, hver med sine sett. */
function exerciseList(ctx) {
  const rows = ctx.entries.map((entry) => (isLogged(exerciseOf(entry)) ? exerciseFold : checkRow)(ctx, entry));
  return {
    list: rows.length > 0 && h('ul', { class: 'wo-list' }, rows.map((r) => r.el)),
    folds: rows.filter((r) => r.setOpen),
    steps: rows.filter((_, i) => exerciseOf(ctx.entries[i]).type !== 'check'),
    sync: () => rows.forEach((r) => r.sync()),
  };
}

/** Oppvarming, tøying og intervaller utenom økta der hun velger program. */
function checkRow({ draft, changed, remove }, entry) {
  const ex = exerciseOf(entry);
  const [set] = entry.sets;
  const timerId = entry.timerId !== 'plan' && entry.timerId;
  const timer = timerId && getTimer(timerId);
  return checkItem({
    ex,
    meta: () => (entry.timerName && entry.timerName !== timer?.name ? `Kjørt: ${entry.timerName}` : facts(timer?.name, ex.type === 'check' ? entry.detail : ex.detail)),
    isDone: () => set.done,
    toggle: () => {
      set.done = !set.done;
      if (!set.done) delete entry.timerName;
      else if (timer) entry.timerName = timer.name;
      changed();
    },
    onremove: () => remove(entry),
    onedit: ex.type === 'check' && !timer && (() => editActivity(entry, draft.workoutId, {
      help: draft.workoutId !== FREE_WORKOUT.id && 'Gjelder denne gangen. Når du er ferdig, kan du velge å ha det sånn neste gang også.',
      onchange: () => { draft.edited = true; changed(); },
    })),
    extra: !draft.date && (timer ? h('a', { class: 'btn btn-block wo-outline', href: `#timer-${timerId}~${draft.workoutId}` },
      icon('play'), 'Start timeren', h('span', { class: 'num' }, clock(totalSec(timer))))
      : ex.type === 'interval' && h('button', {
        type: 'button', class: 'btn btn-block wo-outline', onclick: () => pickProgram('Velg intervaller', { workoutId: draft.workoutId }),
      }, icon('play'), 'Velg intervaller')),
  });
}

/** Ark med intervallprogrammene: starter timeren for økta, eller gir navnet til onpick. */
function pickProgram(title, { workoutId, onpick }) {
  const row = (t) => {
    const inside = [h('span', { class: 'wo-times-name' }, t.name), h('span', { class: 'num' }, clock(totalSec(t))), !onpick && icon('next')];
    return h('li', {}, onpick
      ? h('button', { type: 'button', onclick: (e) => { e.currentTarget.closest('dialog').close(); onpick(t.name); } }, inside)
      : h('a', { href: `#timer-${t.id}~${workoutId}` }, inside));
  };
  // Mageøkta og andre timere med navn på dragene hører til en sirkel, ikke på tredemølla.
  const programs = getTimers().filter((t) => !t.cycles.some((c) => c.labels));
  return sheet({
    title,
    body: h('ul', { class: 'wo-times' }, programs.map(row)),
    actions: onpick ? [{ label: 'Noe annet', onclick: () => onpick() }] : [],
  });
}

/** «Vis hvordan» og «Alternativer». Er øvelsen gjort, er det ikke noe å bytte. */
function helpButtons({ swap, build }, entry, isDone) {
  const { exerciseId } = entry;
  const showHow = async () => {
    const before = JSON.stringify(getExercise(exerciseId));
    await showHowTo(exerciseId);
    if (JSON.stringify(getExercise(exerciseId)) !== before) build(exerciseId); // egne øvelser kan endres i arket
  };
  const alternatives = quietButton('swap', 'Alternativer', () => swap(entry));
  return {
    el: h('div', { class: 'wo-help' }, quietButton('figure', 'Vis hvordan', showHow), alternatives),
    sync: () => { alternatives.hidden = isDone(); },
  };
}

/** Det hun hadde sist, eller før dagen hun fører i ettertid. */
const lastOf = (ex, { workoutId, date, startedAt }) => lastEntry(ex.id, workoutId, date && startedAt);

function exerciseFold(ctx, entry) {
  const { draft, opened, changed, oncheck } = ctx;
  const ex = exerciseOf(entry);
  const { sets } = entry;
  const last = lastOf(ex, draft);
  const done = () => allDone(sets);
  const help = helpButtons(ctx, entry, done);
  let rows;
  const list = h('div', {});
  const rebuild = () => {
    rows = sets.map((set, i) => logRow({
      ex, sets, set, label: `Sett ${i + 1}`, lead: setNumber(i), onchange: changed, oncheck: (row) => oncheck(item, row),
    }));
    list.replaceChildren(...rows.map((r) => r.el));
    remove.hidden = sets.length === 1;
  };
  const restructure = () => { clearUndo(); rebuild(); draft.edited = true; changed(); };
  const remove = quietButton('minus', 'Fjern sett', () => {
    const removed = sets.pop();
    restructure();
    if (removed.done) offerUndo('Settet er fjernet', () => { sets.push(removed); restructure(); });
  });
  const add = quietButton('plus', 'Legg til sett', () => { sets.push({ ...sets.at(-1), done: false }); restructure(); });
  rebuild();
  const item = fold({
    id: ex.id,
    opened,
    name: ex.name,
    body: h('div', { class: 'wo-body' },
      last && h('p', { class: 'wo-last' }, lastText(ex, last, draft.workoutId)),
      ex.tip && h('p', { class: 'wo-tip' }, ex.tip),
      help.el,
      list,
      h('div', { class: 'wo-foot' }, add, remove)),
    done,
    meta: (open) => {
      if (open) return facts(target(entry), ex.detail);
      const count = sets.filter((s) => s.done).length;
      if (count === sets.length) return setsText(ex, sets);
      // Målet sier alt at det er per bein.
      return count ? `${count} av ${sets.length} sett gjort` : facts(target(entry), last && lastText({ ...ex, each: null }, last, draft.workoutId));
    },
    syncBody: () => { rows.forEach((r) => r.sync()); help.sync(); },
    onremove: () => ctx.remove(entry),
  });
  return item;
}

/** Sirkel: hver øvelse har ett sett felter som gjelder alle rundene, og rundene hukes av samlet under. */
function circuit(ctx) {
  const { draft, entries, opened, changed, restructure, oncheck } = ctx;
  const count = entries[0].sets.length;
  const round = (r) => entries.map((e) => e.sets[r]).filter(inPlan);
  const rounds = Array.from({ length: count }, (_, r) => r);
  const isPartial = (r) => !allDone(round(r)) && round(r).some((s) => s.done);

  const station = (entry) => {
    const ex = exerciseOf(entry);
    const { sets } = entry;
    const mine = () => sets.filter(inPlan);
    const done = () => allDone(mine());
    const last = lastOf(ex, draft);
    const help = helpButtons(ctx, entry, done);
    const fields = setFields(ex, sets, sets[0], ex.name, () => { evenRounds(draft); changed(); }, 'sek');
    const single = rounds.filter((r) => inPlan(sets[r])).map((r) => {
      const el = h('button', { type: 'button', class: 'wo-round num', 'aria-label': `${ex.name}, runde ${r + 1}`, onclick: () => {
        sets[r].done = !sets[r].done;
        changed();
        if (sets[r].done) oncheck(step, el);
      } }, r + 1);
      return { el, sync: () => el.setAttribute('aria-pressed', sets[r].done) };
    });
    const inputs = fields.length > 0 && h('div', { class: 'wo-set' }, fields.map((f) => f.el));
    const isCompact = fields.length === 1; // feltet får plass ved siden av navnet
    const item = fold({
      id: ex.id,
      opened,
      name: ex.name,
      pinned: !isCompact && inputs,
      body: h('div', { class: 'wo-body' },
        last && h('p', { class: 'wo-last' }, lastText(ex, last, draft.workoutId)),
        ex.tip && h('p', { class: 'wo-tip' }, ex.tip),
        isLogged(ex) && help.el,
        h('div', { class: 'wo-single-rounds', role: 'group', 'aria-label': `${ex.name}, gjort i runde` }, h('span', { 'aria-hidden': 'true' }, 'Gjort i runde'), single.map((b) => b.el))),
      done,
      meta: () => {
        const n = mine().filter((s) => s.done).length;
        const progress = (entry.out || rounds.some(isPartial)) && (n ? `gjort i ${n} av ${count}` : 'ikke gjort');
        return facts(target(entry), ex.detail, !done() && progress);
      },
      syncBody: () => { [...fields, ...single, help].forEach((x) => x.sync()); },
      onremove: () => ctx.remove(entry),
    });
    item.el.classList.add('wo-station');
    if (isCompact) {
      item.el.classList.add('is-compact');
      item.el.querySelector('h3').after(inputs);
    }
    return { ...item, entry, fields };
  };
  const stations = entries.map(station);

  const status = h('p', { class: 'wo-meta', role: 'status' });
  const buttons = rounds.map((r) => {
    const fill = h('i');
    const el = h('button', { type: 'button', class: 'wo-round num', onclick: () => {
      document.activeElement?.blur();
      const first = !rounds.some((x) => round(x).some((s) => s.done));
      const done = !allDone(round(r));
      round(r).forEach((s) => { s.done = done; });
      changed();
      // Mangler det en vekt, er det nok å minne om det én gang.
      if (done && !(first && focusMissing(stations.flatMap((s) => s.fields)))) oncheck(step, el);
    } });
    return {
      el,
      sync: () => {
        const sets = round(r);
        const n = sets.filter((s) => s.done).length;
        el.setAttribute('aria-pressed', n === sets.length ? 'true' : n ? 'mixed' : 'false');
        el.setAttribute('aria-label', `Runde ${r + 1}${isPartial(r) ? `, ${n} av ${sets.length} øvelser gjort` : ', ferdig'}`);
        el.replaceChildren(n === sets.length ? icon('check') : String(r + 1), isPartial(r) ? fill : '');
        fill.style.inlineSize = `${(n / sets.length) * 100}%`;
      },
    };
  });

  const edit = (glyph, label, onclick, hidden) => h('button', { type: 'button', class: 'icon-btn', 'aria-label': label, hidden, onclick }, icon(glyph));
  const add = () => {
    entries.forEach(({ sets, out }) => {
      const { kg, reps, sec } = sets[0];
      sets.push({ kg, reps, sec, done: false, ...(out && { skip: true }) });
    });
    restructure();
  };
  const remove = () => {
    const removed = entries.map(({ sets }) => sets.pop());
    restructure();
    if (removed.some((s) => s.done)) offerUndo('Runden er fjernet', () => { entries.forEach(({ sets }, i) => sets.push(removed[i])); restructure(); });
  };
  // Rundene hukes av samlet, så i rekka av ting å gjøre er sirkelen ett steg.
  const step = { done: () => rounds.every((r) => allDone(round(r))), setOpen() {} };
  return {
    list: [
      h('ul', { class: 'wo-list' }, stations.map((s) => s.el)),
      h('div', { class: 'wo-rounds' },
        h('div', { class: 'wo-rounds-head' },
          h('div', { class: 'wo-head-text' }, h('h3', { class: 'wo-name' }, 'Runder'), status),
          edit('minus', 'Fjern en runde', remove, count === 1), edit('plus', 'Legg til en runde', add)),
        h('div', { class: 'wo-round-row' }, buttons.map((b) => b.el))),
    ],
    folds: [step],
    sync: () => {
      const done = rounds.filter((r) => allDone(round(r))).length;
      const partial = rounds.find(isPartial);
      status.textContent = partial != null ? `${round(partial).filter((s) => s.done).length} av ${round(partial).length} øvelser i runde ${partial + 1}`
        : done === count ? 'Alle er gjort'
          : done ? `${done} av ${count} gjort` : 'Huk av når en runde er ferdig';
      [...stations, ...buttons].forEach((x) => x.sync());
    },
  };
}

// ---------- Oppsummering ----------

function summarize(draft, items) {
  const { workoutId } = draft;
  const done = items.map((it) => ({ ...it, sets: it.sets.filter((s) => s.done) })).filter((it) => it.sets.length);
  const logged = done.filter((it) => isLogged(it.ex));
  return {
    first: !getSessions().some((s) => s.workoutId === workoutId),
    intervals: done.some((it) => it.ex.type === 'interval'),
    sets: sum(logged, (it) => it.sets.length),
    kg: sum(logged, ({ ex, sets }) => sum(sets, (s) => (s.kg ?? 0) * (s.reps ?? 0)) * timesLifted(ex)),
    better: logged.flatMap(({ ex, sets }) => {
      const last = lastOf(ex, draft);
      const text = last?.workoutId === workoutId && improvement(ex, sets, last);
      return text ? [{ name: ex.name, text }] : [];
    }),
  };
}

/** Resolver med siden hun skal til. */
async function showSummary({ name, workoutId }, { first, intervals, sets, kg, better, goal }, offer) {
  const stat = (value, unit, label) => h('div', {}, h('dt', {}, label), h('dd', { class: 'num' }, value, unit && h('small', {}, unit)));
  return await sheet({
    title: 'Bra jobbet',
    body: [
      h('p', {}, `${name}${intervals ? ' med intervaller' : ''} er lagret.${first && sets && workoutId !== FREE_WORKOUT.id ? ' Neste gang er tallene fylt ut på forhånd.' : ''}`),
      goal && h('p', { class: 'wo-goal' }, 'Ukas tredje økt. Målet er nådd.'),
      sets > 0 && h('dl', { class: 'wo-totals' }, stat(num(sets), '', 'Sett'), kg > 0 && stat(num(Math.round(kg)), 'kg', 'Løftet til sammen')),
      better.length > 0 && h('h3', { class: 'wo-better' }, 'Bedre enn sist'),
      better.length > 0 && h('ul', {}, better.map((b) => h('li', { class: 'wo-better-row' }, h('span', {}, b.name), h('span', { class: 'num' }, b.text)))),
      offer,
    ].filter(Boolean),
    actions: [
      { label: 'Ferdig', kind: 'primary' },
      { label: 'Se statistikk', value: '#statistikk', kind: 'plain' },
    ],
    onopen: (dlg) => {
      const title = dlg.querySelector('h2');
      title.tabIndex = -1;
      title.focus(); // ellers kommer tastaturet opp
      if (goal) setTimeout(confetti, 280, dlg); // når arket har lagt seg til ro
    },
  }) ?? '#hjem';
}

/** Hva hun har endret i forhold til malen: { list: [{ text, on }], apply() → malen med endringene som er på }. */
function changesIn(template, plan) {
  const list = [];
  const change = (made, text) => {
    const c = { text, on: made };
    if (made) list.push(c);
    return c;
  };
  const name = ({ exerciseId }) => getExercise(exerciseId).name;
  const has = (items, id) => items.some((x) => x.exerciseId === id);
  const moved = { on: false };
  const parts = workoutFrom(plan).parts.map(({ items: now }, i) => {
    const { title, rounds, items: then } = template.parts[i];
    // En øvelse som har tatt plassen til en annen, sammenlignes med den.
    const keyOf = ({ exerciseId: id }) => {
      const { slot } = plan.entries.find((e) => e.exerciseId === id);
      return slot && !has(then, id) && has(then, slot) && !has(now, slot) ? slot : id;
    };
    const keys = [then.map((x) => x.exerciseId), now.map(keyOf)];
    const count = (items) => items.find((x) => isLogged(getExercise(x.exerciseId)))?.sets;
    const [before, after] = rounds ? [count(then), count(now)] : [];
    const round = change(Boolean(before && after && before !== after), `${title}: ${after} runder i stedet for ${before}`);
    const pick = new Map([...new Set(keys.flat())].map((key) => {
      const a = then[keys[0].indexOf(key)];
      const b = now[keys[1].indexOf(key)];
      const isSwap = a && b && a.exerciseId !== b.exerciseId;
      const more = a && b && !rounds && a.sets !== b.sets;
      const other = a && b && !isSwap && a.detail !== b.detail;
      const c = isSwap ? change(true, `${name(b)} i stedet for ${lower(name(a))}${more ? `, ${b.sets} sett` : ''}`)
        : a && b ? change(more || other, other ? `${name(b)}: ${b.detail ? lower(b.detail) : 'uten tekst'}` : `${name(b)}: ${b.sets} sett i stedet for ${a.sets}`)
          : b ? change(true, `${name(b)} er lagt til`) : change(true, `${name(a)} er tatt ut`);
      return [key, () => {
        const item = a && b ? (c.on ? { ...(isSwap ? b : a), sets: b.sets, detail: b.detail } : a) : (b ? c.on && b : !c.on && a);
        return item && before && after && isLogged(getExercise(item.exerciseId)) ? { ...item, sets: round.on ? after : before } : item;
      }];
    }));
    const common = keys.map((mine, j) => mine.filter((key) => keys[1 - j].includes(key)).join());
    const isMoved = common[0] !== common[1];
    moved.on ||= isMoved;
    return () => {
      // Det som bare finnes i den ene rekkefølgen, settes inn etter naboen det hadde der.
      const [order, other] = isMoved && moved.on ? [keys[1], keys[0]] : keys;
      const result = [...order];
      other.forEach((key, j) => { if (!result.includes(key)) result.splice(result.indexOf(other[j - 1]) + 1, 0, key); });
      return result.map((key) => pick.get(key)()).filter(Boolean);
    };
  });
  if (moved.on) list.push(Object.assign(moved, { text: 'Ny rekkefølge' }));
  const apply = () => {
    const seen = new Set(); // tar hun bare halve endringen, kan samme øvelse ellers havne i to deler
    const isNew = ({ exerciseId: id }) => !seen.has(id) && seen.add(id);
    return { ...template, parts: template.parts.map((part, i) => ({ ...part, items: parts[i]().filter(isNew) })) };
  };
  return { list, apply };
}

const offerDone = (text) => h('p', { class: 'wo-offer-done', role: 'status' }, lastSaveOk() ? text : 'Telefonen fikk ikke lagret endringen.');

/** Tilbud i oppsummeringen: ta vare på endringene i malen. Er det flere, velger hun hvilke. */
function updateOffer({ list, apply }) {
  const el = h('div', { class: 'wo-offer' });
  const save = h('button', { type: 'button', class: 'btn btn-block wo-outline', onclick: () => {
    saveWorkout(apply());
    el.replaceChildren(offerDone('Endringene gjelder fra neste gang.'));
  } }, 'Ja, bruk det neste gang');
  const row = (change) => {
    const button = h('button', { type: 'button', 'aria-pressed': 'true', onclick: () => {
      change.on = !change.on;
      button.setAttribute('aria-pressed', change.on);
      save.disabled = !list.some((c) => c.on);
    } }, h('span', {}, change.text), h('span', { class: 'wo-box' }, icon('check')));
    return h('li', {}, button);
  };
  el.append(
    h('h3', {}, 'Vil du ha det sånn neste gang også?'),
    list.length > 1 ? h('ul', { class: 'wo-changes' }, list.map(row)) : h('p', {}, `${list[0].text}.`),
    save, h('p', { class: 'wo-offer-else' }, 'Ellers blir økta som før.'));
  return { el };
}

/** Tilbud i oppsummeringen: gjør den egne økta til en fast økt. Har hun skrevet et navn, lagres den uansett hvordan hun går videre. */
function newOffer({ id, ...plan }, session) {
  let saved = false;
  const input = h('input', { class: 'input', id: 'wo-name', type: 'text', maxlength: 40, autocomplete: 'off', enterkeyhint: 'done', placeholder: 'For eksempel Bein og mage' });
  const name = () => input.value.trim();
  const save = () => {
    saved = true;
    const workout = saveWorkout({ ...plan, name: name(), title: '' });
    // Økta hun nettopp tok, hører til den nye malen. Da står også tallene klare neste gang.
    updateSession({ ...session, workoutId: workout.id, name: name(), title: '' });
  };
  const el = h('form', { class: 'wo-offer', onsubmit: (e) => {
    e.preventDefault();
    if (!name()) { input.focus(); return; }
    save();
    el.replaceChildren(offerDone(`${name()} ligger nå blant øktene dine.`));
  } },
  h('h3', {}, 'Vil du bruke økta igjen?'), h('label', { class: 'label', for: 'wo-name' }, 'Gi den et navn'), input,
  h('button', { class: 'btn btn-block wo-outline' }, 'Lagre som fast økt'));
  return {
    el,
    onclose: () => {
      if (saved || !name()) return;
      save();
      toast(lastSaveOk() ? `${name()} er lagret som fast økt` : 'Telefonen fikk ikke lagret den faste økta');
    },
  };
}

// ---------- Lagret økt ----------

export const backLink = (href, label) => h('a', { class: 'wo-back', href }, icon('back'), label);

/** Tilbake dit hun kom fra: uka på forsiden, eller statistikken. */
export const wayBack = () => (cameFrom() === 'hjem' ? ['#hjem', 'Trening'] : ['#statistikk', 'Statistikk']);

export function removeSession(session, backTo) {
  deleteSession(session.id);
  location.replace(backTo);
  toast(session.run ? 'Løpeturen er slettet' : 'Økta er slettet', { label: 'Angre', onclick: () => {
    restoreSession(session);
    location.hash = `#logg-${session.id}`;
  } });
}

export function sessionPage(root, sessionId) {
  const session = getSession(sessionId);
  if (!session) {
    root.append(backLink('#statistikk', 'Statistikk'), h('header', { class: 'page-head' },
      h('h1', {}, 'Fant ikke økta'),
      h('p', { class: 'sub' }, 'Den kan være slettet. De andre øktene dine ligger under Statistikk.')));
    return undefined;
  }

  const back = wayBack();
  // Øvelser uten sett blir stående til hun går ut, så hun kan angre, men lagres ikke.
  const entries = [...session.entries];
  const opened = new Set();
  const rows = [];
  const list = h('ul', { class: 'wo-list' });
  const warning = saveWarning();
  const sub = h('p', { class: 'sub' });

  function show(entry) {
    const row = savedItem(entry, { opened, changed, workoutId: session.workoutId });
    rows.push(row);
    list.append(row.el);
  }
  function sync() {
    sub.textContent = facts(dateFull(session.startedAt), session.timer && clock(session.timer.sec));
    list.hidden = !rows.length;
    rows.forEach((r) => r.sync());
  }
  function changed() {
    session.entries = entries.filter((e) => e.sets.length);
    warning.report(updateSession(session));
    sync();
  }
  async function add() {
    const exerciseId = await pickExercise({ title: 'Legg til øvelse', exclude: entries.map((e) => e.exerciseId) });
    if (!exerciseId || !list.isConnected) return;
    const { sets: [set] } = buildEntry(defaultItem(exerciseId), 0, session.workoutId);
    const entry = { exerciseId, sets: [{ ...set, done: true }] };
    entries.push(entry);
    opened.add(exerciseId);
    show(entry);
    changed();
    rows.at(-1).el.scrollIntoView({ block: 'nearest', behavior: calmMotion.matches ? 'auto' : 'smooth' });
  }
  entries.forEach(show);
  root.append(
    backLink(...back),
    h('header', { class: 'page-head' }, pageTitle(session.name, session.title), sub),
    warning.el,
    list,
    session.timer ? '' : h('div', { class: 'wo-foot' }, quietButton('plus', 'Legg til øvelse', add)),
    h('section', { class: 'section' }, dateField(isoDay(session.startedAt), (day) => { moveSession(session, day); changed(); })),
    noteField(session, changed),
    h('footer', { class: 'wo-end' },
      h('p', { class: 'muted' }, 'Endringer lagres med en gang.'),
      h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: () => removeSession(session, back[0]) }, icon('trash'), 'Slett økta')),
  );
  sync();
  // Timeren kan føre intervallene på økta mens siden er åpen. Tegn den da på nytt, så de ikke skrives over.
  const unsubscribe = subscribe(() => {
    const saved = getSession(session.id);
    if (saved && JSON.stringify(saved) !== JSON.stringify(session)) redraw();
  });
  return () => {
    unsubscribe();
    clearUndo();
  };
}

/** En øvelse i en lagret økt. Alle sett er gjort, så knappen på raden fjerner settet. */
function savedItem(entry, { opened, changed, workoutId }) {
  const { sets, timerName } = entry;
  const ex = getExercise(entry.exerciseId);
  if (!isLogged(ex)) {
    return checkItem({
      ex: { id: ex.id, name: ex.name },
      meta: () => timerName ?? entry.detail ?? '',
      onedit: ex.type === 'check' && (() => editActivity(entry, workoutId, { onchange: changed })),
      isDone: () => sets.length > 0,
      toggle: () => {
        if (sets.length) sets.length = 0;
        else sets.push({ kg: null, reps: null, sec: null, done: true });
        changed();
      },
    });
  }
  let rows;
  const list = h('div', {});
  const rebuild = () => {
    rows = sets.map((set, i) => {
      const fields = setFields(ex, sets, set, `Sett ${i + 1}`, changed);
      const remove = h('button', { type: 'button', class: 'wo-remove', 'aria-label': `Fjern sett ${i + 1}`, onclick: () => {
        sets.splice(i, 1);
        restructure();
        offerUndo('Settet er fjernet', () => { sets.splice(i, 0, set); restructure(); });
      } }, icon('close'));
      return { el: h('div', { class: 'wo-set' }, setNumber(i), fields.map((f) => f.el), remove), fields };
    });
    list.replaceChildren(...rows.map((r) => r.el));
  };
  const restructure = () => { rebuild(); changed(); };
  const [first] = sets;
  const add = quietButton('plus', 'Legg til sett', () => {
    const { kg, reps, sec } = sets.at(-1) ?? first;
    sets.push({ kg, reps, sec, done: true });
    restructure();
  });
  rebuild();
  return fold({
    id: ex.id,
    opened,
    name: ex.name,
    body: h('div', { class: 'wo-body' }, list, h('div', { class: 'wo-foot' }, add)),
    done: () => false, // her er hake overflødig; pila viser at raden kan åpnes
    meta: () => (sets.length ? setsText(ex, sets) : 'Ikke gjort'),
    syncBody: () => rows.forEach((r) => r.fields.forEach((f) => f.sync())),
  });
}

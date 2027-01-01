// Øktsidene (#okt1–3) og redigering av en lagret økt (#logg-<id>).

import { clock, dateLong, dateRelative, h, icon, num, parseNum, sheet, toast } from '../ui.js';
import { INTERVAL_PLAN, PLAN_WEEKS, exercisesOf, getWorkout, planTimerId } from '../data/program.js';
import { totalSec } from '../data/presets.js';
import {
  buildDraft, deleteSession, discardDraft, evenRounds, finishDraft, getDraft, getSession, getSessions, getTimer,
  lastEntry, lastSaveOk, planWeek, restoreSession, saveDraft, setPlanWeek, subscribe, updateSession,
} from '../store.js';

const isValued = (ex) => ['weight', 'optional', 'time'].includes(ex.type);
const isToday = (date) => new Date(date).toDateString() === new Date().toDateString();
const allDone = (sets) => sets.length > 0 && sets.every((s) => s.done);
const sum = (list, fn) => list.reduce((total, x) => total + fn(x), 0);
const facts = (...parts) => parts.filter(Boolean).join(' · ');
const calmMotion = matchMedia('(prefers-reduced-motion: reduce)');

const listFormat = new Intl.ListFormat('nb-NO');
/** «Planke, utfall og hip thrust» */
const listNames = (names) => listFormat.format(names.map((n, i) => (i ? n[0].toLowerCase() + n.slice(1) : n)));

// ---------- Tekst om sett ----------

/** «40 kg × 12, 10 · 42,5 kg × 8», «10, 10, 9 reps», «45, 40, 30 sek» */
function setsText(ex, sets) {
  const side = ex.perSide ? ' per side' : '';
  if (ex.type === 'time') return `${sets.map((s) => num(s.sec ?? 0)).join(', ')} sek${side}`;
  const runs = [];
  for (const s of sets) {
    const kg = s.kg || null;
    if (runs.at(-1)?.kg !== kg) runs.push({ kg, reps: [] });
    runs.at(-1).reps.push(s.reps ?? 0);
  }
  if (runs.length === 1 && !runs[0].kg) return `${runs[0].reps.join(', ')} reps${side}`;
  return facts(...runs.map((r) => `${r.kg ? `${num(r.kg)} kg` : 'uten vekt'} × ${r.reps.join(', ')}`.replaceAll(' ', '\u00a0'))) + side;
}

const lastText = (ex, last, sets, workoutId) => {
  const where = last.workoutId === workoutId ? 'Sist' : `Sist i ${getWorkout(last.workoutId).name.toLowerCase()}`;
  return `${where}: ${setsText(ex, sets)}`;
};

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
    el: h('label', { class: `wo-field ${optional ? 'is-optional' : ''} ${unit === 'per side' ? 'is-wide' : ''}` }, input, h('span', { 'aria-hidden': 'true' }, unit)),
    input,
    isMissing: () => !optional && set[key] == null,
    sync,
  };
}

/** Feltene for ett sett. Ny vekt følger med til settene etter som hadde samme vekt og ikke er huket av. */
function setFields(ex, sets, set, label, onchange) {
  const side = ex.perSide ? ' per side' : '';
  if (ex.type === 'time') {
    return [numberField({ set, key: 'sec', label: `${label}, sekunder${side}`, unit: `sek${side}`, placeholder: '–', oninput: onchange })];
  }
  const optional = ex.type === 'optional';
  let followers = [];
  return [
    numberField({
      set, key: 'kg', label: `${label}, kilo${optional ? ', tomt betyr kroppsvekt' : ''}`, unit: 'kg', placeholder: optional ? 'egenvekt' : '–', optional,
      onfocus: () => { followers = sets.slice(sets.indexOf(set) + 1).filter((s) => !s.done && s.kg === set.kg); },
      oninput: () => {
        followers.forEach((s) => { if (!s.done) s.kg = set.kg; });
        onchange();
      },
    }),
    numberField({ set, key: 'reps', label: `${label}, repetisjoner${side}`, unit: ex.perSide ? 'per side' : 'reps', placeholder: '–', oninput: onchange }),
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
    if (!set.done) return;
    const missing = fields.find((f) => f.isMissing());
    if (missing) missing.input.focus();
    else oncheck(el);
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

/** Rad som foldes ut: én øvelse, eller én runde i en sirkel. meta(open) gir linja under navnet. */
function fold({ name, meta, done, body, syncBody }) {
  const metaEl = h('span', { class: 'wo-meta' });
  const mark = h('span', { class: 'wo-mark' });
  const button = h('button', { type: 'button', class: 'wo-head', onclick: () => setOpen(body.hidden) },
    h('span', { class: 'wo-head-text' }, h('span', { class: 'wo-name' }, name), metaEl), mark);
  const el = h('li', { class: 'wo-item' }, h('h3', {}, button), body);
  body.hidden = true;
  const sync = () => {
    const isDone = done();
    button.setAttribute('aria-expanded', !body.hidden);
    el.classList.toggle('is-done', isDone);
    metaEl.textContent = meta(!body.hidden);
    mark.replaceChildren(icon(isDone ? 'check' : 'down'), isDone ? h('span', { class: 'sr-only' }, 'Ferdig') : '');
    syncBody();
  };
  const setOpen = (open) => { body.hidden = !open; sync(); };
  return { el, done, sync, setOpen };
}

/** Navnet på intervallprogrammet øvelsen viser til den dagen. */
const programName = (ex, date) => getTimer(ex.timerId === 'plan' ? planTimerId(planWeek(date)) : ex.timerId).name;

/** Rad som bare hukes av: oppvarming, tøying og intervaller. meta() gir linja under navnet. */
function checkItem({ ex, meta, isDone, toggle, extra }) {
  const check = checkButton(`${ex.name}, ferdig`, isDone, toggle);
  const metaEl = h('p', { class: 'wo-meta' });
  const el = h('li', { class: 'wo-item' },
    h('div', { class: 'wo-single' },
      h('div', { class: 'wo-head-text' },
        h('h3', { class: 'wo-name' }, ex.name),
        metaEl,
        ex.tip && h('p', { class: 'wo-tip' }, ex.tip)),
      check.el),
    extra);
  const sync = () => {
    el.classList.toggle('is-done', isDone());
    metaEl.textContent = meta();
    check.sync();
  };
  return { el, done: isDone, sync };
}

/** Blir stående til lagringen virker igjen. */
function saveWarning() {
  const el = h('p', { class: 'wo-warning', role: 'alert', hidden: true });
  const report = (ok) => {
    el.hidden = ok;
    el.textContent = ok ? '' : 'Telefonen får ikke lagret det du skriver. Ikke lukk appen før du har frigjort plass.';
  };
  return { el, report };
}

const noteField = (owner, onchange) => h('section', { class: 'section' },
  h('label', { class: 'label', for: 'wo-note' }, 'Notat'),
  h('textarea', {
    class: 'input wo-note', id: 'wo-note', rows: 3, placeholder: 'Hvordan gikk det?', value: owner.note ?? '',
    oninput: (e) => { owner.note = e.target.value; onchange(); },
  }));

// ---------- Økt ----------

export function workoutPage(root, workoutId) {
  let day;
  let page;
  const mount = () => {
    day = new Date().toDateString();
    clearUndo();
    page = renderWorkout(root, getWorkout(workoutId), mount);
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

function renderWorkout(root, workout, mount) {
  const fresh = buildDraft(workout.id);
  const stored = getDraft(workout.id);
  const draft = stored ?? structuredClone(fresh);
  // Innholdet følger programmet, også hvis appen er oppdatert siden utkastet ble laget.
  draft.entries = fresh.entries.map((e) => draft.entries.find((d) => d.exerciseId === e.exerciseId) ?? structuredClone(e));
  evenRounds(draft);

  let started = Boolean(stored);
  const entryOf = ({ entries }, ex) => entries.find((e) => e.exerciseId === ex.id);
  const items = workout.parts.flatMap((part) => part.exercises.map((ex) => ({ part, ex, sets: entryOf(draft, ex).sets })));

  /** Frivillige øvelser teller først når hun har gjort noe med dem. */
  const numbers = (sets) => JSON.stringify(sets.map((s) => [s.kg, s.reps, s.sec]));
  const counts = ({ part, ex, sets }) => !part.bonus || sets.some((s) => s.done)
    || numbers(sets) !== numbers(entryOf(fresh, ex).sets);

  const warning = saveWarning();
  const save = () => {
    if (!started) draft.startedAt = new Date().toISOString();
    return saveDraft(draft, fresh);
  };
  const changed = () => { save(); sync(); };

  const ctx = { workout, changed, oncheck, remount, entryFor: (ex) => entryOf(draft, ex) };
  const groups = workout.parts.map((part) => renderPart({ ...ctx, part }));

  const count = h('span', { class: 'num' });
  const fill = h('i');
  const discardButton = h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: discard }, 'Forkast økta');

  function sync() {
    const sets = items.filter(counts).flatMap((it) => it.sets);
    const done = sets.filter((s) => s.done).length;
    count.textContent = `${done} av ${sets.length} gjort`;
    fill.style.inlineSize = `${(done / sets.length) * 100}%`;
    discardButton.hidden = !started;
    groups.forEach((g) => g.sync());
  }

  /** Etter hver lagring. Timeren kan ha huket av noe mens siden er åpen, og det må med i utkastet her. */
  function onstore() {
    const saved = getDraft(workout.id);
    started = Boolean(saved);
    warning.report(lastSaveOk());
    if (!saved) return;
    draft.startedAt = saved.startedAt;
    let news = false;
    for (const { exerciseId, sets, timerName } of saved.entries) {
      const entry = entryOf(draft, { id: exerciseId });
      entry?.sets.forEach((s, i) => {
        if (s.done || !sets[i]?.done) return;
        s.done = true;
        news = true;
      });
      if (entry && timerName) entry.timerName = timerName;
    }
    if (news) keepInPlace(root.querySelector(':is(input, textarea):focus') ?? root, sync);
  }

  /** Et sett er huket av: lukk det som er ferdig fra før, og åpne neste når denne er i mål. */
  function oncheck(current, row) {
    const folds = groups.flatMap((g) => g.folds);
    keepInPlace(row, () => folds.forEach((f) => { if (f !== current && f.done()) f.setOpen(false); }));
    const next = current.done() && folds.slice(folds.indexOf(current) + 1).find((f) => !f.done());
    if (!next) return;
    next.setOpen(true);
    next.el.scrollIntoView({ block: 'nearest', behavior: calmMotion.matches ? 'auto' : 'smooth' });
  }

  function remount() {
    const y = window.scrollY;
    mount();
    window.scrollTo(0, y);
  }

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
    discardDraft(workout.id);
    mount();
    window.scrollTo(0, 0);
  }

  async function finish() {
    document.activeElement?.blur();
    const left = items.filter(counts)
      .map((it) => ({ ...it, sets: it.sets.filter((s) => !s.done && (!isValued(it.ex) || (s.reps ?? s.sec))) }))
      .filter((it) => it.sets.length);
    const noneDone = !items.some((it) => it.sets.some((s) => s.done));
    if (noneDone || left.some((it) => it.ex.type !== 'check')) {
      const choice = await askAboutUnchecked(left, noneDone);
      if (!choice) return;
      if (choice === 'all') left.forEach((it) => it.sets.forEach((s) => { s.done = true; }));
    }
    const saved = save();
    sync();
    if (!saved) { toast('Økta er ikke lagret'); return; }

    const summary = summarize(workout, items); // før finishDraft, som gjør dette til «sist»
    finishDraft(workout.id);
    mount();
    window.scrollTo(0, 0);
    if (lastSaveOk()) showSummary(workout, summary);
    else {
      sheet({
        title: 'Økta er ikke lagret på telefonen',
        body: 'Telefonen har trolig ikke mer plass. Ikke lukk appen. Frigjør plass, og ta en sikkerhetskopi under Statistikk.',
        actions: [{ label: 'Lukk' }],
      });
    }
  }

  const previous = getSessions().find((s) => s.workoutId === workout.id);
  root.replaceChildren(
    h('header', { class: 'page-head' },
      h('p', { class: 'kicker' }, `${workout.name} · ${workout.day}`),
      h('h1', {}, workout.title),
      h('p', { class: 'sub' }, previous
        ? `Sist gjort ${dateRelative(previous.startedAt)}`
        : 'Skriv inn tallene dine og huk av hvert sett. Neste gang er de fylt ut på forhånd.')),
    stored && !isToday(stored.startedAt) ? h('section', { class: 'card wo-stale' },
      h('h2', {}, 'Du har en påbegynt økt'),
      h('p', { class: 'muted' }, `Den er fra ${dateLong(stored.startedAt)} og er ikke fullført.`),
      h('div', { class: 'wo-stale-actions' },
        h('button', { type: 'button', class: 'btn', onclick: finish }, 'Fullfør den'),
        h('button', { type: 'button', class: 'btn', onclick: () => { draft.startedAt = new Date().toISOString(); save(); remount(); } }, 'Fortsett i dag'),
        h('button', { type: 'button', class: 'btn btn-danger', onclick: discard }, 'Forkast'))) : '',
    h('div', { class: 'wo-progress' }, count, warning.el, h('span', { class: 'wo-bar', 'aria-hidden': 'true' }, fill)),
    ...groups.map((g) => g.el),
    noteField(draft, changed),
    h('footer', { class: 'wo-end' },
      workout.footnote && h('p', { class: 'muted' }, workout.footnote),
      h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: finish }, 'Fullfør økt'),
      discardButton),
  );

  const mainDone = items.every((it) => it.part.bonus || it.ex.type === 'check' || allDone(it.sets));
  const steps = groups.filter((g) => !g.bonus || mainDone).flatMap((g) => g.steps);
  const next = steps.find((s) => !s.done());
  next?.setOpen?.(true);
  sync();
  // Er hun i gang i dag, vil hun rett til det som gjenstår. Den første øvelsen synes alt fra toppen.
  const resume = stored && isToday(stored.startedAt) && steps.indexOf(next) > 0;
  return { onstore, resumeAt: resume ? next.el : null };
}

function askAboutUnchecked(left, noneDone) {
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
  const names = left.map(({ ex, sets }) => (isValued(ex) ? `${ex.name} (${sets.length} sett)` : ex.name));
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

const timerLink = (timerId, workoutId, label) => h('a', { class: 'btn btn-block wo-timer', href: `#timer-${timerId}~${workoutId}` },
  icon('play'), label, h('span', { class: 'num' }, clock(totalSec(getTimer(timerId)))));

function renderPart(ctx) {
  const { workout, part } = ctx;
  const { list, folds, steps = folds, foot, sync } = part.rounds ? roundList(ctx) : exerciseList(ctx);
  return {
    bonus: part.bonus,
    folds,
    steps, // det som skal gjøres, utenom oppvarming og tøying
    sync,
    el: h('section', { class: 'section' },
      h('div', { class: 'section-head' },
        h('h2', {}, part.title),
        part.note && h('p', {}, part.bonus ? `Frivillig. ${part.note}` : part.note)),
      part.timerId && timerLink(part.timerId, workout.id, 'Start med timer'),
      list, foot, part.plan && weekPlan(ctx)),
  };
}

/** Øvelsene under hverandre, hver med sine sett. */
function exerciseList({ workout, part, entryFor, changed, oncheck }) {
  const week = planWeek();
  const rows = part.exercises.map((ex) => {
    const entry = entryFor(ex);
    const [set] = entry.sets;
    if (isValued(ex)) return exerciseFold({ workout, ex, sets: entry.sets, changed, oncheck });
    const timerId = ex.timerId === 'plan' ? planTimerId(week) : ex.timerId;
    const program = timerId && programName(ex);
    const meta = () => {
      if (entry.timerName && entry.timerName !== program) return `Kjørt: ${entry.timerName}`;
      return ex.timerId === 'plan' ? `Uke ${week}: ${program}` : facts(ex.target, ex.detail);
    };
    return checkItem({
      ex,
      meta,
      isDone: () => set.done,
      toggle: () => {
        set.done = !set.done;
        if (!set.done) delete entry.timerName;
        else if (program) entry.timerName = program;
        changed();
      },
      extra: timerId && timerLink(timerId, workout.id, 'Start timeren'),
    });
  });
  return {
    list: h('ul', { class: 'wo-list' }, rows.map((r) => r.el)),
    folds: rows.filter((r) => r.setOpen),
    steps: rows.filter((_, i) => part.exercises[i].type !== 'check'),
    sync: () => rows.forEach((r) => r.sync()),
  };
}

function exerciseFold({ workout, ex, sets, changed, oncheck }) {
  const last = lastEntry(ex.id, workout.id);
  const before = (e) => last && lastText(e, last, last.sets, workout.id);
  let rows;
  const list = h('div', {});
  const rebuild = () => {
    rows = sets.map((set, i) => logRow({
      ex, sets, set, label: `Sett ${i + 1}`, lead: setNumber(i), onchange: changed, oncheck: (row) => oncheck(item, row),
    }));
    list.replaceChildren(...rows.map((r) => r.el));
    remove.hidden = sets.length === 1;
  };
  const restructure = () => { rebuild(); changed(); };
  const remove = quietButton('minus', 'Fjern sett', () => {
    const removed = sets.pop();
    restructure();
    if (removed.done) offerUndo('Settet er fjernet', () => { sets.push(removed); restructure(); });
  });
  const add = quietButton('plus', 'Legg til sett', () => { sets.push({ ...sets.at(-1), done: false }); restructure(); });
  rebuild();
  const item = fold({
    name: ex.name,
    body: h('div', { class: 'wo-body' },
      last && h('p', { class: 'wo-last' }, before(ex)),
      ex.tip && h('p', { class: 'wo-tip' }, ex.tip),
      list,
      h('div', { class: 'wo-foot' }, add, remove)),
    done: () => allDone(sets),
    meta: (open) => {
      if (open) return facts(ex.target, ex.detail);
      const done = sets.filter((s) => s.done).length;
      if (done === sets.length) return setsText(ex, sets);
      return done ? `${done} av ${sets.length} sett gjort` : facts(ex.target, before({ ...ex, perSide: false })); // målet sier det alt
    },
    syncBody: () => rows.forEach((r) => r.sync()),
  });
  return item;
}

/** Sirkel: én utfoldbar rad per runde, med øvelsene i den rekkefølgen hun gjør dem. */
function roundList({ workout, part, entryFor, changed, oncheck }) {
  const exercises = part.exercises.map((ex) => ({ ex, sets: entryFor(ex).sets, last: lastEntry(ex.id, workout.id) }));
  const count = () => exercises[0].sets.length;
  const list = h('ul', { class: 'wo-list' });
  const folds = [];

  const buildRound = (r) => {
    const round = exercises.map(({ sets }) => sets[r]);
    const rows = exercises.map(({ ex, sets }, i) => logRow({
      ex, sets, set: round[i], label: `${ex.name}, runde ${r + 1}`, onchange: changed, oncheck: (row) => oncheck(item, row),
    }));
    const stations = exercises.map(({ ex, last }, i) => h('div', { class: 'wo-station' },
      h('h4', {}, ex.name),
      h('p', { class: 'wo-meta' }, facts(ex.target, last?.sets[r] && lastText({ ...ex, perSide: false }, last, [last.sets[r]], workout.id))),
      r === 0 && h('p', { class: 'wo-tip' }, [ex.detail, ex.tip].filter(Boolean).join('. ')),
      rows[i].el));
    const item = fold({
      name: `Runde ${r + 1}`,
      body: h('div', { class: 'wo-body' }, stations),
      done: () => allDone(round),
      meta: (open) => {
        const done = round.filter((s) => s.done).length;
        if (done === round.length) return 'Ferdig';
        if (done) return `${done} av ${round.length} øvelser gjort`;
        return r === 0 && !open ? listNames(exercises.map(({ ex }) => ex.name)) : `${round.length} øvelser`;
      },
      syncBody: () => rows.forEach((x) => x.sync()),
    });
    return item;
  };
  const addFold = () => {
    folds.push(buildRound(folds.length));
    list.append(folds.at(-1).el);
  };
  while (folds.length < count()) addFold();

  const remove = quietButton('minus', 'Fjern runde', () => {
    const removed = exercises.map(({ sets }) => sets.pop());
    folds.pop().el.remove();
    changed();
    if (!removed.some((s) => s.done)) return;
    offerUndo('Runden er fjernet', () => {
      exercises.forEach(({ sets }, i) => sets.push(removed[i]));
      addFold();
      changed();
    });
  });
  const add = quietButton('plus', 'Legg til runde', () => {
    exercises.forEach(({ sets }) => sets.push({ ...sets.at(-1), done: false }));
    addFold();
    folds.at(-1).setOpen(true);
    changed();
  });
  return {
    list,
    folds,
    foot: h('div', { class: 'wo-foot' }, add, remove),
    sync: () => { remove.hidden = count() === 1; folds.forEach((f) => f.sync()); },
  };
}

function weekPlan({ workout, remount }) {
  const week = planWeek();
  const setWeek = (w) => { if (!setPlanWeek(w)) toast('Uka er ikke lagret'); remount(); };
  const pickWeek = () => sheet({
    title: 'Hvilken uke er du på?',
    body: h('div', { class: 'wo-weeks num' }, Array.from({ length: PLAN_WEEKS }, (_, i) => h('button', {
      type: 'button', 'aria-label': `Uke ${i + 1}`, 'aria-pressed': String(i + 1 === week),
      onclick: (e) => { e.target.closest('dialog').close(); setWeek(i + 1); },
    }, i + 1))),
  });
  return h('div', { class: 'wo-plan' },
    h('div', { class: 'wo-plan-head' }, h('h3', {}, `Uke ${week} av ${PLAN_WEEKS}`), quietButton(null, 'Endre uke', pickWeek)),
    h('ul', {}, INTERVAL_PLAN.map(({ weeks, timerId }) => {
      const timer = getTimer(timerId);
      return h('li', {}, h('a', { href: `#timer-${timerId}~${workout.id}`, 'aria-current': weeks.includes(week) && 'step' },
        h('span', { class: 'num' }, `Uke ${weeks.join('–')}`),
        h('span', { class: 'wo-plan-name' }, timer.name),
        h('span', { class: 'num' }, clock(totalSec(timer))),
        icon('next')));
    })),
    week === PLAN_WEEKS && h('button', { type: 'button', class: 'btn btn-block', onclick: () => setWeek(1) }, 'Start på nytt fra uke 1'));
}

// ---------- Oppsummering ----------

function summarize(workout, items) {
  const done = items.map((it) => ({ ...it, sets: it.sets.filter((s) => s.done) })).filter((it) => it.sets.length);
  const valued = done.filter((it) => isValued(it.ex));
  return {
    first: !getSessions().some((s) => s.workoutId === workout.id),
    intervals: done.some((it) => it.ex.type === 'interval'),
    sets: sum(valued, (it) => it.sets.length),
    kg: sum(valued, ({ ex, sets }) => sum(sets, (s) => (s.kg ?? 0) * (s.reps ?? 0)) * (ex.perSide ? 2 : 1)),
    better: valued.flatMap(({ ex, sets }) => {
      const last = lastEntry(ex.id, workout.id);
      const text = last?.workoutId === workout.id && improvement(ex, sets, last);
      return text ? [{ name: ex.name, text }] : [];
    }),
  };
}

async function showSummary(workout, { first, intervals, sets, kg, better }) {
  const stat = (value, unit, label) => h('div', {}, h('dt', {}, label), h('dd', { class: 'num' }, value, unit && h('small', {}, unit)));
  const goToStats = await sheet({
    title: 'Bra jobbet',
    body: [
      h('p', {}, `${workout.name}${intervals ? ' med intervaller' : ''} er lagret.${first && sets ? ' Neste gang er tallene fylt ut på forhånd.' : ''}`),
      sets > 0 && h('dl', { class: 'wo-totals' }, stat(num(sets), '', 'Sett'), kg > 0 && stat(num(Math.round(kg)), 'kg', 'Løftet til sammen')),
      better.length > 0 && h('h3', { class: 'wo-better' }, 'Bedre enn sist'),
      better.length > 0 && h('ul', {}, better.map((b) => h('li', { class: 'wo-better-row' }, h('span', {}, b.name), h('span', { class: 'num' }, b.text)))),
    ].filter(Boolean),
    actions: [
      { label: 'Se statistikk', value: true, kind: 'primary' },
      { label: 'Lukk', kind: 'plain' },
    ],
  });
  if (goToStats) location.hash = '#statistikk';
}

// ---------- Lagret økt ----------

const backLink = () => h('a', { class: 'wo-back', href: '#statistikk' }, icon('back'), 'Statistikk');

/** Datoen slik <input type="date"> vil ha den, i lokal tid. */
const isoDay = (date) => {
  const d = new Date(date);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
};

export function sessionPage(root, sessionId) {
  const session = getSession(sessionId);
  if (!session) {
    root.append(backLink(), h('header', { class: 'page-head' },
      h('h1', {}, 'Fant ikke økta'),
      h('p', { class: 'sub' }, 'Den kan være slettet. De andre øktene dine ligger under Statistikk.')));
    return undefined;
  }

  const workout = getWorkout(session.workoutId);
  const exercises = workout ? exercisesOf(workout) : [];
  // Alle øvelsene i økta vises, så noe hun glemte, kan føres i ettertid. Øvelser uten sett lagres ikke.
  const entries = exercises.map((ex) => session.entries.find((e) => e.exerciseId === ex.id) ?? { exerciseId: ex.id, sets: [] });
  const retired = session.entries.filter((e) => !entries.includes(e));
  const rows = exercises.map((ex, i) => savedItem(session, ex, entries[i], changed));
  const warning = saveWarning();
  const sub = h('p', { class: 'sub' });

  function sync() {
    const date = dateLong(session.startedAt);
    const year = new Date(session.startedAt).getFullYear();
    sub.textContent = facts(date[0].toUpperCase() + date.slice(1) + (year === new Date().getFullYear() ? '' : ` ${year}`), session.timer && clock(session.timer.sec));
    rows.forEach((r) => r.sync());
  }
  function changed() {
    session.entries = [...entries, ...retired].filter((e) => e.sets.length);
    warning.report(updateSession(session));
    sync();
  }
  function changeDate(e) {
    const future = e.target.value > isoDay(Date.now()); // iOS håndhever ikke max
    if (future || !e.target.value) {
      e.target.value = isoDay(session.startedAt);
      if (future) toast('Datoen kan ikke være fram i tid');
      return;
    }
    const [y, m, d] = e.target.value.split('-').map(Number);
    const start = new Date(session.startedAt);
    const length = new Date(session.endedAt) - start;
    start.setFullYear(y, m - 1, d);
    session.startedAt = start.toISOString();
    session.endedAt = new Date(start.getTime() + length).toISOString();
    changed();
  }
  function remove() {
    deleteSession(session.id);
    location.replace('#statistikk');
    toast('Økta er slettet', { label: 'Angre', onclick: () => {
      restoreSession(session);
      location.hash = `#logg-${session.id}`;
    } });
  }

  root.append(
    backLink(),
    h('header', { class: 'page-head' },
      h('p', { class: 'kicker' }, workout?.name ?? 'Intervaller'),
      h('h1', {}, workout?.title ?? session.timer?.name ?? 'Økt'),
      sub),
    warning.el,
    rows.length ? h('ul', { class: 'wo-list' }, rows.map((r) => r.el)) : '',
    h('section', { class: 'section' },
      h('label', { class: 'label', for: 'wo-date' }, 'Dato'),
      h('input', { class: 'input wo-date', id: 'wo-date', type: 'date', value: isoDay(session.startedAt), max: isoDay(Date.now()), onchange: changeDate })),
    noteField(session, changed),
    h('footer', { class: 'wo-end' },
      h('p', { class: 'muted' }, 'Endringer lagres med en gang.'),
      h('button', { type: 'button', class: 'btn btn-danger btn-block', onclick: remove }, icon('trash'), 'Slett økta')),
  );
  sync();
  // Timeren kan føre intervallene på økta mens siden er åpen. Tegn den da på nytt, så de ikke skrives over.
  const unsubscribe = subscribe(() => {
    const saved = getSession(session.id);
    if (saved && JSON.stringify(saved) !== JSON.stringify(session)) dispatchEvent(new HashChangeEvent('hashchange'));
  });
  return () => {
    unsubscribe();
    clearUndo();
  };
}

/** En øvelse i en lagret økt. Alle sett er gjort, så knappen på raden fjerner settet. */
function savedItem(session, ex, entry, changed) {
  const { sets } = entry;
  if (!isValued(ex)) {
    const timerName = entry.timerName ?? (ex.type === 'interval' && programName(ex, new Date(session.startedAt)));
    return checkItem({
      ex: { name: ex.name },
      meta: () => entry.timerName ?? ex.target ?? 'Etter ukeplanen',
      isDone: () => sets.length > 0,
      toggle: () => {
        if (sets.length) {
          sets.length = 0;
          delete entry.timerName;
        } else {
          sets.push({ kg: null, reps: null, sec: null, done: true });
          if (timerName) entry.timerName = timerName;
        }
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
  const add = quietButton('plus', 'Legg til sett', () => {
    const { kg = null, reps = null, sec = null } = sets.at(-1) ?? lastEntry(ex.id, session.workoutId)?.sets[0] ?? ex;
    sets.push({ kg, reps, sec, done: true });
    restructure();
  });
  rebuild();
  return fold({
    name: ex.name,
    body: h('div', { class: 'wo-body' }, list, h('div', { class: 'wo-foot' }, add)),
    done: () => false, // her er hake overflødig; pila viser at raden kan åpnes
    meta: () => (sets.length ? setsText(ex, sets) : 'Ikke gjort'),
    syncBody: () => rows.forEach((r) => r.fields.forEach((f) => f.sync())),
  });
}

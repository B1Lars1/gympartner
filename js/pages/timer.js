// Intervaller: liste, klarskjerm, økta som kjører, og oppsummering.

import { PRESETS, totalSec } from '../data/presets.js';
import { planTimerId } from '../data/program.js';
import {
  addIntervalSession, currentDraft, deleteTimer, getDraft, getDrafts, getExercise, getSettings, getTimer, getTimers, getWorkout, getWorkouts,
  lastSaveOk, markDraftDone, planWeek, saveTimer, setSettings,
} from '../store.js';
import { playDemo } from '../timer/audio.js';
import { copyTimer, editorView, openEditor, timeline } from '../timer/editor.js';
import { cueList, describe, phaseName, run, secText, timerForDraft, wordsFor } from '../timer/engine.js';
import { clock, h, icon, sheet, toast } from '../ui.js';

/** Går til en side, eller tegner den på nytt hvis vi alt er der. */
function go(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange', { oldURL: location.href, newURL: location.href }));
  else location.hash = hash;
}

export function timerPage(root, param) {
  if (run.active) return runView(root);
  if (run.status === 'finished') return finishView(root);
  if (!param) return listView(root);
  const [id, extra] = param.split('~');
  if (id === 'ny') return editorView(root, null);
  const timer = getTimer(id);
  if (!timer) { location.replace('#timer'); return undefined; }
  if (extra === 'rediger') return editorView(root, timer);
  if (extra && (getDraft(extra) || getWorkout(extra))) return readyView(root, timer, currentDraft(extra));
  return readyView(root, timer, startedToday(timer), true);
}

/**
 * Økta hun holder på med i dag, hvis timeren hører til noe i den hun ikke har gjort. Ellers ville det blitt ført to ganger.
 * Helst økta som har akkurat denne timeren. Ellers teller alle intervaller, også andre enn dem økta foreslår.
 */
function startedToday(timer) {
  const tied = (id) => id === timer.id || (id === 'plan' && planTimerId(planWeek()) === timer.id);
  const left = (e) => e.sets.some((s) => !s.done && !s.skip);
  const today = getDrafts().filter((d) => new Date(d.startedAt).toDateString() === new Date().toDateString());
  const having = (fits) => today.find((d) => d.entries.some((e) => left(e) && fits(e, d)));
  const isExercises = timer.cycles.some((c) => c.labels); // som mageøkta
  return having((e, d) => tied(e.timerId) || tied(d.parts[e.part].timerId))
    ?? (isExercises ? undefined : having((e) => getExercise(e.exerciseId).type === 'interval'));
}

// ---------- Liste ----------

function listView(root) {
  const fromWorkouts = new Set(getWorkouts().flatMap((w) => w.parts.flatMap((p) => [p, ...p.items])).map((x) => x.timerId));
  const timers = getTimers();
  const own = timers.filter((t) => !fromWorkouts.has(t.id));
  const workout = timers.filter((t) => fromWorkouts.has(t.id));
  const missing = PRESETS.filter((p) => !timers.some((t) => t.id === p.id));
  const row = (t) => h('li', {}, h('a', { class: 'timer-row', href: `#timer-${t.id}` },
    h('span', { class: 'timer-row-name' }, t.name),
    h('span', { class: 'timer-row-total num' }, clock(totalSec(t))),
    h('span', { class: 'timer-row-text' }, describe(t)),
    timeline(t)));

  root.append(...[
    h('header', { class: 'page-head' }, h('h1', {}, 'Intervaller')),
    own.length > 0 && h('ul', { class: 'timer-list' }, own.map(row)),
    h('button', { type: 'button', class: 'btn btn-block timer-new', onclick: () => openEditor('ny') }, icon('plus'), 'Ny intervalløkt'),
    workout.length > 0 && h('section', { class: 'section' },
      h('div', { class: 'section-head' }, h('h2', {}, 'Fra treningsøktene')),
      h('ul', { class: 'timer-list' }, workout.map(row))),
    missing.length > 0 && h('button', {
      type: 'button',
      class: 'btn btn-plain btn-block timer-restore',
      onclick: () => { missing.forEach(saveTimer); go('#timer'); },
    }, 'Hent tilbake slettede standardøkter'),
  ].filter(Boolean));
}

// ---------- Klar til start ----------

/**
 * draft er økta det skal hukes av i. Går timeren gjennom en del av den, følger rundene øvelsene som er der nå.
 * fromList: hun kom fra Intervaller, ikke fra økta.
 */
function readyView(root, preset, draft, fromList) {
  const fitted = draft && timerForDraft(preset, draft, getExercise);
  const timer = fitted?.timer ?? preset;
  const notes = [
    timer.skipped > 0 && `Du fortsetter med ${roundsLeft(timer)}.`,
    fromList && draft && `Hukes av i ${draft.name}.`,
  ].filter(Boolean);
  root.append(
    h('div', { class: 'timer-bar' },
      h('a', { class: 'timer-back', href: fromList ? '#timer' : `#okt-${draft.workoutId}` }, icon('back'), fromList ? 'Intervaller' : draft.name),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Flere valg', onclick: () => moreSheet(preset) }, icon('more'))),
    h('header', { class: 'page-head ready-head' },
      h('h1', {}, timer.name),
      h('p', { class: 'ready-total num' }, clock(totalSec(timer))),
      notes.length > 0 && h('p', { class: 'ready-note' }, notes.join(' '))),
    timeline(timer),
    soundPicker(),
    h('ul', { class: 'ready-parts' }, parts(timer)),
    h('div', { class: 'ready-start' }, h('button', {
      type: 'button',
      class: 'btn btn-primary btn-block',
      onclick: () => {
        stopDemo();
        document.querySelector('.toast')?.remove();
        registered = null;
        link = draft && { workoutId: draft.workoutId, draftId: draft.id, name: draft.name, ...linkedSets(draft, fitted) };
        run.start(timer, { sound: getSettings().sound });
        if (run.sound === 'mix') hintFor(10, 'Hørte du signalet? Hvis ikke: skru av lydløs.');
        go(location.hash);
      },
    }, 'Start')),
  );
  return stopDemo;
}

/** «runde 2 og 3» */
function roundsLeft({ skipped, cycles }) {
  const numbers = cycles.map((_, i) => i + 1 + skipped);
  const last = numbers.pop();
  return `runde ${numbers.length ? `${numbers.join(', ')} og ${last}` : last}`;
}

function parts(timer) {
  const w = wordsFor(timer);
  const row = (kind, name, text, sec) => sec > 0 && h('li', { 'data-kind': kind },
    h('span', { class: 'part-name' }, name),
    h('span', { class: 'part-sec num' }, clock(sec)),
    text && h('span', { class: 'part-text' }, text));
  const { skipped = 0 } = timer;
  const exercises = ({ high, highs = [high], labels }) => (new Set(highs).size > 1
    ? labels.map((name, i) => `${name}, ${secText(highs[i])}`).join(' · ')
    : `${secText(highs[0])} hver: ${labels.filter(Boolean).join(' · ')}`);
  const pace = (c) => `${c.sets} × ${secText(c.high)} hardt${c.low ? `, ${secText(c.low)} rolig` : ''}`;
  return [
    row('warmup', 'Oppvarming', null, timer.warmup),
    timer.cycles.map((c, i) => row('high', timer.cycles.length > 1 || skipped ? `${w.series} ${i + 1 + skipped}` : 'Intervaller',
      c.labels ? exercises(c) : pace(c), totalSec({ warmup: 0, rest: 0, cooldown: 0, cycles: [c] }))),
    timer.cycles.length > 1 && row('rest', w.between, null, timer.rest),
    row('cooldown', 'Nedtrapping', null, timer.cooldown),
  ];
}

let endDemo = null;
const stopDemo = () => endDemo?.();

const SOUNDS = {
  mix: {
    name: 'Med musikk',
    text: 'Signalene spilles oppå musikken fra andre apper, så lenge skjermen er på.',
    remind: ['Skru av lydløs', 'Ellers hører du ingen signaler. Vil du slippe varsler, bruk Ikke forstyrr.'],
    tested: ['Hører du ingenting?', 'Skru av lydløs på siden av telefonen eller i kontrollsenteret. Eller velg «Uten musikk».'],
  },
  always: {
    name: 'Uten musikk',
    text: 'Signalene høres også på lydløs og med låst skjerm, men musikk fra andre apper stopper.',
    tested: ['Hører du ingenting?', 'Skru opp volumet på telefonen.'],
  },
};
const LIMITED = ['Lyden er begrenset', 'Akkurat nå virker den bare med skjermen på. Lukk appen helt og prøv igjen.'];

function soundPicker() {
  const text = h('p', { class: 'sound-text' });
  const remindTitle = h('p', { class: 'sound-remind-title' });
  const remindText = h('p', {});
  const reminder = h('div', { class: 'sound-remind' }, icon('mute'), h('div', { role: 'status' }, remindTitle, remindText));
  const remind = (lines) => {
    reminder.hidden = !lines;
    [remindTitle.textContent, remindText.textContent] = lines ?? ['', ''];
  };
  const test = h('button', { type: 'button', class: 'btn btn-plain sound-test' });
  const label = () => { test.replaceChildren(icon(endDemo ? 'pause' : 'sound'), endDemo ? 'Stopp' : 'Test lyd'); };
  test.addEventListener('click', () => {
    if (endDemo) { stopDemo(); return; }
    const { sound } = getSettings();
    remind(SOUNDS[sound].tested);
    endDemo = playDemo(sound, {
      onend: () => { endDemo = null; label(); },
      onfail: () => remind(LIMITED),
    });
    label();
  });
  const buttons = Object.entries(SOUNDS).map(([id, { name }]) => h('button', {
    type: 'button',
    onclick: () => { stopDemo(); setSettings({ sound: id }); show(id); },
    'data-sound': id,
  }, name));
  const show = (id) => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.sound === id));
    text.textContent = SOUNDS[id].text;
    remind(SOUNDS[id].remind);
  };
  label();
  show(getSettings().sound);
  return h('section', { class: 'sound' },
    h('div', { class: 'sound-head' }, h('h2', {}, 'Lyd'), test),
    h('div', { class: 'segmented', role: 'group', 'aria-label': 'Lyd' }, buttons),
    text, reminder);
}

async function moreSheet(timer) {
  const choice = await sheet({
    title: timer.name,
    actions: [
      { label: 'Rediger', value: 'edit' },
      { label: 'Lag en kopi', value: 'copy' },
      { label: 'Slett', value: 'delete', kind: 'danger' },
    ],
  });
  if (choice === 'edit') openEditor(`${timer.id}~rediger`);
  if (choice === 'copy') copyTimer(timer);
  if (choice === 'delete') {
    const before = getTimers();
    deleteTimer(timer.id);
    go('#timer');
    toast(`${timer.name} er slettet`, {
      label: 'Angre',
      onclick: () => {
        before.forEach((t) => { deleteTimer(t.id); saveTimer(t); }); // samme rekkefølge som før
        go('#timer');
      },
    });
  }
}

// ---------- Økta kjører ----------

function where(phase, timer) {
  const w = wordsFor(timer);
  const { skipped = 0 } = timer;
  const series = phase.cycle && phase.cycles + skipped > 1 && `${w.series} ${phase.cycle + skipped} av ${phase.cycles + skipped}`;
  return [phase.set && `${w.set} ${phase.set} av ${phase.sets}`, phase.set && series].filter(Boolean).join(' · ');
}

function runView(root) {
  const { phases, timer } = run.plan;
  const el = {
    left: h('span', { class: 'num' }),
    name: h('p', { class: 'run-name', role: 'status' }),
    count: h('p', { class: 'run-count num', role: 'timer' }),
    where: h('p', { class: 'run-where' }),
    notice: h('p', { class: 'run-next run-notice', role: 'status' }),
    next: h('p', { class: 'run-next' }),
    line: timeline(timer),
    toggle: h('button', { type: 'button', class: 'run-toggle', onclick: () => (run.status === 'paused' ? run.resume() : run.pause()) }),
  };
  const marks = [...el.line.children];
  const screen = h('div', { class: 'run' },
    h('div', { class: 'run-top' },
      h('button', { type: 'button', class: 'run-stop', onclick: askStop }, 'Avslutt'),
      h('p', { class: 'run-left' }, el.left, ' igjen')),
    el.line,
    h('div', { class: 'run-main' }, el.name, el.count, el.where),
    h('div', { class: 'run-foot' }, el.notice, el.next,
      h('div', { class: 'run-controls' },
        h('button', { type: 'button', 'aria-label': 'Forrige', onclick: () => run.prev() }, icon('skipPrev')),
        el.toggle,
        h('button', { type: 'button', 'aria-label': 'Neste', onclick: () => run.next() }, icon('skipNext')))));
  root.append(screen);
  document.body.classList.add('immersive');

  const themes = [...document.querySelectorAll('meta[name="theme-color"]')].map((meta) => [meta, meta.content]);
  let frame;
  let shown = '';

  const update = () => {
    if (run.status === 'finished') { go(location.hash); return; }
    if (!run.active) return;
    const { index, phase } = run.position();
    const following = phases[index + 1];
    const paused = run.status === 'paused';
    screen.dataset.kind = phase.kind;
    screen.classList.toggle('is-paused', paused);
    el.name.textContent = phaseName(phase);
    el.name.classList.toggle('is-long', phaseName(phase).length > 14);
    el.where.textContent = where(phase, timer);
    el.next.textContent = pauseText() ?? (following ? `Neste: ${phaseName(following)}, ${secText(following.sec)}` : 'Siste del');
    el.toggle.replaceChildren(icon(paused ? 'play' : 'pause'));
    el.toggle.setAttribute('aria-label', paused ? 'Fortsett' : 'Pause');
    marks.forEach((m, i) => {
      const at = i - (index - (run.plan.lead ? 1 : 0));
      m.style.setProperty('--done', at < 0 ? 1 : 0);
    });
    const color = getComputedStyle(screen).getPropertyValue('--phase');
    themes.forEach(([meta]) => { meta.content = color; });
    draw();
  };

  const draw = () => {
    const { index, phase, count, left } = run.position();
    const text = count < 60 ? String(count) : clock(count);
    if (text !== shown) {
      shown = text;
      el.count.textContent = text;
      el.count.dataset.size = text.length;
    }
    el.left.textContent = clock(left);
    if (el.notice.textContent !== notice()) el.notice.textContent = notice();
    el.notice.hidden = !notice();
    marks[index - (run.plan.lead ? 1 : 0)]?.style.setProperty('--done', Math.max(0, (run.time() - phase.start) / phase.sec));
  };

  const loop = () => {
    run.tick();
    if (!run.active) return;
    draw();
    frame = requestAnimationFrame(loop);
  };

  const unsubscribe = run.subscribe(update);
  update();
  loop();
  return () => {
    unsubscribe();
    cancelAnimationFrame(frame);
    themes.forEach(([meta, content]) => { meta.content = content; });
  };
}

function pauseText() {
  if (run.interrupted) return 'Telefonen stoppet lyden. Trykk på startknappen for å fortsette.';
  if (run.status === 'paused') return 'Satt på pause';
  return null;
}

let hint = { text: '', until: 0 };
const hintFor = (sec, text) => { hint = { text, until: Date.now() + sec * 1000 }; };

/** Det hun må vite eller ordne på telefonen for at hun skal høre signalene. */
function notice() {
  if (run.failed) return `Lyden er begrenset: ${sleepy ? 'skru av autolås' : 'la skjermen stå på'}.`;
  if (Date.now() < hint.until) return hint.text;
  return sleepy && run.sound === 'mix' ? 'Skru av autolås mens du bruker denne.' : '';
}

async function askStop() {
  const { phase } = run.position();
  const cooling = phase.kind === 'cooldown';
  const { sets, setsTotal } = run.summary();
  let saveLabel = 'Avslutt og lagre';
  if (link) saveLabel = link.slots ? 'Huk av det som er gjort' : 'Avslutt og huk av i økta';
  const save = { label: saveLabel, value: 'save' };
  const choice = await sheet({
    title: 'Avslutte nå?',
    body: sets === setsTotal ? 'Alle intervallene er gjort.' : `${sets} av ${setsTotal} ${wordsFor(run.plan.timer).sets} er gjort.`,
    actions: [
      { label: 'Fortsett økta', value: null, kind: 'primary' },
      (cooling || sets > 0) && save,
      !cooling && { label: sets > 0 ? 'Avslutt uten å lagre' : 'Avslutt', value: 'drop', kind: 'danger' },
    ].filter(Boolean),
  });
  if (!run.active) return;
  if (choice === 'save') {
    register();
    run.stop();
  }
  if (choice === 'drop') leave();
}

// ---------- Ferdig ----------

let registered = null; // svaret fra record()

// Økta timeren ble startet fra, også om utkastet ikke var lagret ennå: { workoutId, draftId, name, slots?, marks? }
//   slots: settet hvert drag huker av, per runde, når timeren går gjennom en del av økta øvelse for øvelse (mageøkta)
//   marks: ellers intervalløvelsene i økta
let link = null;

function linkedSets(draft, fitted) {
  if (fitted) return { slots: fitted.slots };
  return { marks: draft.entries.filter((e) => getExercise(e.exerciseId).type === 'interval').map(({ exerciseId }) => ({ exerciseId, set: 0 })) };
}

/** Fører økta i dagboka og returnerer hva som skjedde, som tekst til henne. */
function record() {
  const { timer } = run.plan;
  const { sec, setsTotal } = run.summary();
  const failed = 'Økta ble ikke lagret. Frigjør plass på telefonen.';
  if (link?.slots) {
    const marks = run.doneSets().map(({ cycle, set }) => link.slots[cycle - 1][set - 1]);
    if (!marks.length) return 'Du hoppet over øvelsene, så ingenting er huket av.';
    const count = markDraftDone(link.workoutId, link.draftId, marks);
    if (!count) return 'Øvelsene er ikke med i økta lenger, så ingenting er huket av.';
    if (!lastSaveOk()) return failed;
    return count < setsTotal ? `${count} av ${setsTotal} øvelser er huket av i ${link.name}.` : `Huket av i ${link.name}.`;
  }
  const marks = link?.marks.map((m) => ({ ...m, timerName: timer.name })) ?? [];
  const inWorkout = markDraftDone(link?.workoutId, link?.draftId, marks);
  // Har økta ingen intervaller, eller er den forkastet, føres løpeturen for seg selv.
  if (!inWorkout) addIntervalSession({ timerId: timer.id, name: timer.name, sec, startedAt: run.startedAt });
  if (!lastSaveOk()) return failed;
  return inWorkout ? `Huket av i ${link.name}.` : 'Lagret i treningsdagboka.';
}

const register = () => { registered = record(); };
run.onfinish = () => { if (link?.slots || run.summary().mostlyDone) register(); };

function leave() {
  const target = link ? `#okt-${link.workoutId}` : '#timer';
  run.clear();
  go(target);
}

function finishView(root) {
  const { timer } = run.plan;
  const { sec, hard, sets, setsTotal } = run.summary();
  const note = h('p', { class: 'finish-note', role: 'status' }, registered ?? 'Du hoppet over mye, så økta er ikke lagret.');
  const late = h('button', {
    type: 'button',
    class: 'btn btn-block finish-late',
    onclick: () => { register(); note.textContent = registered; late.remove(); },
  }, 'Lagre likevel');
  const fact = (value, label) => h('div', {}, h('dt', {}, label), h('dd', { class: 'num' }, value));

  root.append(h('div', { class: 'run finish' },
    h('div', { class: 'run-main' },
      h('h1', {}, sets === setsTotal ? 'Godt jobbet' : 'Økta er avsluttet'),
      h('p', { class: 'run-count num', 'data-size': clock(sec).length }, clock(sec)),
      h('p', { class: 'run-where' }, timer.name)),
    h('dl', { class: 'finish-facts' },
      fact(`${sets} av ${setsTotal}`, wordsFor(timer).set === 'Drag' ? 'Drag' : 'Øvelser'),
      fact(clock(hard), 'Hardt arbeid')),
    note,
    h('div', { class: 'finish-actions' },
      !registered && late,
      h('button', { type: 'button', class: 'btn btn-block finish-done', onclick: leave }, link ? `Tilbake til ${link.name}` : 'Ferdig'))));
  document.body.classList.add('immersive');
  return () => { if (run.status === 'finished') run.clear(); };
}

// ---------- Skjermlås og låst skjerm ----------

let wakeLock = null;
let sleepy = false; // telefonen nekter å holde skjermen på, som Hjem-skjerm-apper før iOS 18.4
async function keepAwake() {
  if (run.status !== 'running') {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  } else if (!document.hidden && (!wakeLock || wakeLock.released)) {
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (run.status === 'running' && (!wakeLock || wakeLock.released)) wakeLock = lock; else lock.release();
      sleepy = false;
    } catch { sleepy = true; }
  }
}

function lockScreen() {
  const media = navigator.mediaSession;
  if (!media) return;
  // Med musikk hører knappene på låst skjerm til musikkappen.
  const on = run.active && run.sound === 'always' && !run.failed;
  const handlers = { play: () => run.resume(), pause: () => run.pause(), nexttrack: () => run.next(), previoustrack: () => run.prev() };
  for (const [action, fn] of Object.entries(handlers)) media.setActionHandler(action, on ? fn : null);
  media.playbackState = on ? run.status.replace('running', 'playing') : 'none';
  if (!on) { media.metadata = null; return; }
  const { phase } = run.position();
  media.metadata = new MediaMetadata({
    title: [phaseName(phase), where(phase, run.plan.timer)].filter(Boolean).join(' · '),
    artist: run.plan.timer.name,
    artwork: [{ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }],
  });
  media.setPositionState?.({ duration: run.plan.end, position: run.time(), playbackRate: 1 });
}

run.subscribe(keepAwake);
run.subscribe(lockScreen);

// iOS stopper signalene oppå musikken når skjermen låses. Si fra hvis noen gikk tapt.
let leftAt = null;
document.addEventListener('visibilitychange', () => {
  keepAwake();
  run.tick();
  if (run.status !== 'running' || (run.sound === 'always' && !run.failed)) { leftAt = null; return; }
  const now = run.time();
  if (document.hidden) { leftAt = now; return; }
  if (leftAt !== null && cueList(run.plan).some((c) => c.at > leftAt && c.at < now)) hintFor(8, 'Signalene var stille mens skjermen var av.');
  leftAt = null;
});

// Sveiper hun seg bort fra økta, ligger den som en stripe over menyen på de andre sidene.
const stripName = h('span', {});
const stripCount = h('span', { class: 'num' });
const strip = h('a', { class: 'run-strip', href: '#timer', hidden: true }, stripName, stripCount);
document.body.append(strip);
const drawStrip = () => {
  strip.hidden = !run.active || /^#timer/.test(location.hash);
  if (strip.hidden) return;
  const { phase, count: left } = run.position();
  strip.dataset.kind = phase.kind;
  stripName.textContent = phaseName(phase);
  stripCount.textContent = run.status === 'paused' ? 'Satt på pause' : clock(left);
};
setInterval(drawStrip, 250);
addEventListener('hashchange', drawStrip);

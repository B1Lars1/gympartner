// Intervaller: liste, klarskjerm, økta som kjører, og oppsummering.

import { PRESETS, totalSec } from '../data/presets.js';
import { WORKOUTS, exercisesOf, getWorkout } from '../data/program.js';
import {
  addIntervalSession, deleteTimer, getSettings, getTimer, getTimers, markDraftDone, saveTimer, setSettings,
} from '../store.js';
import { playDemo } from '../timer/audio.js';
import { copyTimer, editorView, openEditor, timeline } from '../timer/editor.js';
import { describe, phaseName, run, secText, wordsFor } from '../timer/engine.js';
import { clock, h, icon, sheet, toast } from '../ui.js';

/** Går til en side, eller tegner den på nytt hvis vi alt er der. */
function go(hash) {
  if (location.hash === hash) dispatchEvent(new HashChangeEvent('hashchange'));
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
  return readyView(root, timer, getWorkout(extra));
}

// ---------- Liste ----------

const fromWorkouts = new Set(WORKOUTS.flatMap((w) => [...w.parts, ...exercisesOf(w)]).map((x) => x.timerId));

function listView(root) {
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

const SOUNDS = {
  always: ['Alltid', 'Høres også på lydløs og med låst skjerm. Stopper musikk fra andre apper.'],
  mix: ['Med musikk', 'Spiller oppå musikken din. Lydløs må være av og skjermen på.'],
  off: ['Uten lyd', 'Ingen signaler, bare visning. Skjermen må være på.'],
};

function readyView(root, timer, workout) {
  root.append(
    h('div', { class: 'timer-bar' },
      h('a', { class: 'timer-back', href: workout ? `#${workout.id}` : '#timer' }, icon('back'), workout ? workout.name : 'Intervaller'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'Flere valg', onclick: () => moreSheet(timer) }, icon('more'))),
    h('header', { class: 'page-head ready-head' },
      h('h1', {}, timer.name),
      h('p', { class: 'ready-total num' }, clock(totalSec(timer)))),
    timeline(timer),
    soundPicker(),
    h('ul', { class: 'ready-parts' }, parts(timer)),
    h('div', { class: 'ready-start' }, h('button', {
      type: 'button',
      class: 'btn btn-primary btn-block',
      onclick: () => {
        stopDemo();
        registered = false;
        run.start(timer, { sound: getSettings().sound, workoutId: workout?.id });
        go(location.hash);
      },
    }, 'Start')),
  );
  return stopDemo;
}

function parts(timer) {
  const w = wordsFor(timer);
  const row = (kind, name, text, sec) => sec > 0 && h('li', { 'data-kind': kind },
    h('span', { class: 'part-name' }, name),
    h('span', { class: 'part-sec num' }, clock(sec)),
    text && h('span', { class: 'part-text' }, text));
  const pace = (c) => `${c.sets} × ${secText(c.high)} hardt${c.low ? `, ${secText(c.low)} rolig` : ''}`;
  return [
    row('warmup', 'Oppvarming', null, timer.warmup),
    timer.cycles.map((c, i) => row('high', timer.cycles.length > 1 ? `${w.series} ${i + 1}` : 'Intervaller',
      c.labels ? `${secText(c.high)} hver: ${c.labels.filter(Boolean).join(', ')}` : pace(c), c.sets * (c.high + c.low))),
    timer.cycles.length > 1 && row('rest', w.between, null, timer.rest),
    row('cooldown', 'Nedtrapping', null, timer.cooldown),
  ];
}

let endDemo = null;
const stopDemo = () => endDemo?.();

function soundPicker() {
  const text = h('p', { class: 'sound-text' });
  const test = h('button', { type: 'button', class: 'btn btn-plain sound-test' });
  const label = () => { test.replaceChildren(icon(endDemo ? 'pause' : 'sound'), endDemo ? 'Stopp' : 'Test lyd'); };
  test.addEventListener('click', () => {
    if (endDemo) { stopDemo(); return; }
    endDemo = playDemo(getSettings().sound, () => { endDemo = null; label(); });
    label();
  });
  const buttons = Object.entries(SOUNDS).map(([id, [name]]) => h('button', {
    type: 'button',
    onclick: () => { stopDemo(); setSettings({ sound: id }); show(id); },
    'data-sound': id,
  }, name));
  const show = (id) => {
    buttons.forEach((b) => b.setAttribute('aria-pressed', b.dataset.sound === id));
    text.textContent = SOUNDS[id][1];
    test.hidden = id === 'off';
  };
  label();
  show(getSettings().sound);
  return h('section', { class: 'sound' },
    h('div', { class: 'sound-head' }, h('h2', {}, 'Lyd'), test),
    h('div', { class: 'segmented', role: 'group', 'aria-label': 'Lyd' }, buttons),
    text);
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
  const series = phase.cycle && phase.cycles > 1 && `${w.series} ${phase.cycle} av ${phase.cycles}`;
  return [phase.set && `${w.set} ${phase.set} av ${phase.sets}`, phase.set && series].filter(Boolean).join(' · ');
}

function runView(root) {
  const { phases, timer } = run.plan;
  const el = {
    left: h('span', { class: 'num' }),
    name: h('p', { class: 'run-name', role: 'status' }),
    count: h('p', { class: 'run-count num', role: 'timer' }),
    where: h('p', { class: 'run-where' }),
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
    h('div', { class: 'run-foot' }, el.next,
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
  if (run.interrupted) return 'Telefonen stoppet lyden. Trykk på play for å fortsette.';
  if (run.status === 'paused') return 'Satt på pause';
  if (run.failed) return 'Lyden er begrenset: la skjermen stå på og skru av lydløs.';
  return null;
}

async function askStop() {
  const { phase } = run.position();
  const cooling = phase.kind === 'cooldown';
  const { sets, setsTotal } = run.summary();
  const save = { label: run.workoutId ? 'Avslutt og huk av i økta' : 'Avslutt og lagre', value: 'save' };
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

let registered = false;

/** Øvelsene timeren dekker i økta den ble startet fra. */
function coveredExercises() {
  const workout = getWorkout(run.workoutId);
  if (!workout) return [];
  const part = workout.parts.find((p) => p.timerId === run.plan.timer.id);
  return part ? part.exercises : exercisesOf(workout).filter((e) => e.type === 'interval');
}

function register() {
  const { timer } = run.plan;
  const exercises = coveredExercises();
  exercises.forEach((e) => markDraftDone(run.workoutId, e.id));
  if (!exercises.length) {
    addIntervalSession({ timerId: timer.id, name: timer.name, sec: run.summary().sec, startedAt: run.startedAt });
  }
  registered = true;
}

run.onfinish = () => { if (run.summary().mostlyDone) register(); };

function leave() {
  const target = run.workoutId ? `#${run.workoutId}` : '#timer';
  run.clear();
  go(target);
}

function finishView(root) {
  const { timer } = run.plan;
  const workout = getWorkout(run.workoutId);
  const { sec, hard, sets, setsTotal } = run.summary();
  const saved = () => {
    if (!registered) return 'Du hoppet over mye, så økta er ikke lagret.';
    return coveredExercises().length ? `Huket av i ${workout.name.toLowerCase()}.` : 'Lagret i treningsdagboka.';
  };
  const note = h('p', { class: 'finish-note', role: 'status' }, saved());
  const late = h('button', {
    type: 'button',
    class: 'btn btn-block finish-late',
    onclick: () => { register(); note.textContent = saved(); late.remove(); },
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
      h('button', { type: 'button', class: 'btn btn-block finish-done', onclick: leave }, workout ? `Tilbake til ${workout.name.toLowerCase()}` : 'Ferdig'))));
  document.body.classList.add('immersive');
  return () => { if (run.status === 'finished') run.clear(); };
}

// ---------- Skjermlås og låst skjerm ----------

let wakeLock = null;
async function keepAwake() {
  if (run.status !== 'running') {
    wakeLock?.release().catch(() => {});
    wakeLock = null;
  } else if (!document.hidden && (!wakeLock || wakeLock.released)) {
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (run.status === 'running' && (!wakeLock || wakeLock.released)) wakeLock = lock; else lock.release();
    } catch { /* eldre iOS eller strømsparing */ }
  }
}

function lockScreen() {
  const media = navigator.mediaSession;
  if (!media) return;
  const on = run.active && run.sound === 'always';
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
document.addEventListener('visibilitychange', () => { keepAwake(); run.tick(); });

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

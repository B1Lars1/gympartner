// Statistikk: antall økter, fremgang per øvelse, historikk og sikkerhetskopi.

import {
  checkBackup, exportData, getExercise, getSessions, getSettings, getWorkout, getWorkouts, importData, isLogged, mondayOf, setSettings,
} from '../store.js';
import { GROUPS, LIBRARY } from '../data/exercises.js';
import { cameFrom, h, icon, sheet, toast, num, clock, dateShort, duration, setText, timesLifted, upper } from '../ui.js';
import { pace, runText, speed, speedText } from '../pace.js';
import { PER_WEEK, addDays, weekNumber, weekView } from '../week.js';

const HISTORY_STEP = 10;

// ---------- Beregninger ----------

const weekKey = (date) => mondayOf(date).getTime();

/** [{ start, count }] for de siste n ukene, eldste først. */
export function weeklyCounts(sessions, now = new Date(), n = 12) {
  const counts = new Map();
  for (const s of sessions) counts.set(weekKey(s.startedAt), (counts.get(weekKey(s.startedAt)) ?? 0) + 1);
  return Array.from({ length: n }, (_, i) => {
    const start = addDays(mondayOf(now), -7 * (n - 1 - i));
    return { start, count: counts.get(start.getTime()) ?? 0 };
  });
}

export function countSummary(sessions, now = new Date()) {
  const weeks = new Map();
  let month = 0;
  for (const s of sessions) {
    const d = new Date(s.startedAt);
    weeks.set(weekKey(d), (weeks.get(weekKey(d)) ?? 0) + 1);
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) month += 1;
  }
  return { total: sessions.length, month, reached: [...weeks.values()].filter((n) => n >= PER_WEEK).length };
}

/** Øktmalen heter det den heter nå. Er den slettet, gjelder navnet fra sist hun tok økta. sessions: nyeste først. */
const workoutName = (id, sessions) => getWorkout(id)?.name ?? sessions.find((s) => s.workoutId === id)?.name ?? 'Økt';

/** I samme rekkefølge som malene, så slettede økter, så intervaller kjørt alene og løpeturer til slutt. */
function inOrder(ids) {
  const order = getWorkouts().map((w) => w.id);
  const place = (id) => (order.includes(id) ? order.indexOf(id) : order.length + 1 + ['interval', 'run'].indexOf(id));
  return [...ids].sort((a, b) => place(a) - place(b));
}

/** Hvor mange hun har tatt av hver økt: [{ id, name, count }] */
export function countKinds(sessions) {
  const counts = new Map();
  for (const s of sessions) counts.set(s.workoutId, (counts.get(s.workoutId) ?? 0) + 1);
  return inOrder(counts.keys()).map((id) => ({ id, name: workoutName(id, sessions), count: counts.get(id) }));
}

const volume = (exerciseId, sets) => sets.reduce((sum, s) => sum + (s.kg ?? 0) * (s.reps ?? 0), 0) * timesLifted(getExercise(exerciseId));

/** Øvelsene hun har ført tall på, også egne og slettede, etter muskelgruppe. */
export function loggedExercises(sessions) {
  const ids = new Set(sessions.flatMap((s) => s.entries.map((e) => e.exerciseId)));
  const place = (ex) => GROUPS.indexOf(ex.group) * 1000 + (LIBRARY.findIndex((x) => x.id === ex.id) + 1 || 999);
  return [...ids].map(getExercise).filter(isLogged).sort((a, b) => place(a) - place(b));
}

/** Registreringene av en øvelse per økt, eldste først: { okt1: [{ sessionId, workoutId, startedAt, sets }] } */
export function entriesByWorkout(sessions, exerciseId) {
  const out = {};
  for (const s of [...sessions].sort((a, b) => a.startedAt.localeCompare(b.startedAt))) {
    const sets = s.entries.find((e) => e.exerciseId === exerciseId)?.sets;
    if (!sets?.some((x) => x.kg > 0 || x.reps > 0 || x.sec > 0)) continue;
    (out[s.workoutId] ??= []).push({ sessionId: s.id, workoutId: s.workoutId, startedAt: s.startedAt, sets });
  }
  return out;
}

/** Hvilke mål øvelsen har: tid, kg (og totalt løftet) eller bare reps. */
export function measuresFor(exercise, entries) {
  if (exercise.type === 'time') return ['sec'];
  return entries.some((e) => e.sets.some((s) => s.kg > 0)) ? ['kg', 'volume'] : ['reps'];
}

/** Ett punkt per økt. Økter uten vekt utelates fra kg-målene. */
export function pointsFor(exerciseId, entries, measure) {
  const best = (sets, key) => Math.max(0, ...sets.map((s) => s[key] ?? 0));
  return entries
    .map((e) => ({ ...e, value: measure === 'volume' ? volume(exerciseId, e.sets) : best(e.sets, measure) }))
    .filter((p) => p.value > 0);
}

/** Økta med mest data først, ved likt den hun tok sist. */
export const workoutsByData = (byWorkout) => Object.keys(byWorkout)
  .sort((a, b) => byWorkout[b].length - byWorkout[a].length || byWorkout[b].at(-1).startedAt.localeCompare(byWorkout[a].at(-1).startedAt));

export function sessionTotals(session) {
  let sets = 0;
  let kg = 0;
  for (const e of session.entries) {
    if (!isLogged(getExercise(e.exerciseId))) continue;
    sets += e.sets.length;
    kg += volume(e.exerciseId, e.sets);
  }
  return { sets, kg };
}

/** Linja under økta i historikken: «Intervaller · 6 sett · 2 153 kg løftet». */
export function sessionSummary(session) {
  if (session.run) return runText(session.run);
  const done = session.entries.filter((e) => e.sets.some((s) => s.done))
    .map((e) => ({ ...getExercise(e.exerciseId), timerName: e.timerName }));
  const { sets, kg } = sessionTotals(session);
  const parts = [
    ...done.filter((x) => x.type === 'interval').map((x) => x.timerName ?? 'Intervaller'),
    sets > 0 && `${num(sets)} sett`,
    kg > 0 && `${num(Math.round(kg))} kg løftet`,
  ].filter(Boolean);
  // Bare oppvarming eller tøying: da nevnes det hun faktisk gjorde.
  return (parts.length ? parts : done.map((x) => x.name)).join(' · ') || 'Ingen øvelser ført';
}

/** Løpeturene, eldste først, med fart i km/t og én desimal: [{ sessionId, startedAt, run, value }] */
export const runPoints = (sessions, measure) => sessions.filter((s) => s.run)
  .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
  .map((s) => ({ sessionId: s.id, startedAt: s.startedAt, run: s.run, value: measure === 'km' ? s.run.km : Math.round(speed(s.run) * 10) / 10 }));

export function runSummary(sessions, now = new Date()) {
  const runs = runPoints(sessions, 'km');
  const round = (km) => Math.round(km * 10) / 10;
  const sum = (list) => round(list.reduce((total, p) => total + p.value, 0));
  const inMonth = (p) => { const d = new Date(p.startedAt); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); };
  return { total: sum(runs), month: sum(runs.filter(inMonth)), longest: round(Math.max(0, ...runs.map((p) => p.value))) };
}

const difference = (points) => Math.round((points.at(-1).value - points[0].value) * 100) / 100;

/** Høyst tre runde akseverdier som dekker [min, max]. */
export function niceTicks(min, max) {
  if (min === max) { const pad = Math.max(1, Math.abs(max) * 0.1); min -= pad; max += pad; }
  for (let pow = 10 ** Math.floor(Math.log10((max - min) / 2)); ; pow *= 10) {
    for (const m of [1, 2, 2.5, 5]) {
      const step = m * pow;
      const from = Math.max(0, Math.floor(min / step) * step);
      const count = Math.ceil((max - from) / step) + 1;
      if (step >= 1 && count <= 3) return Array.from({ length: count }, (_, i) => from + i * step);
    }
  }
}

// ---------- Tekst ----------

const dayMonth = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long' });
const dayMonthYear = new Intl.DateTimeFormat('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' });
const weekdayLong = new Intl.DateTimeFormat('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });
const weekdayShort = new Intl.DateTimeFormat('nb-NO', { weekday: 'short' });
const monthLong = new Intl.DateTimeFormat('nb-NO', { month: 'long' });
const monthYear = new Intl.DateTimeFormat('nb-NO', { month: 'long', year: 'numeric' });

const isThisYear = (d) => new Date(d).getFullYear() === new Date().getFullYear();
const longDate = (d) => (isThisYear(d) ? dayMonth : dayMonthYear).format(new Date(d));
const plural = (n, one, many) => `${num(n)} ${n === 1 ? one : many}`;

const MEASURES = {
  kg: { label: 'Tyngste sett', unit: 'kg' },
  volume: { label: 'Totalt løftet', unit: 'kg' },
  reps: { label: 'Beste sett', unit: 'reps' },
  sec: { label: 'Lengste hold', unit: 'sek' },
  speed: { label: 'Snittfart', unit: 'km/t' },
  km: { label: 'Distanse', unit: 'km' },
};
const withUnit = (value, measure) => `${num(value)} ${MEASURES[measure].unit}`;
const perEach = (exercise, measure) => {
  if (measure === 'kg') return exercise.perHand ? ' per hånd' : '';
  return exercise.each && (measure === 'reps' || measure === 'sec') ? ` per ${exercise.each}` : '';
};

export function changeText(points, measure) {
  const diff = difference(points);
  const since = longDate(points[0].startedAt);
  if (diff === 0) return `Samme som ${since}`;
  return `${diff > 0 ? 'Opp' : 'Ned'} ${withUnit(Math.abs(diff), measure)} siden ${since}`;
}

// ---------- Grafikk ----------

function svg(tag, attrs, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs ?? {})) el.setAttribute(k, v);
  el.append(...children);
  return el;
}
const label = (x, y, text, anchor = 'middle', cls = '') => svg('text', { x, y, 'text-anchor': anchor, class: cls }, text);
const path = (points) => `M${points.map((p) => p.join(' ')).join('L')}`;

/** Graf som tegnes i beholderens bredde, og der man velger et punkt med finger eller piltaster. */
function chart(observer, { height, count, xOf, draw, summary, onselect }) {
  const box = h('div', { class: 'chart', tabindex: '0', role: 'group', 'aria-label': 'Graf. Bruk piltastene for å bla.' });
  let index = count - 1;
  box.paint = () => {
    const width = box.clientWidth;
    if (!width) return;
    const el = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': summary });
    draw(el, width, index);
    box.replaceChildren(el);
  };
  const select = (i) => {
    const next = Math.max(0, Math.min(count - 1, i));
    if (next === index) return;
    index = next;
    box.paint();
    onselect(index);
  };
  /** Flytter markeringen uten å melde fra. -1 er ingen. */
  box.mark = (i) => { index = i; box.paint(); };
  const pick = (e) => {
    const x = e.clientX - box.getBoundingClientRect().left;
    const dist = (i) => Math.abs(xOf(i, box.clientWidth) - x);
    let nearest = 0;
    for (let i = 1; i < count; i++) if (dist(i) < dist(nearest)) nearest = i;
    select(nearest);
  };
  // Velger ved trykk, eller når hun drar sidelengs. Ruller hun siden med fingeren på grafen, skal ingenting skje.
  let start;
  let dragging = false;
  box.addEventListener('pointerdown', (e) => { start = e; dragging = false; });
  box.addEventListener('pointermove', (e) => {
    if (!e.buttons || !start) return;
    const [dx, dy] = [Math.abs(e.clientX - start.clientX), Math.abs(e.clientY - start.clientY)];
    dragging ||= dx > 8 && dx > dy;
    if (dragging) pick(e);
  });
  box.addEventListener('pointercancel', () => { start = undefined; });
  box.addEventListener('click', pick);
  box.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    select(index + step);
  });
  box.style.height = `${height}px`;
  observer.observe(box);
  onselect(index);
  return box;
}

/** Søylene er kalenderuker. onpick(mandag) kalles når hun velger en. */
function weekChart(observer, sessions, onpick) {
  const weeks = weeklyCounts(sessions);
  const max = Math.max(PER_WEEK, ...weeks.map((w) => w.count));
  const H = 148, top = 22, base = H - 26, left = 28;
  const slot = (width) => (width - left) / weeks.length;
  const xOf = (i, width) => left + slot(width) * (i + 0.5);
  const yOf = (v) => base - (v / max) * (base - top);

  const box = chart(observer, {
    height: H,
    count: weeks.length,
    xOf,
    summary: `Økter per uke de siste 12 ukene, mandag til søndag, eldste først: ${weeks.map((w) => w.count).join(', ')}.`,
    onselect: (i) => onpick(weeks[i].start),
    draw(el, width, index) {
      const bar = Math.min(12, slot(width) - 8);
      el.append(
        svg('line', { x1: left, x2: width, y1: yOf(PER_WEEK), y2: yOf(PER_WEEK), class: 'plan' }),
        label(0, yOf(PER_WEEK) + 4, String(PER_WEEK), 'start'),
        label(0, H - 6, 'Uke', 'start'),
      );
      weeks.forEach((w, i) => {
        const x = xOf(i, width) - bar / 2;
        const y = w.count ? yOf(w.count) : base - 2;
        const r = Math.min(2, base - y);
        el.append(
          svg('path', {
            d: `M${x} ${base}V${y + r}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}V${base}z`,
            class: ['bar', !w.count && 'zero', i === index && 'chosen'].filter(Boolean).join(' '),
          }),
          label(xOf(i, width), H - 6, String(weekNumber(w.start)), 'middle', i === index ? 'chosen' : ''));
        if (i === index) el.append(label(xOf(i, width), y - 7, String(w.count), 'middle', 'value'));
      });
      el.append(svg('line', { x1: left, x2: width, y1: base, y2: base, class: 'grid' }));
    },
  });
  box.show = (monday) => box.mark(weeks.findIndex((w) => w.start.getTime() === monday.getTime()));
  return box;
}

function lineChart(observer, points, measure, summary) {
  const values = points.map((p) => p.value);
  const ticks = niceTicks(Math.min(...values), Math.max(...values));
  const lo = ticks[0], hi = ticks.at(-1);
  const H = 196, top = 24, base = H - 26;
  const left = 14 + Math.max(...ticks.map((t) => num(t).length)) * 7;
  const times = points.map((p) => Date.parse(p.startedAt));
  const t0 = times[0], span = times.at(-1) - t0 || 1;
  const xOf = (i, width) => left + 6 + ((times[i] - t0) / span) * (width - left - 12);
  const yOf = (v) => base - ((v - lo) / (hi - lo)) * (base - top);
  const last = points.length - 1;
  // Årstallet trengs bare på aksen når kurven går over nesten et år eller mer.
  const axisDate = (d) => (span > 300 * 864e5 ? `${dateShort(d)} ${String(new Date(d).getFullYear()).slice(2)}` : dateShort(d));
  const readout = h('div', { class: 'point-readout', 'aria-live': 'polite' });

  const box = chart(observer, {
    height: H,
    count: points.length,
    xOf,
    summary,
    onselect(i) {
      const p = points[i];
      readout.replaceChildren(
        h('div', {},
          h('p', { class: 'readout-date' }, upper(weekdayLong.format(new Date(p.startedAt))),
            measure === 'volume' && ` · ${withUnit(p.value, measure)}`),
          h('p', { class: 'readout-sets num' }, (p.run ? [runText(p.run)] : p.sets.map(setText)).map((text) => h('span', {}, text)))),
        h('a', { class: 'icon-btn', href: `#logg-${p.sessionId}`, 'aria-label': `Se økta ${longDate(p.startedAt)}` }, icon('next')),
      );
    },
    draw(el, width, index) {
      for (const t of ticks) {
        el.append(svg('line', { x1: left, x2: width, y1: yOf(t), y2: yOf(t), class: 'grid' }),
          label(0, yOf(t) + 4, num(t), 'start'));
      }
      const at = points.map((p, i) => [xOf(i, width), yOf(p.value)]);
      if (index !== last) el.append(svg('line', { x1: at[index][0], x2: at[index][0], y1: top - 8, y2: base, class: 'cursor' }));
      el.append(svg('path', { d: path(at), class: 'line' }));
      // Tette punkter blir til grøt: da vises bare endene og det valgte.
      const dense = at.some((p, i) => i && p[0] - at[i - 1][0] < 10);
      at.forEach(([x, y], i) => {
        if (dense && i && i !== last && i !== index) return;
        el.append(svg('circle', { cx: x, cy: y, r: i === index || i === last ? 4.5 : 3, class: i === last ? 'dot latest' : 'dot' }));
      });
      // Verdien ved første og siste punkt, på den siden linja ikke går.
      for (const [i, other, anchor] of [[0, 1, 'start'], [last, last - 1, 'end']]) {
        const [x, y] = at[i];
        const below = points[other].value > points[i].value && y + 22 < base;
        el.append(label(x + (i ? 4 : -4), below ? y + 20 : y - 11, num(points[i].value), anchor, 'value'));
      }
      el.append(label(left, H - 5, axisDate(points[0].startedAt), 'start'),
        label(width, H - 5, axisDate(points[last].startedAt), 'end'));
      if (width > 300 && span > 40 * 864e5) el.append(label((left + width) / 2, H - 5, axisDate((t0 + times[last]) / 2)));
    },
  });
  return [box, readout];
}

function sparkline(points) {
  const W = 52, H = 24;
  const values = points.map((p) => p.value);
  const lo = Math.min(...values), range = Math.max(...values) - lo;
  const t0 = Date.parse(points[0].startedAt);
  const span = Date.parse(points.at(-1).startedAt) - t0 || 1;
  const at = points.map((p) => [
    points.length > 1 ? 3 + ((Date.parse(p.startedAt) - t0) / span) * (W - 6) : W - 3,
    range ? H - 4 - ((p.value - lo) / range) * (H - 8) : H / 2,
  ]);
  return svg('svg', { width: W, height: H, viewBox: `0 0 ${W} ${H}`, class: 'spark', 'aria-hidden': 'true' },
    svg('path', { d: path(at), class: 'line' }),
    svg('circle', { cx: at.at(-1)[0], cy: at.at(-1)[1], r: 2.5, class: 'dot latest' }));
}

// ---------- Siden ----------

// Valgene huskes når hun går til en økt og tilbake igjen.
const defaults = { run: 'speed', exercise: null, workout: null, measure: 'kg', shown: HISTORY_STEP, scroll: 0 };
const view = { ...defaults };

const section = (title, sub, ...children) => h('section', { class: 'section' },
  h('div', { class: 'section-head' }, h('h2', {}, title), sub && h('p', {}, sub)), children);

const segmented = (name, options, current, onpick) => h('div', { class: 'segmented', role: 'group', 'aria-label': name },
  options.map(([value, text]) => h('button', {
    type: 'button', 'aria-pressed': String(value === current), onclick: () => onpick(value),
  }, text)));

function countSection(observer, sessions) {
  const c = countSummary(sessions);
  const kinds = countKinds(sessions);
  const fact = (value, text) => h('div', {}, h('dt', {}, text), h('dd', { class: 'num' }, num(value)));
  // Uka øverst og søylene under følger hverandre.
  const week = weekView({ navigable: true, onchange: (monday) => bars.show(monday) });
  const bars = weekChart(observer, sessions, (monday) => week.show(monday));
  return [
    week,
    h('section', { class: 'weeks', 'aria-label': 'Økter per uke' },
      h('h2', { class: 'chart-title' }, 'Økter per uke'),
      bars,
      h('p', { class: 'plan-key' }, h('span', { 'aria-hidden': 'true' }), `Målet: ${PER_WEEK} økter fra mandag til søndag`)),
    h('section', { class: 'totals', 'aria-label': 'Antall økter' },
      h('dl', { class: 'facts' },
        fact(c.total, 'Økter i alt'),
        fact(c.month, `I ${monthLong.format(new Date())}`),
        fact(c.reached, c.reached === 1 ? 'Uke i mål' : 'Uker i mål')),
      kinds.length > 1 && h('dl', { class: 'kinds' },
        kinds.map(({ name, count }) => h('div', {}, h('dt', {}, name), h('dd', { class: 'num' }, num(count)))))),
  ];
}

/** Alt som trengs for å vise én øvelse, med de ønskede valgene der de finnes. */
function seriesFor(exercise, byWorkout, workout, measure) {
  const workouts = workoutsByData(byWorkout);
  const chosen = workouts.includes(workout) ? workout : workouts[0];
  const entries = byWorkout[chosen];
  const measures = measuresFor(exercise, entries);
  const m = measures.includes(measure) ? measure : measures[0];
  return { workouts, workout: chosen, entries, measures, measure: m, points: pointsFor(exercise.id, entries, m) };
}

function progressSections(observer, sessions) {
  const all = loggedExercises(sessions)
    .map((exercise) => ({ exercise, byWorkout: entriesByWorkout(sessions, exercise.id) }))
    .filter((x) => workoutsByData(x.byWorkout).length);
  if (!all.length) return null;
  const amount = (x) => Object.values(x.byWorkout).flat().length;
  if (!all.some((x) => x.exercise.id === view.exercise)) {
    view.exercise = all.reduce((a, b) => (amount(b) > amount(a) ? b : a)).exercise.id;
  }

  const panel = h('div', { class: 'progress' });
  const list = h('ul', { class: 'rows overview' });

  const show = () => {
    // Fokus skal bli stående på samme knapp når innholdet tegnes på nytt.
    const focused = panel.contains(document.activeElement) ? document.activeElement.textContent : null;
    observer.forget(panel);
    const { exercise, byWorkout } = all.find((x) => x.exercise.id === view.exercise);
    const { workouts, workout, entries, measures, measure, points } = seriesFor(exercise, byWorkout, view.workout, view.measure);
    const now = points.at(-1);
    const { label: measureName, unit } = MEASURES[measure];

    const select = h('select', {
      id: 'stats-exercise',
      onchange: (e) => { choose(e.target.value); e.target.blur(); },
    }, GROUPS.map((group) => [group, all.filter((x) => x.exercise.group === group)]).filter(([, list]) => list.length)
      .map(([group, list]) => h('optgroup', { label: group }, list.map((x) => h('option', { value: x.exercise.id }, x.exercise.name)))));
    select.value = view.exercise;

    // h() dropper valg som ikke skal vises (false), det gjør ikke replaceChildren.
    panel.replaceChildren(h('div', {},
      h('label', { class: 'sr-only', for: 'stats-exercise' }, 'Øvelse'),
      h('div', { class: 'picker' }, select, icon('down')),
      workouts.length > 1 && segmented('Økt', inOrder(workouts).map((id) => [id, workoutName(id, sessions)]), workout,
        (id) => { view.workout = id; show(); }),
      measures.length > 1 && segmented('Mål', measures.map((m) => [m, MEASURES[m].label]), measure,
        (m) => { view.measure = m; show(); }),
      h('div', { class: 'headline' },
        h('p', { class: 'now' }, h('strong', { class: 'num' }, num(now.value)),
          ` ${unit}${perEach(exercise, measure)}`),
        h('p', { class: 'change' }, points.length > 1 ? changeText(points, measure) : `Første gang, ${longDate(now.startedAt)}`),
        h('p', { class: 'what' }, `${measureName}, sist ${longDate(now.startedAt)}`))));

    if (points.length > 1) {
      const summary = `${exercise.name}, ${measureName.toLowerCase()}: ${withUnit(now.value, measure)}. ${changeText(points, measure)}.`;
      panel.append(...lineChart(observer, points, measure, summary));
    } else {
      panel.append(h('div', { class: 'single' },
        h('p', { class: 'readout-sets num' }, now.sets.map((x) => h('span', {}, setText(x)))),
        h('p', {}, 'Kurven kommer når du har ført øvelsen en gang til.')));
    }
    const skipped = entries.length - points.length;
    if (skipped) panel.append(h('p', { class: 'note' }, `${plural(skipped, 'økt', 'økter')} uten vekt er ikke med i grafen.`));
    if (focused) [...panel.querySelectorAll('button')].find((b) => b.textContent === focused)?.focus();
  };

  const mark = () => list.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.id === view.exercise)));
  const choose = (id) => {
    Object.assign(view, { exercise: id, workout: null, measure: 'kg' });
    show();
    mark();
  };

  list.append(...all.map(({ exercise, byWorkout }) => {
    const { points, measure, workout, workouts } = seriesFor(exercise, byWorkout);
    const diff = difference(points);
    const delta = points.length < 2 ? 'Ny' : diff === 0 ? 'Likt' : `${diff > 0 ? '+' : '−'}${withUnit(Math.abs(diff), measure)}`;
    return h('li', {}, h('button', {
      type: 'button', class: 'row', 'data-id': exercise.id,
      onclick: () => {
        choose(exercise.id);
        const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
        panel.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
      },
    },
    h('span', { class: 'row-main' },
      h('span', { class: 'row-title' }, exercise.name),
      h('span', { class: 'row-sub num' }, `Nå ${withUnit(points.at(-1).value, measure)}${perEach(exercise, measure)}`,
        workouts.length > 1 && ` · ${workoutName(workout, sessions)}`)),
    sparkline(points),
    h('span', { class: diff ? 'row-delta num' : 'row-delta muted' }, delta)));
  }));

  show();
  mark();
  return [
    section('Fremgang', null, panel),
    all.length > 1 && section('Alle øvelser', 'Endring siden første gang', list),
  ];
}

function runSection(observer, sessions) {
  if (!sessions.some((s) => s.run)) return null;
  const c = runSummary(sessions);
  const fact = (value, text) => h('div', {}, h('dt', {}, text), h('dd', { class: 'num' }, num(value)));
  const panel = h('div', { class: 'progress' });
  const show = () => {
    const focused = panel.contains(document.activeElement);
    observer.forget(panel);
    const measure = view.run;
    const points = runPoints(sessions, measure);
    const now = points.at(-1);
    const { label: name, unit } = MEASURES[measure];
    panel.replaceChildren(h('div', {},
      segmented('Mål for løpeturene', ['speed', 'km'].map((m) => [m, MEASURES[m].label]), measure, (m) => { view.run = m; show(); }),
      h('div', { class: 'headline' },
        h('p', { class: 'now' }, h('strong', { class: 'num' }, measure === 'speed' ? speedText(now.run) : num(now.value)), ` ${unit}`),
        h('p', { class: 'change' }, points.length > 1 ? changeText(points, measure) : `Første tur, ${longDate(now.startedAt)}`),
        h('p', { class: 'what num' }, `${measure === 'speed' ? pace(now.run) : duration(now.run.sec)}, sist ${longDate(now.startedAt)}`))));
    if (points.length > 1) panel.append(...lineChart(observer, points, measure, `Løpeturer, ${name.toLowerCase()}: ${withUnit(now.value, measure)}. ${changeText(points, measure)}.`));
    else panel.append(h('div', { class: 'single' }, h('p', {}, 'Kurven kommer når du har ført en løpetur til.')));
    if (focused) panel.querySelector('[aria-pressed="true"]').focus();
  };
  show();
  return section('Løping ute', null, panel, h('dl', { class: 'facts run-facts' },
    fact(c.total, 'Kilometer i alt'), fact(c.month, `Kilometer i ${monthLong.format(new Date())}`), fact(c.longest, 'Lengste tur')));
}

function historySection(sessions) {
  const body = h('div', {});
  const row = (s) => {
    const d = new Date(s.startedAt);
    const interval = s.workoutId === 'interval';
    const name = interval ? s.title : s.name;
    const meta = interval ? `Intervaller, ${clock(s.timer?.sec ?? 0)}` : sessionSummary(s);
    return h('li', {}, h('a', { class: 'row', href: `#logg-${s.id}` },
      h('span', { class: 'day' }, h('strong', { class: 'num' }, String(d.getDate())), h('span', {}, weekdayShort.format(d).replace('.', ''))),
      h('span', { class: 'row-main' }, h('span', { class: 'row-title' }, name), h('span', { class: 'row-sub num' }, meta)),
      icon('next')));
  };
  const draw = () => {
    const months = new Map();
    for (const s of sessions.slice(0, view.shown)) {
      const month = upper(monthYear.format(new Date(s.startedAt)));
      if (!months.has(month)) months.set(month, []);
      months.get(month).push(s);
    }
    body.replaceChildren(...[...months].flatMap(([month, list]) => [
      h('h3', { class: 'month' }, month),
      h('ul', { class: 'rows' }, list.map(row)),
    ]));
    if (sessions.length > view.shown) {
      body.append(h('button', {
        type: 'button', class: 'btn btn-plain btn-block more',
        onclick: () => {
          const next = view.shown;
          view.shown += HISTORY_STEP;
          draw();
          body.querySelectorAll('a.row')[next]?.focus({ preventScroll: true });
        },
      }, 'Vis flere'));
    }
  };
  draw();
  return section('Historikk', null, body);
}

// ---------- Sikkerhetskopi ----------

const pad = (n) => String(n).padStart(2, '0');
export const backupName = (d = new Date()) => `gympartner-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;

/** Deler filen, eller laster den ned. false hvis hun avbrøt. */
async function saveBackup() {
  const file = new File([exportData()], backupName(), { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  return true;
}

function backupSection(hasData, rerender) {
  const status = h('p', { class: 'last-backup' });
  const setStatus = () => {
    const { lastBackup } = getSettings();
    status.textContent = lastBackup ? `Sist lagret ${longDate(lastBackup)}` : 'Ikke lagret ennå';
  };
  setStatus();

  const input = h('input', {
    type: 'file', accept: '.json,application/json', hidden: true,
    onchange: async () => {
      const file = input.files[0];
      if (!file) return;
      const text = await file.text();
      input.value = '';
      const refuse = (err) => sheet({ title: 'Kunne ikke hente inn', body: err.message, actions: [{ label: 'Lukk' }] });
      try { checkBackup(text); } catch (err) { refuse(err); return; }
      const ok = await sheet({
        title: 'Erstatte alt på telefonen?',
        body: 'Alt som ligger i Gympartner nå blir byttet ut med innholdet i sikkerhetskopien.',
        actions: [{ label: 'Erstatt', value: true, kind: 'danger' }, { label: 'Avbryt', kind: 'plain' }],
      });
      if (!ok) return;
      try {
        const n = importData(text);
        Object.assign(view, defaults);
        rerender();
        toast(`Hentet inn ${plural(n, 'økt', 'økter')}`);
      } catch (err) {
        refuse(err);
      }
    },
  });

  return section('Sikkerhetskopi', hasData
    ? 'Alt ligger bare på denne telefonen. Lagre en kopi nå og da, for eksempel i Filer.'
    : 'Har du en kopi fra en annen telefon, kan du hente den inn her.',
  h('div', { class: 'backup' },
    hasData && h('button', {
      type: 'button', class: 'btn btn-block btn-outline',
      onclick: async () => {
        if (!await saveBackup()) return;
        setSettings({ lastBackup: new Date().toISOString() });
        setStatus();
        toast('Sikkerhetskopien er lagret');
      },
    }, icon('save'), 'Lagre sikkerhetskopi'),
    h('button', { type: 'button', class: 'btn btn-block btn-plain', onclick: () => input.click() }, 'Hent inn sikkerhetskopi'),
    input,
    hasData && status));
}

export function statsPage(root) {
  const boxes = new Set();
  const resize = new ResizeObserver((entries) => entries.forEach((e) => e.target.paint()));
  const observer = {
    observe(box) { boxes.add(box); resize.observe(box); },
    forget(parent) {
      for (const box of boxes) if (parent.contains(box)) { resize.unobserve(box); boxes.delete(box); }
    },
  };

  const render = () => {
    resize.disconnect();
    boxes.clear();
    const sessions = getSessions();
    root.replaceChildren(h('div', { class: 'stats' },
      h('header', { class: 'page-head' }, h('h1', {}, 'Statistikk')),
      sessions.length
        ? [countSection(observer, sessions), runSection(observer, sessions), progressSections(observer, sessions), historySection(sessions)]
        : h('div', { class: 'empty' },
          icon('chart'),
          h('h2', {}, 'Her kommer fremgangen din'),
          h('p', {}, 'Fullfør din første økt, så ser du antall økter, hvor mye du løfter og alt du har gjort.'),
          h('a', { class: 'btn btn-primary btn-block', href: '#ny' }, 'Ny økt')),
      backupSection(sessions.length > 0, render),
    ));
  };
  render();
  // Åpnes appen igjen en annen dag, skal «denne uka» være riktig uke.
  let day = new Date().toDateString();
  const wake = () => {
    if (new Date().toDateString() === day) return;
    day = new Date().toDateString();
    render();
  };
  document.addEventListener('visibilitychange', wake);
  // app.js ruller til toppen etter at siden er tegnet, så plassen hentes tilbake like før neste bilde.
  if (cameFrom().startsWith('logg-')) requestAnimationFrame(() => window.scrollTo(0, view.scroll));
  return () => {
    view.scroll = window.scrollY;
    document.removeEventListener('visibilitychange', wake);
    resize.disconnect();
  };
}

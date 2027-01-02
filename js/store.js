// All lagring. Dataene ligger kun på telefonen (localStorage), aldri på en server.
//
// Utkast (økta hun holder på med): { id, workoutId, name, title, footnote?, startedAt, note, parts, entries }
//   parts:   delene fra øktmalen, uten items
//   entries: [{ exerciseId, part, sets: [{ kg, reps, sec, done }], reps?, sec?, detail?, tip?, timerId?, timerName? }]
//            part er indeksen i parts, reps og sec er planen [fra, til], kg er null ved egenvekt.
//            Et utkast er selvstendig: endrer hun det, endres ikke øktmalen, og omvendt.
//            Samme øvelse finnes høyst én gang i en økt.
//   date («2026-12-30») finnes når hun fører en økt i ettertid. Da ligger utkastet under nøkkelen «okt1@2026-12-30»,
//   så det ikke blandes med økta hun holder på med i dag. Ellers er nøkkelen bare workoutId.
// Session (fullført): { id, workoutId, name, title, startedAt, endedAt, note, entries: [{ exerciseId, sets, timerName?, detail? }], timer? }
//   timerName er intervallprogrammet hun kjørte, og detail er hva hun gjorde som oppvarming eller tøying. timer { id, name, sec } finnes når workoutId er 'interval' (kjørt alene).
//   run { km, sec } finnes når workoutId er 'run': løpetur ute, uten entries.

import { LIBRARY } from './data/exercises.js';
import { PRESETS } from './data/presets.js';
import { FREE_WORKOUT, WORKOUTS } from './data/program.js';
import { isoDay, noon } from './ui.js';

const KEY = 'gympartner.v1'; // nøkkelen er uendret selv om formatet er nyere
const RESCUE_KEY = 'gympartner.berget';
const VERSION = 5;
const VERSIONS = [1, 2, 3, 4, VERSION]; // dem vi kan lese
const listeners = new Set();
const empty = () => ({
  version: VERSION,
  sessions: [],
  drafts: {},
  runs: {}, // løpeturer hun holder på å skrive inn, per dag: { date, km, h, m, s, note }, alt som tekst
  workouts: null, // null = WORKOUTS uendret
  exercises: [], // øvelser hun har laget selv
  timers: null, // null = PRESETS uendret
  settings: { sound: 'mix', theme: 'auto', lastBackup: null }, // theme: se theme.js
});

const clone = (x) => structuredClone(x);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

let state; // leses inn nederst, når alt under er definert

function load() {
  try {
    const text = localStorage.getItem(KEY);
    try {
      const raw = JSON.parse(text);
      if (VERSIONS.includes(raw?.version)) return normalize(raw);
    } catch { /* ødelagt */ }
    // Første lagring overskriver det vi ikke kunne lese, så ta vare på det først.
    if (text && !localStorage.getItem(RESCUE_KEY)) localStorage.setItem(RESCUE_KEY, text);
  } catch { /* utilgjengelig lagring: start tomt */ }
  return empty();
}

function normalize(raw) {
  const base = empty();
  let data = raw;
  if (data.version === 1) data = fromV1(data);
  if (data.version === 2) data = fromV2(data);
  if (data.version === 3) data = fromV3(data);
  if (data.version === 4) data = fromV4(data);
  return { ...base, ...data, settings: { ...base.settings, ...data.settings } };
}

/** Versjon 1 hadde faste økter, egne id-er for oppvarming og intervaller per økt, og kunne kjøre intervaller uten lyd. */
function fromV1(raw) {
  const ids = {
    'oppvarming-bein': 'oppvarming', 'oppvarming-overkropp': 'oppvarming', 'oppvarming-gange': 'oppvarming',
    'intervall-mandag': 'intervaller', 'intervall-fredag': 'intervaller',
  };
  const titles = { okt1: 'Bein, rygg og intervaller', okt2: 'Overkropp, kjerne og mage', okt3: 'Intervaller og styrke på slutten' };
  const names = { okt1: 'Økt 1', okt2: 'Økt 2', okt3: 'Økt 3', interval: 'Intervaller' };
  const rename = (entries) => entries.map((e) => ({ ...e, exerciseId: ids[e.exerciseId] ?? e.exerciseId }));
  const sessions = raw.sessions.map((s) => ({
    ...s, name: names[s.workoutId] ?? 'Økt', title: titles[s.workoutId] ?? s.timer?.name ?? 'Økt', entries: rename(s.entries),
  }));
  const drafts = {};
  for (const old of Object.values(raw.drafts ?? {})) {
    const workout = WORKOUTS.find((w) => w.id === old.workoutId);
    if (!workout) continue;
    const draft = draftOf(workout, sessions, old.id);
    const entries = rename(old.entries);
    for (const e of draft.entries) {
      const { sets, timerName } = entries.find((x) => x.exerciseId === e.exerciseId) ?? e;
      Object.assign(e, { sets }, timerName && { timerName });
    }
    // Intervallene er tatt ut av økt 1, men har hun alt løpt dem, skal de være med.
    const extra = entries.filter((e) => e.sets.some((x) => x.done) && !draft.entries.some((d) => d.exerciseId === e.exerciseId));
    draft.entries.push(...extra.map((e) => ({ ...e, part: 0 })));
    drafts[old.workoutId] = evenRounds({ ...draft, startedAt: old.startedAt, note: old.note });
  }
  // Mandagsintervallene fulgte med appen, men har hun gjort dem til sine egne, skal de være der.
  const unused = JSON.stringify([0, 0, 0, [[5, 60, 60]]]);
  const plan = (t) => JSON.stringify([t.warmup, t.rest, t.cooldown, t.cycles.map((c) => [c.sets, c.high, c.low])]);
  return {
    ...raw, version: 2, sessions, drafts,
    timers: raw.timers?.filter((t) => t.id !== 'mandag' || plan(t) !== unused) ?? null,
    // Lydvalget sto på «Uten musikk» uten at hun hadde valgt det, og ville ha stanset musikken hennes.
    settings: { ...raw.settings, sound: 'mix' },
  };
}

/** Versjon 2 hadde mageøkta uten pauser, to sett tricepspress og en egen oppvarming før intervallene i økt 3. Det hun har endret selv, beholdes. */
function fromV2(raw) {
  const data = clone({ ...raw, version: 3 });
  const mage = data.timers?.find((t) => t.id === 'mage');
  if (mage?.cycles.every((c) => !c.low)) mage.cycles.forEach((c) => { c.low = 20; });
  // Pausen mellom rundene står i timeren, og der kan hun endre den.
  const tidyNote = (part) => { if (part.timerId === 'mage' && part.note === '4 min pause mellom rundene') delete part.note; };
  for (const { parts } of data.workouts ?? []) {
    for (const part of parts) {
      tidyNote(part);
      part.items = part.items.map((x) => (x.exerciseId === 'tricepspress' && x.sets === 2 && String(x.reps) === '12,12'
        ? { ...WORKOUTS[1].parts[0].items.find((y) => y.exerciseId === x.exerciseId) } : x));
      if (!part.plan) continue;
      part.items = part.items.filter((x) => x.detail !== '5 min rolig gange');
      if (part.title === 'Pyramideintervaller på tredemølle') part.title = 'Intervaller';
    }
  }
  Object.values(data.drafts ?? {}).forEach((d) => d.parts.forEach(tidyNote));
  return data;
}

/** Versjon 3 hadde en ukedag på øktene og en ukeplan for intervallene. */
function fromV3(raw) {
  const data = clone({ ...raw, version: 4 });
  const tips = { // ordene som viste til mandagen, i planen appen kom med
    'Som mandag. Bruk gjerne litt lettere vekt hvis beina er slitne': 'Bruk gjerne litt lettere vekt hvis beina er slitne',
    'Med stang og vekter, som mandag': 'Med stang og vekter',
  };
  const tidy = (items) => items.forEach((x) => { if (tips[x.tip]) x.tip = tips[x.tip]; });
  for (const w of data.workouts ?? []) {
    delete w.day;
    w.parts.forEach((part) => tidy(part.items));
  }
  for (const d of Object.values(data.drafts ?? {})) {
    delete d.day;
    tidy(d.entries);
  }
  delete data.settings?.planStart;
  return data;
}

/** I versjon 4 het supersettet i økt 2 «Sirkel», og mageøkta bare «Mageøkt». Har hun gitt dem egne navn, beholdes de. */
function fromV4(raw) {
  const data = clone({ ...raw, version: VERSION });
  const newTitle = (part, workoutId) => {
    if (part.rounds && part.title === 'Sirkel' && workoutId === 'okt2') return 'Supersett';
    return part.timerId === 'mage' && part.title === 'Mageøkt' ? 'Mageøkt sirkeltrening' : part.title;
  };
  for (const w of data.workouts ?? []) for (const part of w.parts) part.title = newTitle(part, w.id);
  for (const d of Object.values(data.drafts ?? {})) {
    // Grunnlaget utkastet sammenlignes med, har også navnene i seg.
    const base = d.base && JSON.parse(d.base);
    d.parts.forEach((part, i) => {
      const title = newTitle(part, d.workoutId);
      if (base?.[i]?.[0] === part.title) base[i][0] = title;
      part.title = title;
    });
    if (base) d.base = JSON.stringify(base);
  }
  const mage = data.timers?.find((t) => t.id === 'mage');
  if (mage?.name === 'Mageøkt') mage.name = 'Mageøkt sirkeltrening';
  return data;
}

let saved = true;
/** Gikk den siste lagringen bra? For funksjonene som returnerer noe annet. */
export const lastSaveOk = () => saved;

/** Returnerer false hvis telefonen nektet å lagre. */
function commit() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); saved = true; } catch { saved = false; }
  listeners.forEach((fn) => fn(state));
  return saved;
}

/** Kalles etter hver endring, også dem siden selv gjør. */
export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------- Øvelser ----------

/** Alle øvelser hun kan velge mellom: biblioteket og hennes egne. */
export const getExercises = () => clone([...LIBRARY, ...state.exercises.filter((e) => !e.deleted)]);

/** Finner alltid noe, også for slettede øvelser som ligger i historikken. */
export const getExercise = (id) => clone(LIBRARY.find((e) => e.id === id) ?? state.exercises.find((e) => e.id === id))
  ?? { id, name: 'Ukjent øvelse', type: 'optional', move: null, group: 'Annet', muscles: '', gear: '' };

/** Egen øvelse: { id?, name, type, group, each? }. Lages en slettet øvelse på nytt, følger historikken med. */
export function saveExercise(exercise) {
  const same = (e) => e.deleted && e.type === exercise.type && e.name.toLowerCase() === exercise.name.toLowerCase();
  const id = exercise.id ?? state.exercises.find(same)?.id ?? uid();
  const e = { move: null, muscles: '', gear: '', ...clone(exercise), id };
  state.exercises = [...state.exercises.filter((x) => x.id !== e.id), e];
  commit();
  return e;
}

export const isOwnExercise = (id) => state.exercises.some((e) => e.id === id);

/** Skjules fra valglistene, men beholder navnet i historikken. */
export function deleteExercise(id) {
  state.exercises = state.exercises.map((e) => (e.id === id ? { ...e, deleted: true } : e));
  return commit();
}

/** Øvelser som trener det samme. For egne øvelser: samme muskelgruppe. */
export function alternativesTo(id) {
  const ex = getExercise(id);
  return getExercises().filter((e) => e.id !== id && isLogged(e)
    && (ex.move && e.move ? e.move === ex.move : e.group === ex.group));
}

/** Øvelser med tall per sett, i motsetning til dem som bare hukes av. */
export const isLogged = (exercise) => ['weight', 'optional', 'time'].includes(exercise.type);

// ---------- Øktmaler ----------

export const getWorkouts = () => clone(state.workouts ?? WORKOUTS);
export const getWorkout = (id) => (id === FREE_WORKOUT.id ? clone(FREE_WORKOUT) : getWorkouts().find((w) => w.id === id));

/** Ny mal uten id får en; finnes id-en fra før, erstattes den på sin plass. Returnerer malen. */
export function saveWorkout(workout) {
  const w = { ...clone(workout), id: workout.id ?? uid() };
  const list = getWorkouts();
  const i = list.findIndex((x) => x.id === w.id);
  // Har hun endret reps eller sekunder, skal det nye målet fylles ut neste gang, ikke det hun gjorde sist.
  const before = new Map(list[i]?.parts.flatMap((p) => p.items).map((x) => [x.exerciseId, x]));
  const goal = (x) => String(x.reps ?? x.sec);
  for (const x of w.parts.flatMap((p) => p.items)) {
    if (before.has(x.exerciseId) && goal(before.get(x.exerciseId)) !== goal(x)) x.since = new Date().toISOString();
  }
  if (i >= 0) list[i] = w; else list.push(w);
  state.workouts = list;
  commit();
  return w;
}

/** Setter hele listen: rekkefølge, sletting og angring. */
export function setWorkouts(list) {
  state.workouts = clone(list);
  return commit();
}

/** Malen slik utkastet ser ut nå, for «bruk endringene neste gang også». */
export function workoutFrom(draft) {
  const { workoutId: id, name, title, footnote } = draft;
  const items = (i) => draft.entries.filter((e) => e.part === i)
    .map(({ exerciseId, sets, reps, sec, detail, tip, timerId, since }) => ({ exerciseId, sets: sets.length, reps, sec, detail, tip, timerId, since }));
  return tidy({ id, name, title, footnote, parts: draft.parts.map((p, i) => ({ ...p, items: items(i) })) });
}

const shapeOf = (w, fields = ['exerciseId', 'sets', 'timerId', 'detail']) =>
  JSON.stringify(tidy(w).parts.map((p) => [p.title, p.items.map((x) => fields.map((f) => x[f]))]));
/** Utkast fra før teksten på oppvarmingen kunne endres i økta, har et grunnlag uten den. */
const isBase = (base, w) => !base || base === shapeOf(w) || base === shapeOf(w, ['exerciseId', 'sets', 'timerId']);

/**
 * Har hun lagt til, fjernet, byttet eller flyttet øvelser eller sett, eller endret oppvarmingen, i forhold til malen?
 * Nei hvis hun har endret selve malen siden hun begynte: da ville utkastet ha overskrevet de endringene.
 */
export function differsFromWorkout(draft) {
  const workout = getWorkout(draft.workoutId);
  return Boolean(workout) && isBase(draft.base, workout) && shapeOf(workoutFrom(draft)) !== shapeOf(workout);
}

/** Uten undefined-felter. */
const tidy = (x) => JSON.parse(JSON.stringify(x));

// ---------- Økter ----------

/** Alle fullførte økter, nyeste først. */
export const getSessions = () => clone(state.sessions).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
export const getSession = (id) => clone(state.sessions.find((s) => s.id === id));

export function updateSession(session) {
  state.sessions = state.sessions.map((s) => (s.id === session.id ? clone(session) : s));
  return commit();
}

export function deleteSession(id) {
  state.sessions = state.sessions.filter((s) => s.id !== id);
  return commit();
}

/** Legger tilbake en slettet økt (for «Angre»). */
export function restoreSession(session) {
  state.sessions = [...state.sessions.filter((s) => s.id !== session.id), clone(session)];
  return commit();
}

/** Intervalløkt kjørt alene, utenom en treningsøkt. */
export function addIntervalSession({ timerId, name, sec, startedAt }) {
  const session = {
    id: uid(), workoutId: 'interval', name: 'Intervaller', title: name, startedAt, endedAt: new Date().toISOString(),
    note: '', entries: [], timer: { id: timerId, name, sec },
  };
  state.sessions.push(session);
  commit();
  return clone(session);
}

/** Løpetur ute: { km, sec }. date er dagen hun løp. */
export function addRun({ km, sec, date, note }) {
  const startedAt = (date === isoDay(Date.now()) ? new Date() : noon(date)).toISOString();
  const session = { id: uid(), workoutId: 'run', name: 'Løpetur', title: '', startedAt, endedAt: startedAt, note, entries: [], run: { km, sec } };
  state.sessions.push(session);
  delete state.runs[date];
  commit();
  return clone(session);
}

/** Påbegynte løpeturer, nyeste dag først. */
export const getRunDrafts = () => clone(Object.values(state.runs)).sort((a, b) => b.date.localeCompare(a.date));
export const getRunDraft = (date) => clone(state.runs[date] ?? null);

/** Har hun visket ut alt, er det ikke noe utkast lenger. */
export function saveRunDraft(run) {
  const { date, ...typed } = run;
  if (Object.values(typed).some((text) => text.trim())) state.runs[date] = clone(run); else delete state.runs[date];
  return commit();
}

export function discardRunDraft(date) {
  delete state.runs[date];
  return commit();
}

/** Flytter økta til en annen dag, med samme klokkeslett og varighet. */
export function moveSession(session, date) {
  const [y, m, d] = date.split('-').map(Number);
  const start = new Date(session.startedAt);
  const length = new Date(session.endedAt) - start;
  start.setFullYear(y, m - 1, d);
  session.startedAt = start.toISOString();
  session.endedAt = new Date(start.getTime() + length).toISOString();
}

// ---------- Forhåndsutfylling og utkast ----------

/** Nøkkelen til et utkast, se øverst. */
export const draftKey = ({ workoutId, date }) => (date ? `${workoutId}@${date}` : workoutId);
export function readKey(key) {
  const [workoutId, date] = key.split('@');
  return { workoutId, date };
}

const earlier = (before) => (before ? state.sessions.filter((s) => s.startedAt < before) : state.sessions);

/** Forslag til oppvarming og tøying: det hun har i økta, det som sto der fra start, det hun har gjort sist, og noen vanlige. */
export function ideasFor(exerciseId, workoutId) {
  const inPlan = [getWorkout(workoutId), WORKOUTS.find((w) => w.id === workoutId)]
    .flatMap((w) => w?.parts ?? []).flatMap((p) => p.items).filter((x) => x.exerciseId === exerciseId);
  const before = getSessions().flatMap((s) => s.entries).filter((e) => e.exerciseId === exerciseId);
  const own = [...new Set([...inPlan, ...before].map((x) => x.detail).filter(Boolean))].slice(0, 4);
  return [...new Set([...own, ...getExercise(exerciseId).ideas ?? []])];
}

/** Forrige registrering av øvelsen, eventuelt før et tidspunkt. Helst fra samme økt, ellers fra en annen økt med samme øvelse. */
export const lastEntry = (exerciseId, workoutId, before) => clone(lastIn(earlier(before), exerciseId, workoutId));

function lastIn(sessions, exerciseId, workoutId) {
  let fallback = null;
  for (const s of [...sessions].sort((a, b) => b.startedAt.localeCompare(a.startedAt))) {
    const entry = s.entries.find((e) => e.exerciseId === exerciseId && e.sets.some((x) => x.done));
    if (!entry) continue;
    const hit = { ...entry, sets: entry.sets.filter((x) => x.done), startedAt: s.startedAt, workoutId: s.workoutId };
    if (s.workoutId === workoutId) return hit;
    fallback ??= hit;
  }
  return fallback;
}

// Id-en neste utkast får, per nøkkel. Slik kan timeren vise til et utkast som ikke er lagret ennå.
const nextId = {};

/** Id-en til utkastet hun holder på med, eller til det neste hvis hun ikke har begynt. */
export const draftId = (key) => state.drafts[key]?.id ?? (nextId[key] ??= uid());

/** Nytt utkast fra malen, forhåndsutfylt med det hun hadde sist (før dagen det gjelder). Lagres ikke før saveDraft. */
export function buildDraft(key) {
  const { workoutId, date } = readKey(key);
  const startedAt = date && noon(date).toISOString();
  return { ...draftOf(getWorkout(workoutId), earlier(startedAt), (nextId[key] ??= uid())), ...(date && { date, startedAt }) };
}

function draftOf({ id: workoutId, parts, ...workout }, sessions, id) {
  const entries = parts.flatMap(({ items }, part) => items.map((item) => entryOf(item, part, sessions, workoutId)));
  return evenRounds(tidy({
    ...workout, id, workoutId, base: shapeOf({ parts }), startedAt: new Date().toISOString(), note: '',
    parts: parts.map(({ items, ...part }) => part), entries,
  }));
}

/** Forhåndsutfylt øvelse til et utkast, for når hun legger til eller bytter øvelse underveis. */
export const buildEntry = (item, part, workoutId, before) => tidy(entryOf(item, part, earlier(before), workoutId));

function entryOf(item, part, sessions, workoutId) {
  const { sets: count, ...plan } = item;
  const ex = getExercise(item.exerciseId);
  const empty = { kg: null, reps: null, sec: null, done: false };
  if (!isLogged(ex)) return { ...plan, part, sets: [empty] };
  const last = lastIn(sessions, ex.id, workoutId);
  const samePlan = last?.workoutId === workoutId && !(item.since > last.startedAt);
  const sets = Array.from({ length: count }, (_, i) => {
    const prev = last?.sets[Math.min(i, last.sets.length - 1)];
    return ex.type === 'time'
      ? { ...empty, sec: (item.since > last?.startedAt ? null : prev?.sec) ?? item.sec?.[0] ?? 30 }
      // Fra en annen økt, eller før planen ble endret, hentes bare vekten: antall reps følger planen.
      : { ...empty, kg: prev?.kg ?? null, reps: (samePlan ? prev.reps : null) ?? item.reps?.[0] ?? 10 };
  });
  return { ...plan, part, sets };
}

/** Standardplanen for en øvelse hun legger til. Som alternativ arver den planen fra øvelsen den erstatter. */
export function defaultItem(exerciseId, like) {
  const ex = getExercise(exerciseId);
  if (!isLogged(ex)) return { exerciseId, sets: 1 };
  const range = ex.type === 'time' ? { sec: like?.sec ?? [30, 30] } : { reps: like?.reps ?? [10, 10] };
  return { exerciseId, sets: like?.sets ?? 3, ...range };
}

/** «3 × 10–12», «3 × 10 per bein», «2 × 40 sek». Følger alltid antallet sett som er der nå. */
export function targetText({ exerciseId, sets, reps, sec }) {
  const ex = getExercise(exerciseId);
  if (!isLogged(ex)) return '';
  const range = (ex.type === 'time' ? sec : reps) ?? [];
  const text = [...new Set(range)].join('–');
  const count = Array.isArray(sets) ? sets.length : sets;
  return [text ? `${count} × ${text}` : `${count} sett`, text && ex.type === 'time' && 'sek', ex.each && `per ${ex.each}`].filter(Boolean).join(' ');
}

/** I en sirkel har alle øvelsene like mange runder, og samme vekt og reps i hver runde (den første gjelder). */
export function evenRounds(draft) {
  draft.parts.forEach((part, i) => {
    const lists = part.rounds ? draft.entries.filter((e) => e.part === i).map((e) => e.sets) : [];
    const rounds = Math.max(0, ...lists.map((sets) => sets.length));
    for (const sets of lists) {
      const { kg, reps, sec } = sets[0];
      while (sets.length < rounds) sets.push({ done: false });
      sets.forEach((s) => Object.assign(s, { kg, reps, sec }));
    }
  });
  return draft;
}

export const getDraft = (key) => clone(state.drafts[key] ?? null);

/** Utkastet slik det er nå, eller slik det blir hvis hun ikke har begynt. */
export const currentDraft = (key) => getDraft(key) ?? buildDraft(key);

/** Påbegynte økter, nyeste først. */
export const getDrafts = () => clone(Object.values(state.drafts)).sort((a, b) => b.startedAt.localeCompare(a.startedAt));

/** Med `fresh` (et urørt utkast) lagres ikke et utkast der hun har angret alt, så det ikke maser senere. */
export function saveDraft(draft, fresh) {
  const key = draftKey(draft);
  if (fresh && !draft.note.trim() && JSON.stringify(draft.entries) === JSON.stringify(fresh.entries)) {
    delete state.drafts[key];
    nextId[key] = draft.id;
  } else {
    state.drafts[key] = clone(draft);
  }
  return commit();
}

/** Utkastet er ute av verden. Det neste får ny id. */
function closeDraft(key) {
  delete state.drafts[key];
  delete nextId[key];
}

export function discardDraft(key) {
  closeDraft(key);
  return commit();
}

/**
 * Huker av det timeren har dekket. id kommer fra draftId() da timeren startet: er økta fullført siden,
 * føres det på den, og er den forkastet, skjer ingenting. marks: [{ exerciseId, set, sec?, timerName? }]
 * Returnerer hvor mange sett som er huket av.
 */
export function markDraftDone(workoutId, id, marks) {
  const session = state.sessions.find((s) => s.id === id);
  if (!marks.length || (!session && draftId(workoutId) !== id)) return 0;
  const target = session ?? state.drafts[workoutId] ?? (state.drafts[workoutId] = buildDraft(workoutId));
  let count = 0;
  for (const { exerciseId, set, sec = null, timerName } of marks) {
    let entry = target.entries.find((e) => e.exerciseId === exerciseId);
    if (session) { // en fullført økt har bare settene som er gjort
      if (!entry) target.entries.push(entry = { exerciseId, sets: [] });
      while (entry.sets.length <= set) entry.sets.push({ kg: null, reps: null, sec, done: true });
    }
    if (!entry?.sets[set]) continue; // timeren har flere runder enn økta
    entry.sets[set].done = true;
    if (sec != null) entry.sets[set].sec = sec;
    if (timerName) entry.timerName = timerName;
    count++;
  }
  commit();
  return count;
}

/** Lagrer utkastet som fullført økt. Sett som ikke er huket av, blir ikke med. */
export function finishDraft(key) {
  const draft = getDraft(key);
  const entries = draft.entries
    .map(({ exerciseId, sets, timerName, detail }) => tidy({
      exerciseId, sets: sets.filter((s) => s.done), timerName, detail: getExercise(exerciseId).type === 'check' ? detail : undefined,
    }))
    .filter((e) => e.sets.length);
  const now = new Date();
  const today = new Date(draft.startedAt).toDateString() === now.toDateString();
  // Fullføres den en annen dag, er varigheten ukjent.
  const { id, workoutId, name, title, startedAt, note } = draft;
  const session = { id, workoutId, name, title, startedAt, endedAt: today ? now.toISOString() : startedAt, note, entries };
  state.sessions.push(session);
  closeDraft(key);
  commit();
  return clone(session);
}

/** Økta som følger etter den hun tok sist, i rekkefølgen malene ligger. */
export function nextWorkoutId() {
  const ids = getWorkouts().map((w) => w.id);
  const last = getSessions().find((s) => ids.includes(s.workoutId));
  return ids[(ids.indexOf(last?.workoutId) + 1) % ids.length] ?? null;
}

/** Mandagen i uka datoen hører til. Statistikken teller i kalenderuker. */
export function mondayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

// ---------- Timere ----------

export const getTimers = () => clone(state.timers ?? PRESETS);
export const getTimer = (id) => getTimers().find((t) => t.id === id) ?? clone(PRESETS.find((t) => t.id === id));

/** Ny timer uten id får en; finnes id-en fra før, erstattes den. Returnerer timeren. */
export function saveTimer(timer) {
  const t = { ...clone(timer), id: timer.id ?? uid() };
  const list = getTimers();
  const i = list.findIndex((x) => x.id === t.id);
  if (i >= 0) list[i] = t; else list.push(t);
  state.timers = list;
  commit();
  return t;
}

export function deleteTimer(id) {
  state.timers = getTimers().filter((t) => t.id !== id);
  return commit();
}

// ---------- Innstillinger og sikkerhetskopi ----------

export const getSettings = () => clone(state.settings);
export function setSettings(patch) {
  state.settings = { ...state.settings, ...patch };
  return commit();
}

export const exportData = () => JSON.stringify({ app: 'gympartner', ...state }, null, 2);

/** Leser en sikkerhetskopi uten å endre noe. Kaster Error med norsk melding hvis filen ikke er gyldig. */
export function checkBackup(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { throw new Error('Filen kunne ikke leses. Velg en sikkerhetskopi fra Gympartner.'); }
  const validSession = (s) => s && typeof s.id === 'string' && typeof s.startedAt === 'string'
    && Array.isArray(s.entries) && s.entries.every((e) => Array.isArray(e?.sets));
  if (raw?.app !== 'gympartner' || !VERSIONS.includes(raw.version) || !Array.isArray(raw.sessions) || !raw.sessions.every(validSession)) {
    throw new Error('Dette er ikke en sikkerhetskopi fra Gympartner.');
  }
  return raw;
}

/** Erstatter alt innhold. Kaster samme feil som checkBackup. */
export function importData(text) {
  const { app, ...data } = checkBackup(text);
  state = normalize(data);
  commit();
  return state.sessions.length;
}

state = load();

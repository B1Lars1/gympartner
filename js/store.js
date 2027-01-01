// All lagring. Dataene ligger kun på telefonen (localStorage), aldri på en server.
//
// Session: { id, workoutId: 'okt1'|'okt2'|'okt3'|'interval', startedAt, endedAt, note, entries, timer? }
// Entry:   { exerciseId, sets: [{ kg, reps, sec, done }], timerName? }   kg er null ved kroppsvekt
//          timerName er intervallprogrammet hun kjørte, og finnes bare når intervallene er huket av
// timer:   { id, name, sec } for intervalløkter som er kjørt alene (workoutId 'interval')
// Et utkast (draft) har samme form som en session, men uten endedAt.

import { PRESETS } from './data/presets.js';
import { PLAN_WEEKS, exercisesOf, getWorkout } from './data/program.js';

const KEY = 'gympartner.v1';
const RESCUE_KEY = 'gympartner.berget';
const listeners = new Set();
const empty = () => ({
  version: 1,
  sessions: [],
  drafts: {},
  timers: null, // null = standardoppsettet fra PRESETS
  settings: { sound: 'always', planStart: null, lastBackup: null },
});

let state = load();

function load() {
  try {
    const text = localStorage.getItem(KEY);
    try {
      const raw = JSON.parse(text);
      if (raw?.version === 1) return normalize(raw);
    } catch { /* ødelagt */ }
    // Første lagring overskriver det vi ikke kunne lese, så ta vare på det først.
    if (text && !localStorage.getItem(RESCUE_KEY)) localStorage.setItem(RESCUE_KEY, text);
  } catch { /* utilgjengelig lagring: start tomt */ }
  return empty();
}

function normalize(raw) {
  const base = empty();
  return { ...base, ...raw, settings: { ...base.settings, ...raw.settings } };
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

const clone = (x) => structuredClone(x);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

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

/** Intervalløkt kjørt alene, utenom økt 1–3. */
export function addIntervalSession({ timerId, name, sec, startedAt }) {
  const session = {
    id: uid(), workoutId: 'interval', startedAt, endedAt: new Date().toISOString(),
    note: '', entries: [], timer: { id: timerId, name, sec },
  };
  state.sessions.push(session);
  commit();
  return clone(session);
}

// ---------- Forhåndsutfylling og utkast ----------

/** Forrige registrering av øvelsen. Helst fra samme økt, ellers fra en annen økt med samme øvelse. */
export function lastEntry(exerciseId, workoutId) {
  let fallback = null;
  for (const s of getSessions()) {
    const entry = s.entries.find((e) => e.exerciseId === exerciseId && e.sets.some((x) => x.done));
    if (!entry) continue;
    const hit = { ...entry, sets: entry.sets.filter((x) => x.done), startedAt: s.startedAt, workoutId: s.workoutId };
    if (s.workoutId === workoutId) return hit;
    fallback ??= hit;
  }
  return fallback;
}

// Id-en neste utkast får, per økt. Slik kan timeren vise til et utkast som ikke er lagret ennå.
const nextId = {};

/** Id-en til utkastet hun holder på med, eller til det neste hvis hun ikke har begynt. */
export const draftId = (workoutId) => state.drafts[workoutId]?.id ?? (nextId[workoutId] ??= uid());

/** Nytt utkast, forhåndsutfylt med det hun hadde sist. Lagres ikke før saveDraft. */
export function buildDraft(workoutId) {
  const entries = exercisesOf(getWorkout(workoutId)).map((ex) => {
    if (ex.type === 'check' || ex.type === 'interval') {
      return { exerciseId: ex.id, sets: [{ kg: null, reps: null, sec: null, done: false }] };
    }
    const last = lastEntry(ex.id, workoutId);
    const sameWorkout = last?.workoutId === workoutId;
    // Minst så mange sett som planen sier, også om hun hoppet over noen sist.
    const count = sameWorkout ? Math.max(last.sets.length, ex.sets) : ex.sets;
    const sets = Array.from({ length: count }, (_, i) => {
      const prev = last?.sets[Math.min(i, last.sets.length - 1)];
      return {
        kg: prev?.kg ?? null,
        // Fra en annen økt hentes bare vekten: antall reps følger denne øktas plan.
        reps: ex.type === 'time' ? null : (sameWorkout ? prev?.reps : null) ?? ex.reps,
        sec: ex.type === 'time' ? prev?.sec ?? ex.sec : null,
        done: false,
      };
    });
    return { exerciseId: ex.id, sets };
  });
  return evenRounds({ id: (nextId[workoutId] ??= uid()), workoutId, startedAt: new Date().toISOString(), note: '', entries });
}

/** Gir alle øvelsene i en sirkel like mange runder, også når hun hoppet over noe sist. */
export function evenRounds(draft) {
  for (const part of getWorkout(draft.workoutId).parts.filter((p) => p.rounds)) {
    const lists = part.exercises.map((ex) => draft.entries.find((e) => e.exerciseId === ex.id).sets);
    const rounds = Math.max(...lists.map((sets) => sets.length));
    lists.forEach((sets) => { while (sets.length < rounds) sets.push({ ...sets.at(-1), done: false }); });
  }
  return draft;
}

export const getDraft = (workoutId) => clone(state.drafts[workoutId] ?? null);

/** Med `fresh` (et urørt utkast) lagres ikke et utkast der hun har angret alt, så det ikke maser senere. */
export function saveDraft(draft, fresh) {
  if (fresh && !draft.note.trim() && JSON.stringify(draft.entries) === JSON.stringify(fresh.entries)) {
    delete state.drafts[draft.workoutId];
    nextId[draft.workoutId] = draft.id;
  } else {
    state.drafts[draft.workoutId] = clone(draft);
  }
  return commit();
}

/** Utkastet er ute av verden. Det neste får ny id. */
function closeDraft(workoutId) {
  delete state.drafts[workoutId];
  delete nextId[workoutId];
}

export function discardDraft(workoutId) {
  closeDraft(workoutId);
  return commit();
}

/**
 * Huker av det timeren har dekket. id kommer fra draftId() da timeren startet: er økta fullført siden,
 * føres det på den, og er den forkastet, skjer ingenting. marks: [{ exerciseId, set, timerName? }]
 * Returnerer hvor mange sett som er huket av.
 */
export function markDraftDone(workoutId, id, marks) {
  const session = state.sessions.find((s) => s.id === id);
  if (!marks.length || (!session && draftId(workoutId) !== id)) return 0;
  const target = session ?? state.drafts[workoutId] ?? (state.drafts[workoutId] = buildDraft(workoutId));
  let count = 0;
  for (const { exerciseId, set, timerName } of marks) {
    let entry = target.entries.find((e) => e.exerciseId === exerciseId);
    if (session) { // en fullført økt har bare settene som er gjort
      if (!entry) target.entries.push(entry = { exerciseId, sets: [] });
      const { sec = null } = exercisesOf(getWorkout(workoutId)).find((ex) => ex.id === exerciseId);
      while (entry.sets.length <= set) entry.sets.push({ kg: null, reps: null, sec, done: true });
    }
    if (!entry?.sets[set]) continue; // timeren har flere runder enn økta
    entry.sets[set].done = true;
    if (timerName) entry.timerName = timerName;
    count++;
  }
  commit();
  return count;
}

/** Lagrer utkastet som fullført økt. Sett som ikke er huket av, blir ikke med. */
export function finishDraft(workoutId) {
  const draft = getDraft(workoutId);
  const entries = draft.entries
    .map((e) => ({ ...e, sets: e.sets.filter((s) => s.done) }))
    .filter((e) => e.sets.length);
  const now = new Date();
  const today = new Date(draft.startedAt).toDateString() === now.toDateString();
  // Fullføres den en annen dag, er varigheten ukjent.
  const session = { ...draft, entries, endedAt: today ? now.toISOString() : draft.startedAt };
  state.sessions.push(session);
  closeDraft(workoutId);
  if (!state.settings.planStart) state.settings.planStart = mondayOf(new Date(session.startedAt)).toISOString();
  commit();
  return clone(session);
}

/** Økta hun trolig skal ta nå: en påbegynt, ellers den som følger etter forrige. */
export function nextWorkoutId() {
  const draft = Object.values(state.drafts).sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
  if (draft) return draft.workoutId;
  const last = getSessions().find((s) => s.workoutId !== 'interval');
  return { okt1: 'okt2', okt2: 'okt3', okt3: 'okt1' }[last?.workoutId] ?? 'okt1';
}

/** Alle registreringer av en øvelse, eldste først: [{ sessionId, workoutId, startedAt, sets }] */
export function exerciseHistory(exerciseId) {
  return getSessions().reverse().flatMap((s) => s.entries
    .filter((e) => e.exerciseId === exerciseId && e.sets.length)
    .map((e) => ({ sessionId: s.id, workoutId: s.workoutId, startedAt: s.startedAt, sets: e.sets })));
}

// ---------- Ukeplan (økt 3) ----------

export function mondayOf(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Uke 1–10 i programmet. Blir stående på 10 til hun starter på nytt. */
export function planWeek(now = new Date()) {
  if (!state.settings.planStart) return 1;
  const weeks = Math.round((mondayOf(now) - mondayOf(state.settings.planStart)) / (7 * 864e5));
  return Math.min(PLAN_WEEKS, Math.max(1, weeks + 1));
}

export function setPlanWeek(week, now = new Date()) {
  const start = mondayOf(now);
  start.setDate(start.getDate() - (week - 1) * 7);
  return setSettings({ planStart: start.toISOString() });
}

// ---------- Timere ----------

export const getTimers = () => clone(state.timers ?? PRESETS);
export const getTimer = (id) => getTimers().find((t) => t.id === id) ?? clone(PRESETS.find((t) => t.id === id));
export const isPreset = (id) => PRESETS.some((t) => t.id === id);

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
  if (raw?.app !== 'gympartner' || raw.version !== 1 || !Array.isArray(raw.sessions) || !raw.sessions.every(validSession)) {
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

// Intervallmotoren: ren beregning øverst, økta som kjører nederst.
// Posisjonen leses alltid fra klokka til avspilleren (audio.js), aldri ved å telle sekunder.

import { phasesOf } from '../data/presets.js';
import { clock } from '../ui.js';
import { createPlayer } from './audio.js';

export const LEAD = 5; // «Gjør deg klar» når økta ellers ville startet rett på et hardt drag
const TAIL = 4; // plass til sluttfanfaren
const EPS = 0.02; // søk i lyd kan lande et hårstrå før faseskiftet

/** Fasene med start- og sluttid. `end` er hele forløpet, medregnet `lead`. */
export function buildPlan(timer) {
  const phases = phasesOf(timer);
  const lead = phases[0].kind === 'high' ? LEAD : 0;
  if (lead) phases.unshift({ kind: 'ready', sec: lead });
  let at = 0;
  for (const p of phases) {
    p.start = at;
    at += p.sec;
    p.end = at;
  }
  return { timer, phases, lead, end: at };
}

/**
 * Timeren til en del av økta (mageøkta), med øvelsene, rundene og sekundene som er i utkastet nå. Øvelser uten
 * sekunder bruker timerens egen tid. Runder hun har gjort, hoppes over (timer.skipped), men er alt gjort, er alle med.
 * Returnerer { timer, slots }, der slots[runde][drag] er settet som skal hukes av, eller null når timeren ikke
 * hører til en del med øvelser.
 */
export function timerForDraft(timer, draft, getExercise) {
  const part = draft.parts.findIndex((p) => p.timerId === timer.id);
  const entries = draft.entries.filter((e) => e.part === part);
  // Ei runde er settene som skal gjøres. Byttes en øvelse underveis, står hver av de to over den andres runder (skip).
  const all = Array.from({ length: Math.max(0, ...entries.map((e) => e.sets.length)) }, (_, set) => entries
    .filter((e) => e.sets[set] && !e.sets[set].skip)
    .map((e) => ({ ...getExercise(e.exerciseId), exerciseId: e.exerciseId, set, ...e.sets[set] }))).filter((round) => round.length);
  if (!all.length) return null;
  const skipped = Math.max(0, all.findIndex((round) => round.some((x) => !x.done)));
  const rounds = all.slice(skipped).map((round, i) => {
    const { high, low } = timer.cycles[i + skipped] ?? timer.cycles.at(-1);
    const sides = (x) => (x.each ? 2 : 1);
    const highs = round.map((x) => (x.type === 'time' && x.sec ? x.sec * sides(x) : high));
    return {
      cycle: { sets: round.length, high, low, highs, labels: round.map((x) => (x.each ? `${x.name}, bytt ${x.each} halvveis` : x.name)) },
      slots: round.map((x, k) => ({ exerciseId: x.exerciseId, set: x.set, sec: x.type === 'time' ? Math.round(highs[k] / sides(x)) : null })),
    };
  });
  return { timer: { ...timer, skipped, cycles: rounds.map((r) => r.cycle) }, slots: rounds.map((r) => r.slots) };
}

/** Hvor i økta er vi? `count` og `left` er hele sekunder til visning. */
export function positionAt(plan, time) {
  const t = Math.max(0, time + EPS);
  const done = t >= plan.end;
  const index = done ? plan.phases.length - 1 : plan.phases.findIndex((p) => t < p.end);
  const phase = plan.phases[index];
  return {
    index,
    phase,
    done,
    count: done ? 0 : Math.ceil(phase.end - t),
    left: done ? 0 : Math.min(plan.end - plan.lead, Math.ceil(plan.end - t)),
  };
}

export const nextStart = (plan, time) => positionAt(plan, time).phase.end;

/** Som på en musikkspiller: først til starten av fasen, så til den forrige. */
export function prevStart(plan, time) {
  const { index, phase } = positionAt(plan, time);
  return index === 0 || time - phase.start > 3 ? phase.start : plan.phases[index - 1].start;
}

/** Ringeklokka hører til de lange pausene og nedtrappingen. Den trenger tid til å klinge ut før nedtellingen. */
function cueFor({ kind, sec }) {
  if (kind === 'high') return 'go';
  return (kind === 'rest' || kind === 'cooldown') && sec >= 6 ? 'bell' : 'ease';
}

/**
 * Alle lydsignalene: [{ at, type: 'start'|'tick'|'go'|'ease'|'bell'|'switch'|'finish', say }], uten overlapp.
 * `say` er det stemmen sier i stedet, når signalene leses opp.
 * 'start' kommer idet hun trykker, så hun vet med en gang om lyden virker. Litt luft, så telefonen rekker å åpne den.
 */
export function cueList(plan) {
  const cues = [{ at: .25, type: 'start', say: 'Da starter vi' }];
  for (const p of plan.phases) {
    const ready = p.kind === 'ready';
    if (p.start > 0) cues.push({ at: p.start, type: cueFor(p), say: phaseName(p).split(',')[0] });
    if (/bytt (side|bein|arm)/i.test(p.label) && p.sec >= 10) cues.push({ at: p.start + Math.floor(p.sec / 2), type: 'switch', say: 'Bytt' });
    for (const k of [3, 2, 1]) {
      if (p.end - k >= p.start + (ready ? 0 : 1)) cues.push({ at: p.end - k, type: 'tick', say: String(k) });
    }
  }
  cues.push({ at: plan.end, type: 'finish', say: 'Ferdig. Godt jobbet' });
  return cues;
}

// ---------- Tekst ----------

const NAMES = { ready: 'Gjør deg klar', warmup: 'Oppvarming', high: 'Hardt', low: 'Rolig', rest: 'Pause', cooldown: 'Nedtrapping' };
export const phaseName = (phase) => phase.label || NAMES[phase.kind];

/** 40 → «40 sek», 120 → «2 min», 90 → «1:30» */
export function secText(sec) {
  if (sec < 60) return `${sec} sek`;
  return sec % 60 ? clock(sec) : `${sec / 60} min`;
}

const PLAIN = { set: 'Drag', sets: 'drag', series: 'Serie', all: 'serier', between: 'Pause mellom seriene', high: 'Hardt', low: 'Rolig' };
const NAMED = { set: 'Øvelse', sets: 'øvelser', series: 'Runde', all: 'runder', between: 'Pause mellom rundene', high: 'Tid per øvelse', low: 'Pause mellom øvelsene' };
/** Navngitte drag er øvelser i runder, ellers er det drag i serier. */
export const wordsFor = (timer) => (timer.cycles.some((c) => c.labels) ? NAMED : PLAIN);

/** «3 serier · 40/20, 30/15, 20/10» */
export function describe(timer) {
  const { cycles } = timer;
  const w = wordsFor(timer);
  const pace = ({ high, low }) => {
    if (!low) return secText(high);
    return high < 60 && low < 60 ? `${high}/${low}` : `${clock(high)}/${clock(low)}`;
  };
  const named = (c) => `${c.sets} ${w.sets} à ${secText(c.high)}${c.low ? `, ${secText(c.low)} pause` : ''}`;
  if (cycles.length === 1) return w === NAMED ? named(cycles[0]) : `${cycles[0].sets} ${w.sets} · ${pace(cycles[0])}`;
  const blocks = cycles.map((c) => {
    if (w === NAMED) return named(c);
    return c.low ? `${c.sets} × ${pace(c)}` : `${c.sets} ${w.sets} à ${pace(c)}`;
  });
  const same = blocks.every((b) => b === blocks[0]);
  return `${cycles.length} ${w.all} · ${same ? blocks[0] : cycles.map(pace).join(', ')}`;
}

// ---------- Økta som kjører ----------

/** Det finnes bare én (`run` under), og den lever videre når siden byttes ut. */
export class Run {
  status = 'idle'; // idle → running ⇄ paused → finished
  #player = null;
  #index = 0;
  #at = 0; // hit er `played` regnet
  #listeners = new Set();

  /** Kalles når økta er gjennomført, også med låst skjerm. */
  onfinish = () => {};

  get active() { return this.status === 'running' || this.status === 'paused'; }

  /** Må kalles direkte fra et trykk, ellers nekter iOS å spille lyd. */
  start(timer, { sound, via }) {
    if (this.active) return;
    this.#player?.destroy();
    this.plan = buildPlan(timer);
    this.startedAt = new Date().toISOString();
    this.interrupted = false;
    this.failed = false;
    this.played = this.plan.phases.map(() => 0);
    this.#index = 0;
    this.#at = 0;
    this.status = 'running';
    this.sound = sound;
    this.#player = createPlayer(sound, cueList(this.plan), this.plan.end + TAIL, {
      ontick: () => this.tick(),
      onpause: () => this.#set('paused', true), // samtale, annen app eller frakoblet hodetelefon
      onplay: () => this.#set('running', false),
      onfail: () => { this.failed = true; this.#emit(); },
    }, via);
    this.#player.play();
    this.#emit();
  }

  #set(status, interrupted) {
    if (!this.active) return;
    this.#advance();
    this.status = status;
    this.interrupted = interrupted;
    this.#emit();
  }

  time() { return Math.min(this.plan.end, this.#player.time()); }
  position() { return positionAt(this.plan, this.status === 'finished' ? this.plan.end : this.time()); }

  pause() {
    if (this.status !== 'running') return;
    this.#player.pause();
    this.#set('paused', false);
  }

  resume() {
    if (this.status !== 'paused') return;
    this.#set('running', false);
    this.#player.play();
  }

  next() { this.#jump(nextStart); }
  prev() { this.#jump(prevStart); }

  #jump(target) {
    if (!this.active) return;
    this.#advance();
    this.#at = target(this.plan, this.time());
    this.#player.seek(this.#at);
    const pos = positionAt(this.plan, this.#at);
    this.#index = pos.index;
    if (pos.done) this.#finish(); else this.#emit();
  }

  /** Oppdager faseskifte og slutt. Trygg å kalle så ofte man vil. */
  tick() {
    if (this.status !== 'running') return;
    this.#advance();
    const pos = this.position();
    if (pos.done) { this.#finish(); return; }
    if (pos.index === this.#index) return;
    this.#index = pos.index;
    this.#emit();
  }

  /** Fører tida siden sist på riktig fase, også når skjermen har vært låst over flere faser. */
  #advance() {
    const to = this.time();
    this.plan.phases.forEach((p, i) => { this.played[i] += Math.max(0, Math.min(to, p.end) - Math.max(this.#at, p.start)); });
    this.#at = to;
  }

  #finish() {
    this.status = 'finished';
    this.#player.release();
    this.onfinish();
    this.#emit();
  }

  /** Avslutter før tida, uten fanfare og uten onfinish. */
  stop() {
    if (!this.active) return;
    this.#advance();
    this.#player.destroy();
    this.status = 'finished';
    this.#emit();
  }

  clear() {
    this.#player?.destroy();
    this.#player = null;
    this.status = 'idle';
    this.#emit();
  }

  #highs() { return this.plan.phases.map((p, i) => ({ ...p, played: this.played[i] })).filter((p) => p.kind === 'high'); }

  /** Dragene hun faktisk har gjort: hopp over teller ikke, og minst halve draget må være gjennomført. */
  doneSets() { return this.#highs().filter((p) => p.played >= p.sec / 2).map(({ cycle, set }) => ({ cycle, set })); }

  summary() {
    const highs = this.#highs();
    const hard = highs.reduce((sum, p) => sum + p.played, 0);
    const all = this.played.reduce((a, b) => a + b, 0) - (this.plan.lead && this.played[0]);
    return {
      sec: Math.round(all),
      hard: Math.round(hard),
      sets: this.doneSets().length,
      setsTotal: highs.length,
      mostlyDone: hard >= highs.reduce((sum, p) => sum + p.sec, 0) / 2,
    };
  }

  subscribe(fn) {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }

  #emit() { this.#listeners.forEach((fn) => fn(this)); }
}

export const run = new Run();

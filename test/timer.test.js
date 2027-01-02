import test from 'node:test';
import assert from 'node:assert/strict';

// Lyden i telefonen. Lydklokka står når lyden er avbrutt, som på iOS.
let audio; // den siste som ble laget
class FakeContext extends EventTarget {
  state = 'suspended';
  sources = new Set();
  #base = 0;
  #since = 0;
  constructor() { super(); audio = this; }
  get currentTime() { return this.#base + (this.state === 'running' ? (Date.now() - this.#since) / 1000 : 0); }
  set(state) {
    this.#base = this.currentTime;
    this.#since = Date.now();
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  resume() { if (this.state === 'suspended') this.set('running'); return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
}
class FakeNode {
  constructor(ctx, options) { Object.assign(this, { ctx }, options); }
  connect(to) { return to; }
  start(at) { this.at = at; if (this.buffer) this.ctx.sources.add(this); }
  stop() { this.ctx.sources.delete(this); }
}
Object.assign(globalThis, {
  document: Object.assign(new EventTarget(), { hidden: false }),
  AudioContext: FakeContext, OscillatorNode: FakeNode, GainNode: FakeNode, AudioBufferSourceNode: FakeNode,
  AudioBuffer: class { copyToChannel() {} },
});
// Hva appen ber telefonen om: «ambient» spiller oppå musikken, alt annet kan stanse den.
const session = [];
Object.defineProperty(globalThis, 'navigator', { value: { audioSession: { set type(type) { session.push(type); } } }, configurable: true });
let track; // det siste lydsporet
globalThis.Audio = class extends EventTarget {
  currentTime = 0;
  paused = true;
  constructor() { super(); track = this; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
  removeAttribute() {}
  load() {}
};
const TIMERS = { apis: ['Date', 'setInterval', 'setTimeout'], now: 1e12 };
const mix = { sound: 'mix' };

const { Run, buildPlan, positionAt, nextStart, prevStart, cueList, describe, phaseName, timerForDraft, LEAD } = await import('../js/timer/engine.js');
const { RATE, playDemo, synth, wavParts } = await import('../js/timer/audio.js');
const atOpen = [...session];
const { PRESETS } = await import('../js/data/presets.js');

const preset = (id) => PRESETS.find((p) => p.id === id);
const make = (over) => ({ name: 'Test', warmup: 0, rest: 0, cooldown: 0, cycles: [{ sets: 1, high: 10, low: 0 }], ...over });
const cuesIn = (plan, from, to) => cueList(plan).filter((c) => c.at >= from && c.at < to).map((c) => [c.at - from, c.type]);

test('fasene ligger kant i kant, og økter uten oppvarming får tid til å gjøre seg klar', () => {
  const ida = buildPlan(preset('ida'));
  assert.equal(ida.lead, 0);
  assert.equal(ida.end, 1695);
  ida.phases.forEach((p, i) => assert.equal(p.start, i ? ida.phases[i - 1].end : 0));

  const mage = buildPlan(preset('mage'));
  assert.equal(mage.phases[0].kind, 'ready');
  assert.equal(mage.end, 680 + LEAD, '20 sek pause mellom øvelsene, men ikke rett før pausen mellom rundene');
  assert.equal(positionAt(mage, 0).left, 680);
});

test('visningen teller ned til 1 og bytter fase nøyaktig på signalet', () => {
  const plan = buildPlan(preset('ida'));
  const at = (t) => { const p = positionAt(plan, t); return [p.phase.kind, p.count, p.left]; };
  assert.deepEqual(at(0), ['warmup', 600, 1695]);
  assert.deepEqual(at(0.5), ['warmup', 600, 1695]);
  assert.deepEqual(at(599), ['warmup', 1, 1096]);
  assert.deepEqual(at(599.9), ['warmup', 1, 1096]);
  assert.deepEqual(at(599.99), ['high', 40, 1095]);
  assert.deepEqual(at(600), ['high', 40, 1095]);
  assert.deepEqual(at(640), ['low', 20, 1055]);
  assert.equal(positionAt(plan, 1694.9).done, false);
  assert.equal(positionAt(plan, 1695).done, true);
  assert.equal(positionAt(plan, 99999).done, true);
});

test('neste og forrige', () => {
  const plan = buildPlan(preset('ida'));
  assert.equal(nextStart(plan, 12), 600);
  assert.equal(nextStart(plan, 600), 640);
  assert.equal(nextStart(plan, 1690), 1695);
  assert.equal(prevStart(plan, 645), 640);
  assert.equal(prevStart(plan, 641), 600);
  assert.equal(prevStart(plan, 2), 0);
  assert.equal(prevStart(plan, 400), 0);
});

test('signaler: svar med en gang hun trykker start, nedtelling de tre siste sekundene, og ulik lyd for hardt og rolig', () => {
  const plan = buildPlan(make({ warmup: 20, cooldown: 10, cycles: [{ sets: 2, high: 10, low: 5 }] }));
  assert.deepEqual(cuesIn(plan, 0, 20), [[.25, 'start'], [17, 'tick'], [18, 'tick'], [19, 'tick']]);
  assert.deepEqual(cuesIn(plan, 20, 30), [[0, 'go'], [7, 'tick'], [8, 'tick'], [9, 'tick']]);
  assert.deepEqual(cuesIn(plan, 30, 35), [[0, 'ease'], [2, 'tick'], [3, 'tick'], [4, 'tick']]);
  assert.deepEqual(cueList(plan).at(-1), { at: plan.end, type: 'finish', say: 'Ferdig. Godt jobbet' });
});

test('ringeklokka hører til de lange pausene og nedtrappingen', () => {
  const plan = buildPlan(make({ rest: 60, cooldown: 300, cycles: [{ sets: 1, high: 20, low: 10 }, { sets: 1, high: 20, low: 10 }] }));
  const bells = cueList(plan).filter((c) => c.type === 'bell').map((c) => c.at);
  assert.deepEqual(bells, plan.phases.filter((p) => ['rest', 'cooldown'].includes(p.kind)).map((p) => p.start));
  assert.equal(bells.length, 2);
});

test('korte faser får færre tikk, og signalene overlapper aldri', () => {
  const plan = buildPlan(make({ cycles: [{ sets: 2, high: 1, low: 2 }, { sets: 2, high: 3, low: 4 }] }));
  assert.deepEqual(cuesIn(plan, 5, 8), [[0, 'go'], [1, 'ease'], [2, 'tick']]);
  assert.deepEqual(cuesIn(plan, 11, 14), [[0, 'go'], [1, 'tick'], [2, 'tick']]);
  for (const p of [plan, ...PRESETS.map(buildPlan)]) {
    cueList(p).forEach((c, i, all) => {
      if (i) assert.ok(all[i - 1].at + synth(all[i - 1].type, RATE).length / RATE < c.at, `${all[i - 1].type} → ${c.type}`);
    });
  }
});

test('mageøkta: startsignal for hver øvelse, navn på fasene og signal for å bytte side', () => {
  const plan = buildPlan(preset('mage'));
  const highs = plan.phases.filter((p) => p.kind === 'high');
  assert.equal(highs.length, 8);
  assert.equal(phaseName(highs[0]), 'Dead bug');
  assert.equal(cueList(plan).filter((c) => c.type === 'go').length, 8);
  assert.deepEqual(cueList(plan).filter((c) => c.type === 'switch').map((c) => c.at), [highs[3].start + 20, highs[7].start + 20]);
});

test('beskrivelsene er korte og riktige', () => {
  assert.deepEqual(PRESETS.map(describe), [
    '3 serier · 40/20, 30/15, 20/10',
    '5 serier · 20/10, 40/20, 20/10, 40/20, 30/30',
    '2 serier · 10 × 40/20',
    '3 serier · 2:00/1:00, 1:00/0:30, 30/30',
    '4 drag · 4:00/1:00',
    '2 runder · 4 øvelser à 40 sek, 20 sek pause',
  ]);
});

test('lydsporet er gyldig WAV med signalene på riktig sted og uhørlig dyp tone ellers', async () => {
  const plan = buildPlan(make({ warmup: 12, cycles: [{ sets: 3, high: 10, low: 5 }] }));
  const cues = cueList(plan);
  const bytes = new Uint8Array(await new Blob(wavParts(cues, plan.end + 4)).arrayBuffer());
  const v = new DataView(bytes.buffer);
  const text = (at) => String.fromCharCode(...bytes.subarray(at, at + 4));
  assert.deepEqual([text(0), text(8), text(12), text(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.equal(v.getUint32(4, true), bytes.length - 8);
  assert.equal(v.getUint32(24, true), RATE);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), (plan.end + 4) * RATE * 2);
  assert.equal(bytes.length, 44 + (plan.end + 4) * RATE * 2);

  const pcm = new Int16Array(bytes.buffer, 44);
  const loud = (from, to) => pcm.subarray(from * RATE, to * RATE).some((x) => Math.abs(x) > 23000);
  // Uhørlig, men aldri helt stille lenge nok til at hodetelefonene sovner.
  const silent = (from, to) => {
    const part = pcm.subarray(from * RATE, to * RATE);
    return part.every((x) => Math.abs(x) < 110) && (part.length < RATE / 20 || part.some((x) => Math.abs(x) > 80));
  };
  cues.forEach((c, i) => {
    const end = c.at + synth(c.type, RATE).length / RATE;
    assert.ok(loud(c.at, c.at + .1), `${c.type} på ${c.at}`);
    assert.ok(silent(Math.ceil(end * RATE) / RATE, cues[i + 1]?.at ?? plan.end + 4), `stille etter ${c.at}`);
  });
  assert.ok(silent(1, 9));
});

test('signalene har myke kanter, så det ikke klikker', () => {
  for (const type of ['start', 'tick', 'go', 'ease', 'switch', 'finish']) {
    const s = synth(type, RATE);
    assert.ok(Math.abs(s[0]) < .01 && Math.abs(s.at(-1)) < .05, type);
    assert.ok(Math.max(...s.map(Math.abs)) > .95, type);
  }
});

test('økta følger klokka over faseskifter og i bakgrunnen, og teller bare det som er gjort', (t) => {
  t.mock.timers.enable(TIMERS);
  const run = new Run();
  let finished = 0;
  run.onfinish = () => { finished++; };
  const kinds = [];
  run.subscribe((r) => { if (r.active) kinds.push(`${r.status} ${r.position().phase.kind}`); });
  run.start(make({ warmup: 60, cooldown: 30, cycles: [{ sets: 2, high: 20, low: 10 }] }), mix);

  t.mock.timers.tick(10_000);
  run.next();
  assert.equal(run.position().count, 20);
  t.mock.timers.tick(25_000);
  assert.equal(run.position().phase.kind, 'low');
  run.pause();
  t.mock.timers.tick(600_000);
  assert.equal(run.position().count, 5);
  run.resume();

  t.mock.timers.setTime(Date.now() + 30_000); // låst skjerm: ingen timere, bare klokka
  run.tick();
  assert.equal(run.position().phase.kind, 'low');
  run.start(preset('ida'), mix);
  assert.equal(run.plan.timer.name, 'Test', 'kan ikke starte to');

  for (let i = 0; i < 40; i++) t.mock.timers.tick(1000);
  assert.equal(run.status, 'finished');
  assert.equal(finished, 1);
  assert.deepEqual(run.summary(), { sec: 100, hard: 40, sets: 2, setsTotal: 2, mostlyDone: true });
  assert.deepEqual(kinds, ['running warmup', 'running high', 'running low', 'paused low', 'running low', 'running low', 'running cooldown']);
});

test('å avslutte før tida gir ingen fullføring', (t) => {
  t.mock.timers.enable(TIMERS);
  const run = new Run();
  run.onfinish = () => assert.fail('skal ikke kalles');
  run.start(make({ warmup: 0, cycles: [{ sets: 5, high: 50, low: 60 }] }), mix);
  t.mock.timers.tick((LEAD + 50) * 1000);
  run.stop();
  assert.deepEqual(run.summary(), { sec: 50, hard: 50, sets: 1, setsTotal: 5, mostlyDone: false });
  run.clear();
  assert.equal(run.status, 'idle');
});

test('bare øvelser som er gjennomført minst halvveis, regnes som gjort', (t) => {
  t.mock.timers.enable(TIMERS);
  const run = new Run();
  run.start(preset('mage'), mix);
  t.mock.timers.tick((LEAD + 40 + 20 + 19) * 1000); // dead bug ferdig, russian twist knapt halvveis
  run.next(); // til pausen
  run.next();
  t.mock.timers.tick(20_000); // halve benhev
  run.next();
  run.next();
  run.next(); // over sideplanke
  run.next(); // over pausen
  t.mock.timers.tick(40_000);
  run.stop();
  assert.deepEqual(run.doneSets(), [{ cycle: 1, set: 1 }, { cycle: 1, set: 3 }, { cycle: 2, set: 1 }]);
  assert.equal(run.summary().sets, 3);
});

test('med musikk: signalene ligger på lydklokka, og rettes inn igjen etter pause, hopp og avbrudd', (t) => {
  t.mock.timers.enable(TIMERS);
  const run = new Run();
  run.start(make({ warmup: 20, cycles: [{ sets: 2, high: 10, low: 5 }] }), mix);
  // Signalene som gjenstår, i sekunder fra nå på lydklokka og på øktklokka. De skal være like.
  const ahead = () => [...audio.sources].map((x) => x.at - audio.currentTime).filter((x) => x > 0).map((x) => Math.round(x * 100) / 100);
  const due = () => cueList(run.plan).map((c) => c.at - run.time()).filter((x) => x > 0).map((x) => Math.round(x * 100) / 100);
  assert.equal(audio.state, 'running', 'vekkes i selve trykket');
  assert.ok(ahead().length > 10);
  assert.deepEqual(ahead(), due());

  t.mock.timers.tick(5000);
  run.next();
  assert.deepEqual(ahead(), due());
  run.pause();
  assert.equal(audio.sources.size, 0);
  t.mock.timers.tick(60_000);
  run.resume();
  assert.deepEqual(ahead(), due());

  audio.set('interrupted'); // låst skjerm eller samtale: lydklokka står, økta går videre
  t.mock.timers.tick(7000);
  assert.equal(audio.sources.size, 0);
  audio.set('suspended');
  t.mock.timers.tick(1200); // appen vekker lyden selv
  assert.equal(audio.state, 'running');
  assert.deepEqual(ahead(), due());

  run.stop();
  assert.equal(audio.state, 'closed');
  assert.equal(audio.sources.size, 0);
});

test('med musikk ber appen aldri om noe som kan stanse musikken', (t) => {
  t.mock.timers.enable(TIMERS);
  assert.deepEqual(atOpen, ['ambient'], 'fra appen åpnes');
  const since = (fn) => { session.length = 0; track = null; fn(); return [...new Set(session)]; };
  const demo = (sound) => () => { playDemo(sound, { onend() {}, onfail() {} }); t.mock.timers.tick(12_000); };
  const run = new Run();
  const whole = (sound) => () => { run.start(make(), { sound }); run.pause(); run.resume(); run.next(); t.mock.timers.tick(60_000); run.clear(); };

  for (const go of [demo('mix'), whole('mix')]) {
    assert.ok(!since(go).includes('playback'));
    assert.equal(session.at(-1), 'ambient');
    assert.equal(track, null, 'ikke noe lydspor');
    assert.equal(audio.state, 'closed');
  }

  // Uten musikk stopper den med vilje, men bare så lenge økta eller testen varer.
  assert.deepEqual(since(() => { run.start(make(), { sound: 'always' }); }), ['playback']);
  assert.deepEqual(since(() => run.stop()), ['ambient']);
  assert.ok(track === null && run.status === 'finished');
  let stop;
  assert.deepEqual(since(() => { stop = playDemo('always', { onend() {}, onfail() {} }); }), ['playback']);
  assert.deepEqual(since(stop), ['ambient']);
  // Nekter telefonen å spille lydsporet, tar Web Audio over, og også den rydder opp.
  run.clear();
  run.start(make(), { sound: 'always' });
  session.length = 0;
  track.dispatchEvent(new Event('error'));
  assert.deepEqual([run.failed, session.at(-1)], [true, 'playback']);
  run.stop();
  assert.equal(session.at(-1), 'ambient');
  assert.ok(!since(whole('mix')).includes('playback'));
  // Lydsporet kan også spille oppå. Da må det aldri be om å få være alene.
  assert.deepEqual(since(() => { run.start(make(), { sound: 'mix', via: 'track' }); }), ['ambient']);
  assert.ok(track);
  track.dispatchEvent(new Event('error'));
  run.stop();
  assert.ok(!session.includes('playback'));
});

test('stemmen sier det signalene ellers forteller, og ingenting mens økta står', (t) => {
  t.mock.timers.enable(TIMERS);
  const said = [];
  const pass = (ms) => { for (let i = 0; i < ms; i += 10) t.mock.timers.tick(10); };
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  globalThis.speechSynthesis = { speak: (u) => { if (u.volume) said.push([Math.round((Date.now() - 1e12) / 1000), u.text]); }, cancel() {} };
  const run = new Run();
  run.start(make({ warmup: 5, cycles: [{ sets: 1, high: 5, low: 0 }] }), { sound: 'mix', via: 'voice' });
  pass(3500);
  run.pause();
  assert.deepEqual(said.splice(0), [[0, 'Da starter vi'], [2, '3'], [3, '2']]);
  pass(10_000);
  assert.deepEqual(said, []);
  run.resume();
  pass(8000);
  assert.deepEqual(said.map(([, text]) => text), ['1', 'Hardt', '3', '2', '1', 'Ferdig. Godt jobbet']);
  run.clear();
  said.length = 0;
  run.start(make({ warmup: 20, cycles: [{ sets: 1, high: 20, low: 0 }] }), { sound: 'mix', via: 'voice' });
  pass(1000);
  run.next();
  pass(1000);
  assert.deepEqual(said.map(([, text]) => text), ['Da starter vi', 'Hardt'], 'navnet på det hun hoppet til');
  run.prev();
  run.pause();
  said.length = 0;
  run.next();
  pass(3000);
  assert.deepEqual(said, [], 'stille i pausen');
  run.resume();
  pass(1000);
  assert.deepEqual(said.map(([, text]) => text), ['Hardt']);
  run.clear();
  delete globalThis.speechSynthesis;
});

test('ringeklokka klinger ut før neste signal, også i prøven', (t) => {
  const length = (type) => synth(type, RATE).length / RATE;
  for (const sec of [6, 7, 10, 60]) {
    const cues = cueList(buildPlan(make({ warmup: 5, rest: sec, cooldown: sec, cycles: [{ sets: 1, high: 5, low: 0 }, { sets: 1, high: 5, low: 0 }] })));
    cues.forEach((c, i) => assert.ok(!cues[i + 1] || c.at + length(c.type) <= cues[i + 1].at, `${c.type} ved pause på ${sec} sek`));
    assert.equal(cues.filter((c) => c.type === 'bell').length, 2);
  }
  t.mock.timers.enable(TIMERS);
  let ended = 0;
  playDemo('mix', { onend: () => { ended = Date.now() - 1e12; }, onfail() {} });
  const bell = [...audio.sources].at(-1).at;
  t.mock.timers.tick(20_000);
  assert.ok(ended / 1000 > bell + length('bell'), 'prøven varer til klokka har klinget ut');
});

test('timeren følger øvelsene og rundene som er i økta nå', () => {
  const names = { a: { name: 'Dead bug', type: 'time' }, b: { name: 'Sideplanke på kne', type: 'time', each: 'side' }, c: { name: 'Utfall', type: 'optional', each: 'bein' } };
  const sets = (n, sec) => Array.from({ length: n }, () => ({ kg: null, reps: null, sec, done: false }));
  const draft = {
    parts: [{ title: 'Styrke' }, { title: 'Mageøkt', rounds: true, timerId: 'mage' }],
    entries: [
      { exerciseId: 'x', part: 0, sets: sets(3, null) },
      { exerciseId: 'a', part: 1, sets: sets(3, 60) }, { exerciseId: 'b', part: 1, sets: sets(3, 20) }, { exerciseId: 'c', part: 1, sets: sets(3, null) },
    ],
  };
  const { timer, slots } = timerForDraft(preset('mage'), draft, (id) => names[id]);
  assert.equal(timer.cycles.length, 3);
  assert.deepEqual(timer.cycles[2], { sets: 3, high: 40, low: 20, highs: [60, 40, 40], labels: ['Dead bug', 'Sideplanke på kne, bytt side halvveis', 'Utfall, bytt bein halvveis'] });
  assert.deepEqual(slots[1], [{ exerciseId: 'a', set: 1, sec: 60 }, { exerciseId: 'b', set: 1, sec: 20 }, { exerciseId: 'c', set: 1, sec: null }]);
  const plan = buildPlan(timer);
  assert.equal(plan.end, LEAD + 3 * (60 + 20 + 40 + 20 + 40) + 2 * 240, 'sekundene i økta gjelder, per side der det er det');
  assert.equal(cueList(plan).filter((c) => c.type === 'switch').length, 6);

  // Øvelse a byttes ut med d etter første runde.
  const swapped = structuredClone(draft);
  swapped.entries[1].sets.forEach((x, i) => { if (i > 0) x.skip = true; });
  swapped.entries.splice(2, 0, { exerciseId: 'd', part: 1, sets: sets(3, 30) });
  swapped.entries[2].sets[0].skip = true;
  const after = timerForDraft(preset('mage'), swapped, (id) => names[id] ?? { name: 'Planke', type: 'time' });
  assert.deepEqual(after.slots.map((round) => round.map((x) => `${x.exerciseId}${x.set}`).join(' ')), ['a0 b0 c0', 'd1 b1 c1', 'd2 b2 c2']);
  assert.deepEqual(after.timer.cycles.map((c) => c.labels[0]), ['Dead bug', 'Planke', 'Planke']);

  assert.equal(timerForDraft(preset('ida'), draft, (id) => names[id]), null, 'hører ikke til en del');
  // Første runde er gjort: hun fortsetter med de to neste. Er alt gjort, er alle med.
  const begun = structuredClone(draft);
  begun.entries.forEach((e) => { e.sets[0].done = true; });
  const rest = timerForDraft(preset('mage'), begun, (id) => names[id]);
  assert.equal(rest.timer.skipped, 1);
  assert.deepEqual(rest.slots.map((round) => round[0].set), [1, 2]);
  begun.entries.forEach((e) => { e.sets.forEach((x) => { x.done = true; }); });
  assert.equal(timerForDraft(preset('mage'), begun, (id) => names[id]).slots.length, 3);

  const emptied = { ...draft, entries: draft.entries.filter((e) => e.part === 0) };
  assert.equal(timerForDraft(preset('mage'), emptied, (id) => names[id]), null);
});

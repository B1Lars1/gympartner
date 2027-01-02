import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
const store = await import('../js/store.js');
const { PRESETS, totalSec, phasesOf } = await import('../js/data/presets.js');

test('intervallene har samme totaltid som i appen hun bruker i dag', () => {
  const total = Object.fromEntries(PRESETS.map((p) => [p.id, totalSec(p)]));
  const min = (m, s = 0) => m * 60 + s;
  assert.deepEqual(total, {
    ida: min(28, 15), jj: min(47, 30), gerilja: min(37), pyramide: min(38, 30), '4x4': min(30),
    mage: min(11, 20),
  });
});

test('pause ligger bare mellom syklusene', () => {
  const kinds = phasesOf(PRESETS.find((p) => p.id === 'gerilja')).map((p) => p.kind);
  assert.equal(kinds.filter((k) => k === 'rest').length, 1);
  assert.equal(kinds.at(-1), 'cooldown');
});

test('neste økt er forhåndsutfylt med det hun løftet sist', () => {
  const draft = store.buildDraft('okt1');
  const squat = draft.entries.find((e) => e.exerciseId === 'kneboy');
  assert.deepEqual(squat.sets.map((s) => [s.kg, s.reps]), [[null, 10], [null, 10], [null, 10]]);
  squat.sets = [[40, 12], [42.5, 10], [42.5, 9]].map(([kg, reps]) => ({ kg, reps, sec: null, done: true }));
  store.saveDraft(draft);
  store.finishDraft('okt1');
  assert.equal(store.getDraft('okt1'), null);

  const next = store.buildDraft('okt1').entries.find((e) => e.exerciseId === 'kneboy');
  assert.deepEqual(next.sets.map((s) => [s.kg, s.reps, s.done]), [[40, 12, false], [42.5, 10, false], [42.5, 9, false]]);
});

test('hopper hun over sett, får hun likevel planens antall neste gang', () => {
  const draft = store.buildDraft('okt2');
  Object.assign(draft.entries.find((e) => e.exerciseId === 'benkpress').sets[0], { kg: 20, done: true });
  store.saveDraft(draft);
  const { id } = store.finishDraft('okt2');
  const next = store.buildDraft('okt2').entries.find((e) => e.exerciseId === 'benkpress');
  assert.deepEqual(next.sets.map((s) => s.kg), [20, 20, 20]);
  store.deleteSession(id);
});

test('knebøy i økt 3 henter vekt fra økt 1, men reps fra planen', () => {
  const squat = store.buildDraft('okt3').entries.find((e) => e.exerciseId === 'kneboy');
  assert.deepEqual(squat.sets.map((s) => [s.kg, s.reps]), [[40, 8], [42.5, 8], [42.5, 8]]);
});

test('bare avhukede sett lagres', () => {
  const [session] = store.getSessions();
  assert.deepEqual(session.entries.map((e) => e.exerciseId), ['kneboy']);
  assert.equal(store.nextWorkoutId(), 'okt2');
});

test('sikkerhetskopi kan leses inn igjen, og andre filer avvises', () => {
  const backup = store.exportData();
  store.deleteSession(store.getSessions()[0].id);
  assert.equal(store.getSessions().length, 0);
  assert.equal(store.importData(backup), 1);
  assert.equal(store.getSessions().length, 1);
  assert.throws(() => store.importData('{"a":1}'), /ikke en sikkerhetskopi/);
  assert.throws(() => store.importData('hei'), /kunne ikke leses/);
});

test('biblioteket dekker øktene, og hver øvelse med tall har alternativer', async () => {
  const { LIBRARY } = await import('../js/data/exercises.js');
  const { WORKOUTS } = await import('../js/data/program.js');
  const ids = new Set(LIBRARY.map((e) => e.id));
  assert.equal(ids.size, LIBRARY.length);
  for (const w of WORKOUTS) {
    const used = w.parts.flatMap((p) => p.items.map((x) => x.exerciseId));
    assert.equal(new Set(used).size, used.length, 'samme øvelse to ganger i en økt');
    used.forEach((id) => assert.ok(ids.has(id), id));
  }
  LIBRARY.filter(store.isLogged).forEach((e) => assert.ok(store.alternativesTo(e.id).length >= 2, e.id));
});

test('alle øvelser har illustrasjon og 2–4 steg', async () => {
  const { LIBRARY } = await import('../js/data/exercises.js');
  const { hasFigure } = await import('../js/figures.js');
  const { HOWTO } = await import('../js/data/howto.js');
  const without = ['oppvarming', 'intervaller', 'toying'];
  for (const { id } of LIBRARY.filter((e) => !without.includes(e.id))) {
    assert.ok(hasFigure(id), `${id} mangler illustrasjon`);
    assert.ok(HOWTO[id]?.length >= 2 && HOWTO[id].length <= 4, `${id} mangler steg`);
  }
});

test('målet følger antall sett', () => {
  const draft = store.buildDraft('okt1');
  const thrust = draft.entries.find((e) => e.exerciseId === 'hip-thrust');
  assert.equal(store.targetText(thrust), '3 × 12');
  thrust.sets.push({ ...thrust.sets[0] });
  assert.equal(store.targetText(thrust), '4 × 12');
  assert.equal(store.targetText(draft.entries.find((e) => e.exerciseId === 'utfall')), '3 × 10 per bein');
  assert.equal(store.targetText(draft.entries.find((e) => e.exerciseId === 'planke')), '3 × 30–45 sek');
  assert.equal(store.targetText({ exerciseId: 'kneboy', sets: 2 }), '2 sett');
});

/** En egen, tom utgave av lageret, så testene under ikke påvirker hverandre. */
async function freshStore(name, text) {
  mem.clear();
  if (text) mem.set('gympartner.v1', text);
  return import(`../js/store.js?${name}`);
}
const INTERVAL = [{ exerciseId: 'intervaller', set: 0, timerName: 'Pyramide' }];
const entryIn = (owner, id) => owner.entries.find((e) => e.exerciseId === id);

test('timeren huker av i utkastet den ble startet fra, og lager bare et nytt når hun ikke har begynt', async () => {
  const s = await freshStore('utkast');
  const id = s.draftId('okt3');
  assert.equal(s.getDraft('okt3'), null, 'å starte timeren lagrer ikke noe utkast');
  assert.equal(s.markDraftDone('okt3', id, INTERVAL), 1);
  const interval = entryIn(s.getDraft('okt3'), 'intervaller');
  assert.deepEqual([interval.sets[0].done, interval.timerName], [true, 'Pyramide']);

  // Begynner hun på økta mens timeren går, er det samme utkast.
  const s2 = await freshStore('utkast2');
  const started = s2.draftId('okt3');
  const draft = s2.buildDraft('okt3');
  entryIn(draft, 'kneboy').sets[0].kg = 50;
  s2.saveDraft(draft);
  s2.markDraftDone('okt3', started, INTERVAL);
  assert.equal(entryIn(s2.getDraft('okt3'), 'kneboy').sets[0].kg, 50);
});

test('er økta fullført før timeren er ferdig, føres intervallene på den lagrede økta', async () => {
  const s = await freshStore('fullfort');
  const id = s.draftId('okt3');
  const draft = s.buildDraft('okt3');
  entryIn(draft, 'toying').sets[0].done = true;
  s.saveDraft(draft);
  s.finishDraft('okt3');
  s.saveDraft(s.buildDraft('okt3')); // selv om hun alt er i gang med neste
  assert.equal(s.markDraftDone('okt3', id, INTERVAL), 1);
  assert.deepEqual(entryIn(s.getSession(id), 'intervaller'),
    { exerciseId: 'intervaller', sets: [{ kg: null, reps: null, sec: null, done: true }], timerName: 'Pyramide' });
  assert.equal(entryIn(s.getDraft('okt3'), 'intervaller').sets[0].done, false);
});

test('er økta forkastet før timeren er ferdig, skjer ingenting', async () => {
  const s = await freshStore('forkastet');
  const id = s.draftId('okt3');
  s.saveDraft(s.buildDraft('okt3'));
  s.discardDraft('okt3');
  assert.equal(s.markDraftDone('okt3', id, INTERVAL), 0);
  assert.equal(s.getDraft('okt3'), null);
  assert.equal(s.getSessions().length, 0);
});

test('en halv mageøkt huker bare av settene som er gjort', async () => {
  const s = await freshStore('mage');
  const marks = [{ exerciseId: 'dead-bug', set: 0 }, { exerciseId: 'russian-twist', set: 0 }, { exerciseId: 'dead-bug', set: 1 }, { exerciseId: 'dead-bug', set: 2 }];
  assert.equal(s.markDraftDone('okt2', s.draftId('okt2'), marks), 3, 'runde 3 finnes ikke i økta');
  const done = (id) => entryIn(s.getDraft('okt2'), id).sets.map((x) => x.done);
  assert.deepEqual([done('dead-bug'), done('russian-twist'), done('sideplanke')], [[true, true], [true, false], [false, false]]);
});

test('et utkast der alt er angret, blir ikke liggende', async () => {
  const s = await freshStore('angret');
  const fresh = s.buildDraft('okt1');
  const draft = structuredClone(fresh);
  const check = entryIn(draft, 'oppvarming').sets[0];
  check.done = true;
  s.saveDraft(draft, fresh);
  assert.ok(s.getDraft('okt1'));
  check.done = false;
  s.saveDraft(draft, fresh);
  assert.equal(s.getDraft('okt1'), null);
  assert.equal(s.draftId('okt1'), draft.id, 'timeren finner det igjen');
  draft.note = 'Vondt i kneet';
  s.saveDraft(draft, fresh);
  assert.ok(s.getDraft('okt1'));
});

test('endringer i økta hun holder på med, rører ikke malen før hun ber om det', async () => {
  const s = await freshStore('mal');
  const draft = s.buildDraft('okt1');
  assert.equal(s.differsFromWorkout(draft), false);
  draft.entries.find((e) => e.exerciseId === 'kneboy').sets.pop();
  draft.entries.push(s.buildEntry(s.defaultItem('beinpress'), 0, 'okt1'));
  assert.equal(s.differsFromWorkout(draft), true);
  assert.ok(!s.getWorkout('okt1').parts[0].items.some((x) => x.exerciseId === 'beinpress'));
  s.saveWorkout(s.workoutFrom(draft));
  const { items } = s.getWorkout('okt1').parts[0];
  assert.equal(items.find((x) => x.exerciseId === 'kneboy').sets, 2);
  assert.deepEqual(items.at(-1), { exerciseId: 'beinpress', sets: 3, reps: [10, 10] });
  assert.equal(s.getWorkouts().length, 3);
  assert.equal(s.differsFromWorkout(s.buildDraft('okt1')), false);
});

test('endrer hun malen mens økta pågår, blir den ikke overskrevet', async () => {
  const s = await freshStore('samtidig');
  const draft = s.buildDraft('okt1');
  draft.entries.find((e) => e.exerciseId === 'kneboy').sets.pop();
  assert.equal(s.differsFromWorkout(draft), true);
  const workout = s.getWorkout('okt1');
  workout.parts[0].items.push(s.defaultItem('beinspark'));
  s.saveWorkout(workout);
  assert.equal(s.differsFromWorkout(draft), false);
});

test('i en sirkel gjelder samme vekt i alle rundene', async () => {
  const s = await freshStore('sirkel');
  const draft = s.buildDraft('okt2');
  entryIn(draft, 'bicepscurl').sets[0].kg = 8;
  s.evenRounds(draft);
  assert.deepEqual(entryIn(draft, 'bicepscurl').sets.map((x) => x.kg), [8, 8, 8]);
});

test('slettede egne øvelser beholder navnet', async () => {
  const s = await freshStore('egne');
  const own = s.saveExercise({ name: 'Farmer walk', type: 'weight', group: 'Annet' });
  s.deleteExercise(own.id);
  assert.equal(s.getExercise(own.id).name, 'Farmer walk');
  assert.ok(!s.getExercises().some((e) => e.id === own.id));
  assert.equal(s.saveExercise({ name: 'farmer walk', type: 'weight', group: 'Annet' }).id, own.id, 'laget på nytt');
  assert.ok(s.getExercises().some((e) => e.id === own.id));
});

test('data fra versjon 1 følger med, også en påbegynt økt', async () => {
  const set = (kg, reps, done) => ({ kg, reps, sec: null, done });
  const old = {
    version: 1,
    sessions: [{ id: 'a', workoutId: 'okt1', startedAt: '2027-01-04T17:00:00.000Z', endedAt: '2027-01-04T18:00:00.000Z', note: 'Bra', entries: [
      { exerciseId: 'oppvarming-bein', sets: [set(null, null, true)] },
      { exerciseId: 'kneboy', sets: [set(40, 10, true), set(40, 10, true), set(40, 9, true)] },
      { exerciseId: 'intervall-mandag', sets: [set(null, null, true)], timerName: 'Mandagsintervaller' },
    ] }],
    drafts: {
      okt1: { id: 'b', workoutId: 'okt1', startedAt: '2027-01-11T17:00:00.000Z', note: 'Tung dag', entries: [
        { exerciseId: 'oppvarming-bein', sets: [set(null, null, true)] },
        { exerciseId: 'kneboy', sets: [set(45, 10, true), set(45, 10, false), set(45, 10, false)] },
        { exerciseId: 'intervall-mandag', sets: [set(null, null, false)] },
      ] },
      okt2: { id: 'c', workoutId: 'okt2', startedAt: '2027-01-12T17:00:00.000Z', note: '', entries: [
        { exerciseId: 'bicepscurl', sets: [set(8, 10, true), set(6, 10, false), set(6, 10, false)] },
      ] },
    },
    timers: [5, 8].map((sets) => ({ id: 'mandag', name: `Mandag ${sets}`, warmup: 0, rest: 0, cooldown: 0, cycles: [{ sets, high: 60, low: 60 }] })),
    settings: { sound: 'always', planStart: '2027-01-03T23:00:00.000Z', lastBackup: null },
  };
  const s = await freshStore('v1', JSON.stringify(old));
  const session = s.getSession('a');
  assert.deepEqual([session.name, session.note, session.entries.map((e) => e.exerciseId)], ['Økt 1', 'Bra', ['oppvarming', 'kneboy', 'intervaller']]);
  const draft = s.getDraft('okt1');
  assert.deepEqual([draft.id, draft.note, draft.startedAt], ['b', 'Tung dag', '2027-01-11T17:00:00.000Z']);
  assert.deepEqual(entryIn(draft, 'kneboy').sets.map((x) => [x.kg, x.done]), [[45, true], [45, false], [45, false]]);
  assert.equal(entryIn(draft, 'oppvarming').sets[0].done, true);
  assert.equal(entryIn(draft, 'intervaller'), undefined);
  assert.deepEqual(entryIn(s.getDraft('okt2'), 'bicepscurl').sets.map((x) => [x.kg, x.done]), [[8, true], [8, false], [8, false]]);
  assert.deepEqual(s.getSettings(), { sound: 'mix', theme: 'auto', lastBackup: null });
  assert.deepEqual(s.getTimers().map((t) => t.name), ['Mandag 8'], 'bare den hun har endret selv');
  assert.equal(s.importData(JSON.stringify({ app: 'gympartner', ...old })), 1, 'gamle sikkerhetskopier kan hentes inn');
  s.setSettings({});
  assert.equal(JSON.parse(mem.get('gympartner.v1')).version, 5);
});

test('data fra versjon 2: nye standarder kommer inn, men det hun har endret selv, blir stående', async () => {
  const mage = (low) => ({ id: 'mage', name: 'Mageøkt', warmup: 0, rest: 120, cooldown: 0, cycles: [{ sets: 1, high: 40, low, labels: ['Dead bug'] }] });
  const workout = (id, ...parts) => ({ id, name: id, title: '', parts });
  const old = (reps, low) => JSON.stringify({
    version: 2, sessions: [], drafts: {}, exercises: [], settings: { sound: 'mix' }, timers: [mage(low)],
    workouts: [
      workout('okt2', { title: 'Styrke', items: [{ exerciseId: 'tricepspress', sets: 2, reps }] }, { title: 'Mageøkt', timerId: 'mage', rounds: true, note: '4 min pause mellom rundene', items: [] }),
      workout('okt3', { title: 'Pyramideintervaller på tredemølle', plan: true, items: [{ exerciseId: 'oppvarming', sets: 1, detail: '5 min rolig gange' }, { exerciseId: 'intervaller', sets: 1, timerId: 'plan' }] }),
    ],
  });
  const s = await freshStore('v2', old([12, 12], 0));
  const [styrke, mageøkt] = s.getWorkout('okt2').parts;
  assert.deepEqual([styrke.items[0].sets, styrke.items[0].reps, mageøkt.note], [3, [10, 10], undefined]);
  assert.deepEqual([s.getTimer('mage').cycles[0].low, s.getTimer('mage').rest], [20, 120]);
  const [part] = s.getWorkout('okt3').parts;
  assert.deepEqual([part.title, part.items.map((x) => x.exerciseId)], ['Intervaller', ['intervaller']]);

  const own = await freshStore('v2egen', old([8, 8], 15));
  assert.deepEqual([own.getWorkout('okt2').parts[0].items[0].sets, own.getTimer('mage').cycles[0].low], [2, 15]);
});

test('endrer hun målet, fylles det nye ut neste gang, med vekten hun hadde sist', async () => {
  const s = await freshStore('mål');
  const train = () => {
    const draft = s.buildDraft('okt1');
    Object.assign(entryIn(draft, 'kneboy').sets[0], { kg: 50, reps: 12, done: true });
    s.saveDraft(draft);
    s.finishDraft('okt1');
  };
  const first = () => { const { kg, reps } = entryIn(s.buildDraft('okt1'), 'kneboy').sets[0]; return [kg, reps]; };
  train();
  assert.deepEqual(first(), [50, 12]);
  await new Promise((r) => setTimeout(r, 5));
  const workout = s.getWorkout('okt1');
  workout.parts[0].items.find((x) => x.exerciseId === 'kneboy').reps = [8, 8];
  s.saveWorkout(workout);
  assert.deepEqual(first(), [50, 8]);
  await new Promise((r) => setTimeout(r, 5));
  train();
  assert.deepEqual(first(), [50, 12]);
});

test('en økt som fullføres en annen dag, får ikke en varighet på flere døgn', async () => {
  const s = await freshStore('varighet');
  const draft = { ...s.buildDraft('okt1'), startedAt: new Date(2026, 0, 5, 18).toISOString() };
  s.saveDraft(draft);
  assert.equal(s.finishDraft('okt1').endedAt, draft.startedAt);
});

test('full telefon meldes fra om, også når funksjonen returnerer noe annet', async (t) => {
  const s = await freshStore('full');
  s.addIntervalSession({ timerId: 'ida', name: 'Ida', sec: 10, startedAt: new Date().toISOString() });
  assert.equal(s.lastSaveOk(), true);
  t.mock.method(localStorage, 'setItem', () => { throw new Error('QuotaExceededError'); });
  for (const save of [
    () => s.addIntervalSession({ timerId: 'ida', name: 'Ida', sec: 10, startedAt: new Date().toISOString() }),
    () => s.saveTimer(PRESETS[0]),
    () => s.markDraftDone('okt3', s.draftId('okt3'), INTERVAL),
    () => s.finishDraft('okt3'),
  ]) {
    save();
    assert.equal(s.lastSaveOk(), false);
  }
  t.mock.restoreAll();
  s.saveTimer(PRESETS[0]);
  assert.equal(s.lastSaveOk(), true);
});

test('ødelagt lagring tas vare på før den overskrives, og bare første gang', async () => {
  const s = await freshStore('odelagt', '{"version":1,"sessions":[{');
  s.setSettings({ sound: 'always' });
  assert.equal(mem.get('gympartner.berget'), '{"version":1,"sessions":[{');
  mem.set('gympartner.v1', 'noe annet');
  await import('../js/store.js?odelagt2');
  assert.equal(mem.get('gympartner.berget'), '{"version":1,"sessions":[{');
  await freshStore('tom');
  assert.equal(mem.has('gympartner.berget'), false);
});

test('alle filer appen trenger er med i frakoblet-listen', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const dir of ['css', 'js', 'js/data', 'js/pages', 'js/timer']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      if (/\.(css|js)$/.test(f)) assert.ok(sw.includes(`'${dir}/${f}'`), `${dir}/${f} mangler i sw.js`);
    }
  }
});

test('versjon 3: ukedagene og ukeplanen er borte, og alt annet er som før', async () => {
  const tip = 'Som mandag. Bruk gjerne litt lettere vekt hvis beina er slitne';
  const before = JSON.parse(store.exportData());
  const workout = (items) => ({ id: 'okt3', name: 'Økt 3', title: 'Min', day: 'Fredag/helg', parts: [{ title: 'Styrke', items }] });
  mem.set('gympartner.v1', JSON.stringify({
    ...before, version: 3,
    workouts: [workout([{ exerciseId: 'kneboy', sets: 3, reps: [8, 8], tip }, { exerciseId: 'planke', sets: 3, sec: [30, 45], tip: 'Mandag er best' }])],
    drafts: { okt3: { id: 'd', workoutId: 'okt3', name: 'Økt 3', title: 'Min', day: 'Fredag/helg', startedAt: '2027-01-03T10:00:00.000Z', note: 'n', parts: [{ title: 'Styrke' }], entries: [{ exerciseId: 'kneboy', part: 0, tip, sets: [{ kg: 40, reps: 8, sec: null, done: true }] }] } },
    settings: { sound: 'mix', planStart: '2027-01-03T23:00:00.000Z', lastBackup: null },
  }));
  const s = await import('../js/store.js?v3');
  const [w] = s.getWorkouts();
  assert.equal('day' in w, false);
  assert.deepEqual(w.parts[0].items.map((x) => x.tip), ['Bruk gjerne litt lettere vekt hvis beina er slitne', 'Mandag er best'], 'bare det appen skrev');
  const d = s.getDraft('okt3');
  assert.deepEqual([d.day, d.note, d.entries[0].sets[0].kg, d.entries[0].sets[0].done], [undefined, 'n', 40, true]);
  assert.deepEqual(s.getSettings(), { sound: 'mix', theme: 'auto', lastBackup: null });
  assert.deepEqual(s.getSessions().length, before.sessions.length);
});

test('en økt i ettertid har eget utkast, tall fra før den dagen og riktig dato', async () => {
  const s = await freshStore('ettertid');
  const squat = (d) => d.entries.find((e) => e.exerciseId === 'kneboy');
  const train = (key, kg) => {
    const d = s.buildDraft(key);
    squat(d).sets = squat(d).sets.map(() => ({ kg, reps: 10, sec: null, done: true }));
    s.saveDraft(d);
    return s.finishDraft(key);
  };
  train('okt1@2026-12-01', 40);
  train('okt1', 60);

  // En påbegynt økt i dag og den samme økta i ettertid rører ikke hverandre.
  const today = s.buildDraft('okt1');
  squat(today).sets[0].done = true;
  s.saveDraft(today);
  const late = s.buildDraft('okt1@2026-12-09');
  assert.equal(squat(late).sets[0].kg, 40);
  assert.equal(squat(today).sets[0].kg, 60);
  squat(late).sets[0].done = true;
  s.saveDraft(late);
  assert.equal(s.getDrafts().length, 2);
  const saved = s.finishDraft('okt1@2026-12-09');
  assert.equal(saved.workoutId, 'okt1');
  assert.equal(new Date(saved.startedAt).toDateString(), new Date(2026, 11, 9).toDateString());
  assert.equal(s.getDraft('okt1').id, today.id);
  // Det hun gjorde i dag, er fortsatt «sist».
  assert.equal(s.lastEntry('kneboy', 'okt1').sets[0].kg, 60);
});

test('løpeturer lagres, flyttes og følger med i sikkerhetskopien', async () => {
  const s = await freshStore('lop');
  const typed = (date, km) => ({ date, km, h: '', m: '', s: '', note: '' });
  s.saveRunDraft(typed('2026-12-09', '5'));
  s.saveRunDraft(typed('2026-12-10', '7'));
  s.saveRunDraft(typed('2026-12-11', ''));
  const run = s.addRun({ km: 5.2, sec: 1695, date: '2026-12-09', note: '' });
  assert.deepEqual(s.getRunDrafts().map((r) => r.km), ['7']);
  s.moveSession(run, '2026-12-08');
  s.updateSession(run);
  s.importData(s.exportData());
  const [saved] = s.getSessions();
  assert.deepEqual(saved.run, { km: 5.2, sec: 1695 });
  assert.equal(new Date(saved.startedAt).getDate(), 8);
  assert.ok(s.nextWorkoutId());
});

test('mørke stiler følger valget hennes, ikke telefonen direkte', () => {
  for (const f of ['css/base.css', 'css/home.css', 'css/exercises.css', 'css/workout.css', 'css/timer.css', 'css/stats.css', 'js/figures.js']) {
    assert.ok(!readFileSync(new URL(`../${f}`, import.meta.url), 'utf8').includes('prefers-color-scheme'), f);
  }
});

test('annen oppvarming gjelder økta, og malen bare hvis hun vil ha det sånn neste gang', async () => {
  const s = await freshStore('oppvarming');
  const draft = s.buildDraft('okt1');
  const [first] = draft.entries;
  const plan = first.detail;
  first.detail = '10 min på romaskin';
  first.sets[0].done = true;
  assert.equal(s.differsFromWorkout(draft), true);
  // Et utkast fra forrige versjon har et grunnlag uten teksten.
  const old = JSON.stringify(s.getWorkout('okt1').parts.map((p) => [p.title, p.items.map((x) => [x.exerciseId, x.sets, x.timerId])]));
  assert.equal(s.differsFromWorkout({ ...draft, base: old }), true);
  s.saveDraft(draft);
  const { id } = s.finishDraft('okt1');
  assert.equal(s.getSession(id).entries[0].detail, '10 min på romaskin');
  assert.equal(s.buildDraft('okt1').entries[0].detail, plan);
  assert.deepEqual(s.ideasFor('oppvarming', 'okt1').slice(0, 2), [plan, '10 min på romaskin']);
  s.saveWorkout(s.workoutFrom(draft));
  assert.equal(s.buildDraft('okt1').entries[0].detail, '10 min på romaskin');
  assert.ok(s.ideasFor('oppvarming', 'okt1').includes(plan)); // den opprinnelige er fortsatt ett trykk unna
});

test('versjon 4: Sirkel i økt 2 blir Supersett, og mageøkta får nytt navn, også i hennes egen versjon og i utkast', async () => {
  const before = JSON.parse(store.exportData());
  const parts = [{ title: 'Sirkel', note: 'Min pause', rounds: true }, { title: 'Mageøkt', rounds: true, timerId: 'mage' }, { title: 'Min sirkel', rounds: true }];
  const item = { exerciseId: 'kneboy', sets: 1, reps: [8, 8] };
  const workout = (id) => ({ id, name: id, title: 'Min', parts: parts.map((p, i) => ({ ...p, items: i ? [] : [item] })) });
  const draft = {
    id: 'd', workoutId: 'okt2', name: 'Økt 2', title: 'Min', startedAt: '2027-01-03T10:00:00.000Z', note: '', parts,
    base: JSON.stringify(parts.map((p, i) => [p.title, i ? [] : [['kneboy', 1, null]]])),
    entries: [{ exerciseId: 'kneboy', part: 0, reps: [8, 8], sets: [{ kg: 40, reps: 8, sec: null, done: true }] }],
  };
  const timers = [{ id: 'mage', name: 'Mageøkt', warmup: 0, rest: 99, cooldown: 0, cycles: [] }];
  mem.set('gympartner.v1', JSON.stringify({ ...before, version: 4, timers, workouts: [workout('okt2'), workout('egen')], drafts: { 'okt2@2026-12-30': draft } }));
  const s = await import('../js/store.js?v4');
  const titles = (x) => x.parts.map((p) => p.title);
  const now = ['Supersett', 'Mageøkt sirkeltrening', 'Min sirkel'];
  assert.deepEqual(titles(s.getWorkout('okt2')), now);
  assert.equal(s.getWorkout('okt2').parts[0].note, 'Min pause');
  assert.deepEqual(titles(s.getWorkout('egen')), ['Sirkel', 'Mageøkt sirkeltrening', 'Min sirkel']);
  assert.deepEqual([s.getTimer('mage').name, s.getTimer('mage').rest], ['Mageøkt sirkeltrening', 99]);
  const moved = s.getDraft('okt2@2026-12-30');
  assert.deepEqual(titles(moved), now);
  assert.deepEqual(moved.entries, draft.entries);
  assert.equal(s.differsFromWorkout(moved), false);
  moved.entries[0].sets.push({ kg: 40, reps: 8, sec: null, done: true });
  assert.equal(s.differsFromWorkout(moved), true); // hun får fortsatt spørsmålet om å beholde endringen
  assert.equal(s.getSessions().length, before.sessions.length);
});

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
    mandag: min(10), mage: min(9, 20),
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

test('ukeplanen teller fra mandag og stopper på uke 10', () => {
  store.setPlanWeek(5, new Date(2027, 2, 24));
  assert.equal(store.planWeek(new Date(2027, 2, 28)), 5); // søndag, etter overgang til sommertid
  assert.equal(store.planWeek(new Date(2027, 2, 29)), 6);
  assert.equal(store.planWeek(new Date(2028, 0, 1)), 10);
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

/** En egen, tom utgave av lageret, så testene under ikke påvirker hverandre. */
async function freshStore(name, text) {
  mem.clear();
  if (text) mem.set('gympartner.v1', text);
  return import(`../js/store.js?${name}`);
}
const INTERVAL = [{ exerciseId: 'intervall-fredag', set: 0, timerName: 'Pyramide' }];
const entryIn = (owner, id) => owner.entries.find((e) => e.exerciseId === id);

test('timeren huker av i utkastet den ble startet fra, og lager bare et nytt når hun ikke har begynt', async () => {
  const s = await freshStore('utkast');
  const id = s.draftId('okt3');
  assert.equal(s.getDraft('okt3'), null, 'å starte timeren lagrer ikke noe utkast');
  assert.equal(s.markDraftDone('okt3', id, INTERVAL), 1);
  const interval = entryIn(s.getDraft('okt3'), 'intervall-fredag');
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
  entryIn(draft, 'oppvarming-gange').sets[0].done = true;
  s.saveDraft(draft);
  s.finishDraft('okt3');
  s.saveDraft(s.buildDraft('okt3')); // selv om hun alt er i gang med neste
  assert.equal(s.markDraftDone('okt3', id, INTERVAL), 1);
  assert.deepEqual(entryIn(s.getSession(id), 'intervall-fredag'),
    { exerciseId: 'intervall-fredag', sets: [{ kg: null, reps: null, sec: null, done: true }], timerName: 'Pyramide' });
  assert.equal(entryIn(s.getDraft('okt3'), 'intervall-fredag').sets[0].done, false);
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
  const check = entryIn(draft, 'oppvarming-bein').sets[0];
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
  s.setSettings({ sound: 'off' });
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

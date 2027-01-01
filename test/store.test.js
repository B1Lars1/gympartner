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

test('alle filer appen trenger er med i frakoblet-listen', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  for (const dir of ['css', 'js', 'js/data', 'js/pages', 'js/timer']) {
    for (const f of readdirSync(new URL(`../${dir}/`, import.meta.url))) {
      if (/\.(css|js)$/.test(f)) assert.ok(sw.includes(`'${dir}/${f}'`), `${dir}/${f} mangler i sw.js`);
    }
  }
});

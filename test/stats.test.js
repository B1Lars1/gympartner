import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
globalThis.addEventListener = () => {};
const stats = await import('../js/pages/stats.js');
const { getTracked } = await import('../js/data/program.js');

const at = (y, m, d, h = 18) => new Date(y, m - 1, d, h).toISOString();
const session = (id, workoutId, startedAt, entries = []) => ({ id, workoutId, startedAt, entries });
const entry = (exerciseId, ...sets) => ({ exerciseId, sets: sets.map(([kg, reps, sec = null]) => ({ kg, reps, sec, done: true })) });

test('uker starter mandag, tomme uker er null, også over sommertid', () => {
  const sessions = [
    session('a', 'okt1', at(2027, 3, 22, 0)), // mandag like etter midnatt
    session('b', 'okt2', at(2027, 3, 28, 23)), // søndag, klokka er stilt fram
    session('c', 'okt3', at(2027, 4, 5)),
  ];
  const weeks = stats.weeklyCounts(sessions, new Date(2027, 3, 7), 4);
  assert.deepEqual(weeks.map((w) => w.count), [0, 2, 0, 1]);
  assert.ok(weeks.every((w) => w.start.getDay() === 1 && w.start.getHours() === 0));
});

test('tall for uke, måned, rekke og type', () => {
  const sessions = [
    session('a', 'okt1', at(2026, 12, 14)),
    session('b', 'okt2', at(2026, 12, 23)),
    session('c', 'interval', at(2026, 12, 30)),
  ];
  assert.deepEqual(stats.countSummary(sessions, new Date(2027, 0, 1)),
    { total: 3, week: 1, month: 0, streak: 3, kinds: { okt1: 1, okt2: 1, okt3: 0, interval: 1 } });
  // Ingen økt ennå denne uken: rekka står. En hel uke uten: den er brutt.
  assert.equal(stats.countSummary(sessions, new Date(2027, 0, 4)).streak, 3);
  assert.equal(stats.countSummary(sessions, new Date(2027, 0, 11)).streak, 0);
  assert.equal(stats.countSummary([], new Date(2027, 0, 1)).streak, 0);
});

test('knebøy holdes adskilt per økt, mest data først', () => {
  const sessions = [
    session('c', 'okt1', at(2027, 1, 11), [entry('kneboy', [42.5, 10], [45, 8])]),
    session('b', 'okt3', at(2027, 1, 8), [entry('kneboy', [30, 8])]),
    session('a', 'okt1', at(2027, 1, 4), [entry('kneboy', [40, 10])]),
  ];
  const by = stats.entriesByWorkout(sessions, 'kneboy');
  assert.deepEqual(stats.workoutsByData(by), ['okt1', 'okt3']);
  const points = stats.pointsFor('kneboy', by.okt1, 'kg');
  assert.deepEqual(points.map((p) => p.value), [40, 45]);
  assert.equal(stats.changeText(points, 'kg').startsWith('Opp 5 kg siden 4. januar'), true);
  assert.match(stats.changeText([...points].reverse(), 'kg'), /^Ned 5 kg/);
  assert.match(stats.changeText([points[0], points[0]], 'kg'), /^Samme som/);
});

test('mål: kg, bare kroppsvekt og tid', () => {
  const bodyweight = [{ sets: entry('utfall', [null, 10], [null, 12]).sets }];
  const mixed = [...bodyweight, { sets: entry('utfall', [8, 10], [8, 10]).sets }];
  assert.deepEqual(stats.measuresFor(getTracked('utfall'), bodyweight), ['reps']);
  assert.deepEqual(stats.measuresFor(getTracked('utfall'), mixed), ['kg', 'volume']);
  assert.deepEqual(stats.measuresFor(getTracked('planke'), []), ['sec']);
  assert.deepEqual(stats.pointsFor('utfall', bodyweight, 'reps').map((p) => p.value), [12]);
  assert.deepEqual(stats.pointsFor('utfall', mixed, 'kg').map((p) => p.value), [8]); // uten vekt utelates
  assert.deepEqual(stats.pointsFor('utfall', mixed, 'volume').map((p) => p.value), [320]); // per side
  assert.deepEqual(stats.pointsFor('planke', [{ sets: entry('planke', [null, null, 30], [null, null, 45]).sets }], 'sec').map((p) => p.value), [45]);
});

test('sett og kg per økt teller ikke oppvarming', () => {
  const s = session('a', 'okt1', at(2027, 1, 4), [entry('oppvarming-bein', [null, null]), entry('kneboy', [40, 10], [40, 10]), entry('utfall', [5, 10])]);
  assert.deepEqual(stats.sessionTotals(s), { sets: 3, kg: 900 });
});

test('historikklinja sier hva hun gjorde, aldri «0 sett»', () => {
  const of = (...entries) => stats.sessionSummary(session('a', 'okt3', at(2027, 1, 8), entries));
  const warmup = entry('oppvarming-gange', [null, null]);
  const interval = entry('intervall-fredag', [null, null]);
  assert.equal(of(warmup, interval), 'Intervaller');
  assert.equal(of(warmup, { ...interval, timerName: 'Pyramide' }), 'Pyramide');
  assert.equal(of(interval, entry('kneboy', [40, 8], [40, 8])), 'Intervaller · 2 sett · 640 kg løftet');
  assert.equal(of(warmup, entry('toying', [null, null])), 'Oppvarming · Nedtrapping og tøying');
  assert.equal(of(), 'Ingen øvelser ført');
});

test('aksen dekker verdiene med høyst tre runde streker', () => {
  for (const [lo, hi] of [[35, 50], [40, 70], [8, 8], [0.5, 1], [1015, 1232.5], [7, 9], [30, 43]]) {
    const ticks = stats.niceTicks(lo, hi);
    assert.ok(ticks.length >= 2 && ticks.length <= 3, `${lo}–${hi}: ${ticks}`);
    assert.ok(ticks[0] <= lo && ticks.at(-1) >= hi && ticks[0] >= 0, `${lo}–${hi}: ${ticks}`);
  }
});

test('sikkerhetskopien får lokal dato i navnet', () => {
  assert.equal(stats.backupName(new Date(2027, 0, 3, 0, 30)), 'gympartner-2027-01-03.json');
});

import test from 'node:test';
import assert from 'node:assert/strict';

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
globalThis.addEventListener = () => {};
const stats = await import('../js/pages/stats.js');
const week = await import('../js/week.js');
const store = await import('../js/store.js');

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

test('tall i alt, for måneden og uker der målet er nådd', () => {
  const sessions = [
    session('a', 'okt1', at(2026, 12, 14)),
    session('b', 'okt2', at(2026, 12, 23)),
    session('c', 'interval', at(2026, 12, 30)),
  ];
  const now = new Date(2027, 0, 1);
  assert.deepEqual(stats.countSummary(sessions, now), { total: 3, month: 0, reached: 0 });
  // To til i uka 28. des.–3. jan. gir mål. Søndag kveld er med, mandag er neste uke.
  const more = [...sessions, session('d', 'okt1', at(2026, 12, 28)), session('e', 'okt3', at(2027, 1, 3, 23)), session('f', 'okt1', at(2027, 1, 4, 0))];
  assert.deepEqual(stats.countSummary(more, now), { total: 6, month: 2, reached: 1 });
  assert.deepEqual(stats.countSummary([], now), { total: 0, month: 0, reached: 0 });
});

test('antall per økt: malenes rekkefølge, så slettede med navnet de hadde, intervaller til slutt', () => {
  const sessions = [
    session('e', 'interval', at(2027, 1, 5)),
    { ...session('d', 'borte', at(2027, 1, 4)), name: 'Armer' },
    { ...session('c', 'okt3', at(2027, 1, 3)), name: 'Gammelt navn' },
    session('b', 'okt1', at(2027, 1, 2)),
    { ...session('a', 'borte', at(2027, 1, 1)), name: 'Overkropp' },
  ].map((s) => ({ name: 'Intervaller', ...s }));
  assert.deepEqual(stats.countKinds(sessions).map((k) => [k.name, k.count]), [['Økt 1', 1], ['Økt 3', 1], ['Armer', 2], ['Intervaller', 1]]);
});

test('alle øvelser i historikken er med, også egne og slettede, men ikke dem som bare hukes av', () => {
  const own = store.saveExercise({ name: 'Farmers walk', type: 'weight', group: 'Armer', each: 'arm' });
  store.deleteExercise(own.id);
  const sessions = [session('a', 'x', at(2027, 1, 4), [
    entry(own.id, [10, 10]), entry('planke', [null, null, 30]), entry('oppvarming', [null, null]), entry('intervaller', [null, null]), entry('kneboy', [40, 10]),
  ])];
  assert.deepEqual(stats.loggedExercises(sessions).map((e) => e.name), ['Knebøy', 'Farmers walk', 'Planke']);
  assert.deepEqual(stats.sessionTotals(sessions[0]), { sets: 3, kg: 600 });
});

test('kalenderuka: mandag til søndag, også søndag kveld, over årsskiftet og når klokka stilles', () => {
  const sessions = [
    session('ny', 'okt1', at(2027, 1, 4, 0)), // mandag like etter midnatt
    session('sent', 'okt3', new Date(2027, 0, 3, 23, 59).toISOString()), // søndag
    session('b', 'okt2', at(2026, 12, 30, 19)),
    session('int', 'interval', at(2026, 12, 30, 20)),
    session('a', 'okt1', at(2026, 12, 28, 0)),
    session('før', 'okt1', new Date(2026, 11, 27, 23, 59).toISOString()),
  ];
  const ids = (date) => week.weekDays(sessions, date).map((d) => d.sessions.map((s) => s.id).join());
  assert.deepEqual(ids(new Date(2027, 0, 1)), ['a', '', 'b,int', '', '', '', 'sent']);
  assert.deepEqual(ids(new Date(2027, 0, 3, 23, 59)), ids(new Date(2026, 11, 28)));
  assert.deepEqual(ids(new Date(2027, 0, 4)), ['ny', '', '', '', '', '', '']);
  for (const date of [new Date(2027, 2, 28), new Date(2027, 9, 31)]) { // sommertid av og på, begge søndager
    const days = week.weekDays([], date).map((d) => d.date);
    assert.ok(days.every((d, i) => d.getDay() === (i + 1) % 7 && d.getHours() === 0));
    assert.equal(days[6].toDateString(), date.toDateString());
  }
});

test('ukenummer og datoer', () => {
  const nr = (...d) => week.weekNumber(new Date(...d));
  assert.deepEqual([nr(2026, 11, 28), nr(2027, 0, 3, 23, 59), nr(2027, 0, 4), nr(2024, 11, 30), nr(2023, 0, 1), nr(2027, 2, 28, 23), nr(2027, 2, 29)], [53, 53, 1, 1, 52, 12, 13]);
  assert.equal(week.weekDates(new Date(2027, 0, 1)), '28. des.–3. jan.');
  assert.equal(week.weekDates(new Date(2026, 11, 20, 23)), '14.–20. des.');
  const now = new Date(2027, 0, 4, 0, 1); // mandag morgen
  assert.deepEqual([now, new Date(2027, 0, 3), new Date(2026, 11, 27)].map((d) => week.weekName(d, now)), ['Denne uka', 'Forrige uke', 'Uke 52']);
  assert.deepEqual([0, 2, 3, 4].map((n) => week.weekCount(n).join(' ')), ['0 av 3 økter', '2 av 3 økter', '3 av 3 økter', '4 økter']);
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
  assert.deepEqual(stats.measuresFor(store.getExercise('utfall'), bodyweight), ['reps']);
  assert.deepEqual(stats.measuresFor(store.getExercise('utfall'), mixed), ['kg', 'volume']);
  assert.deepEqual(stats.measuresFor(store.getExercise('planke'), []), ['sec']);
  assert.deepEqual(stats.pointsFor('utfall', bodyweight, 'reps').map((p) => p.value), [12]);
  assert.deepEqual(stats.pointsFor('utfall', mixed, 'kg').map((p) => p.value), [8]); // uten vekt utelates
  assert.deepEqual(stats.pointsFor('utfall', mixed, 'volume').map((p) => p.value), [640]); // per bein, med en manual i hver hånd
  assert.deepEqual(stats.pointsFor('planke', [{ sets: entry('planke', [null, null, 30], [null, null, 45]).sets }], 'sec').map((p) => p.value), [45]);
});

test('sett og kg per økt teller ikke oppvarming', () => {
  const s = session('a', 'okt1', at(2027, 1, 4), [entry('oppvarming', [null, null]), entry('kneboy', [40, 10], [40, 10]), entry('utfall', [5, 10])]);
  assert.deepEqual(stats.sessionTotals(s), { sets: 3, kg: 1000 }); // utfall: 5 kg i hver hånd, 10 på hvert bein
});

test('historikklinja sier hva hun gjorde, aldri «0 sett»', () => {
  const of = (...entries) => stats.sessionSummary(session('a', 'okt3', at(2027, 1, 8), entries));
  const warmup = entry('oppvarming', [null, null]);
  const interval = entry('intervaller', [null, null]);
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

test('løpetur: tid, tempo, fart og summer', async () => {
  const pace = await import('../js/pace.js');
  const run = pace.readRun({ km: '5,2', h: '', m: '28', s: '15' });
  assert.deepEqual(run, { km: 5.2, sec: 1695 });
  assert.equal(pace.runText(run), '5,2 km · 28:15 · 5:26 per km');
  assert.equal(pace.speedText(run), '11,0');
  assert.equal(pace.pace({ km: 1, sec: 299.7 }), '5:00 per km'); // aldri 4:00 eller 4:60
  assert.equal(pace.runText({ km: 10, sec: 3930 }), '10 km · 1:05:30 · 6:33 per km');
  assert.equal(pace.readRun({ km: '10', h: '', m: '75', s: '' }).sec, 4500);
  assert.equal(pace.readRun({ km: '5', h: '', m: '', s: '' }), null);
  assert.equal(pace.readRun({ km: '', h: '', m: '30', s: '' }), null);

  const runs = [
    { ...session('b', 'run', at(2027, 1, 2)), run: { km: 6, sec: 1800 } },
    session('s', 'okt1', at(2027, 1, 1)),
    { ...session('a', 'run', at(2026, 12, 20)), run: { km: 5.2, sec: 1695 } },
  ];
  assert.deepEqual(stats.runPoints(runs, 'speed').map((p) => p.value), [11, 12]);
  assert.deepEqual(stats.runSummary(runs, new Date(2027, 0, 3)), { total: 11.2, month: 6, longest: 6 });
  assert.equal(stats.sessionSummary(runs[0]), '6 km · 30:00 · 5:00 per km');
  assert.deepEqual(stats.countKinds(runs).map((k) => k.id), ['okt1', 'run']);
});

test('kg per hånd teller begge hendene i det hun har løftet til sammen', () => {
  const one = { startedAt: '2026-12-29T17:00:00.000Z', workoutId: 'okt2', entries: [{ exerciseId: 'bicepscurl', sets: [{ kg: 8, reps: 10, done: true }] }] };
  assert.equal(stats.sessionTotals(one).kg, 160);
  const hands = store.getExercises().filter((e) => e.perHand).map((e) => e.id).sort();
  assert.deepEqual(hands, ['bicepscurl', 'brystroing', 'bulgarsk-utfall', 'hammercurl', 'manualpress', 'omvendt-utfall', 'oppsteg', 'rumensk-manualer', 'sidehev', 'skulderpress', 'utfall']);
});

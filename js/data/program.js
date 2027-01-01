// Øktene hun starter med, skrevet av fra treningsplanen. Hun kan endre dem i appen;
// da ligger hennes versjon i lageret, og denne brukes ikke lenger.
//
// Økt: { id, name, title, day?, footnote?, parts }
// Del: { title, note?, items, rounds?, bonus?, timerId?, plan? }
//   rounds  sirkel: øvelsene gjøres etter hverandre, runde for runde (alle har like mange sett)
//   bonus   frivillig del
//   timerId timeren som går gjennom øvelsene i delen
//   plan    ukeplanen (INTERVAL_PLAN) bestemmer intervallene
// Øvelse i økta: { exerciseId, sets, reps?: [fra, til], sec?: [fra, til], detail?, tip?, timerId? }
//   detail og tip overstyrer teksten i øvelsesbiblioteket

export const WORKOUTS = [
  {
    id: 'okt1',
    name: 'Økt 1',
    day: 'Mandag',
    title: 'Bein og rygg',
    parts: [
      {
        title: 'Styrke',
        items: [
          { exerciseId: 'oppvarming', sets: 1, detail: '5 min rask gange eller sykkel' },
          { exerciseId: 'kneboy', sets: 3, reps: [10, 12], detail: 'Med vekt' },
          { exerciseId: 'rumensk-markloft', sets: 3, reps: [8, 10] },
          { exerciseId: 'utfall', sets: 3, reps: [10, 10] },
          { exerciseId: 'sittende-roing', sets: 3, reps: [10, 12] },
          { exerciseId: 'hip-thrust', sets: 3, reps: [12, 12] },
          { exerciseId: 'planke', sets: 3, sec: [30, 45] },
        ],
      },
    ],
  },
  {
    id: 'okt2',
    name: 'Økt 2',
    day: 'Onsdag',
    title: 'Overkropp, kjerne og mage',
    parts: [
      {
        title: 'Styrke',
        note: 'Én øvelse om gangen',
        items: [
          { exerciseId: 'oppvarming', sets: 1, detail: '5 min armsirkler, lett kondisjon', tip: 'Forbered skuldre og overkropp' },
          { exerciseId: 'benkpress', sets: 3, reps: [10, 10] },
          { exerciseId: 'nedtrekk', sets: 3, reps: [10, 10] },
          { exerciseId: 'tricepspress', sets: 2, reps: [12, 12] },
        ],
      },
      {
        title: 'Sirkel',
        note: '2–3 min pause mellom rundene',
        rounds: true,
        items: [
          { exerciseId: 'skulderpress', sets: 3, reps: [10, 10] },
          { exerciseId: 'fransk-press', sets: 3, reps: [10, 10] },
          { exerciseId: 'bicepscurl', sets: 3, reps: [10, 10] },
          { exerciseId: 'staende-roing', sets: 3, reps: [10, 10] },
        ],
      },
      {
        title: 'Mageøkt',
        note: '4 min pause mellom rundene',
        rounds: true,
        timerId: 'mage',
        items: [
          { exerciseId: 'dead-bug', sets: 2, sec: [40, 40] },
          { exerciseId: 'russian-twist', sets: 2, sec: [40, 40] },
          { exerciseId: 'liggende-benhev', sets: 2, sec: [40, 40] },
          { exerciseId: 'sideplanke', sets: 2, sec: [20, 20] },
        ],
      },
    ],
  },
  {
    id: 'okt3',
    name: 'Økt 3',
    day: 'Fredag/helg',
    title: 'Intervaller og styrke på slutten',
    footnote: 'Teknikk går foran vekt, spesielt på knebøy når du er sliten etter intervallene.',
    parts: [
      {
        title: 'Pyramideintervaller på tredemølle',
        plan: true,
        items: [
          { exerciseId: 'oppvarming', sets: 1, detail: '5 min rolig gange', tip: 'Forbered bein og hjerte/kar' },
          { exerciseId: 'intervaller', sets: 1, timerId: 'plan' },
        ],
      },
      {
        title: 'Avslutt med styrke',
        note: 'Hvis du har overskudd etter intervallene',
        bonus: true,
        items: [
          { exerciseId: 'kneboy', sets: 3, reps: [8, 8], detail: 'Med stang', tip: 'Som mandag. Bruk gjerne litt lettere vekt hvis beina er slitne' },
          { exerciseId: 'hip-thrust', sets: 3, reps: [10, 10], tip: 'Med stang og vekter, som mandag' },
          { exerciseId: 'toying', sets: 1, detail: '5–10 min' },
        ],
      },
    ],
  },
];

/** Egen økt, for når hun vil gjøre noe helt annet. */
export const FREE_WORKOUT = { id: 'fri', name: 'Egen økt', title: 'Egen økt', parts: [{ title: 'Øvelser', items: [] }] };

// Ukeplan for intervallene i økt 3.
export const INTERVAL_PLAN = [
  { weeks: [1, 2], timerId: 'ida' },
  { weeks: [3, 4], timerId: 'ida' },
  { weeks: [5, 6], timerId: 'gerilja' },
  { weeks: [7, 8], timerId: 'pyramide' },
  { weeks: [9, 10], timerId: '4x4' },
];
export const PLAN_WEEKS = 10;
export const planTimerId = (week) => INTERVAL_PLAN.find((p) => p.weeks.includes(week)).timerId;

// Øktene hun starter med, skrevet av fra treningsplanen. Hun kan endre dem i appen;
// da ligger hennes versjon i lageret, og denne brukes ikke lenger.
//
// Økt: { id, name, title, footnote?, parts }
// Del: { title, subtitle?, note?, items, rounds?, bonus?, timerId?, plan? }
//   rounds  sirkel: øvelsene gjøres etter hverandre, runde for runde (alle har like mange sett)
//   bonus   frivillig del
//   timerId timeren som går gjennom øvelsene i delen
//   plan    hun velger blant intervallprogrammene
// Øvelse i økta: { exerciseId, sets, reps?: [fra, til], sec?: [fra, til], detail?, tip?, timerId?, since? }
//   since   da reps eller sekunder i planen ble endret: tallene hun hadde før det, fylles ikke ut
//   detail og tip overstyrer teksten i øvelsesbiblioteket

export const WORKOUTS = [
  {
    id: 'okt1',
    name: 'Økt 1',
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
    title: 'Overkropp, kjerne og mage',
    parts: [
      {
        title: 'Styrke',
        note: 'Én øvelse om gangen',
        items: [
          { exerciseId: 'oppvarming', sets: 1, detail: '5 min armsirkler, lett kondisjon', tip: 'Forbered skuldre og overkropp' },
          { exerciseId: 'benkpress', sets: 3, reps: [10, 10] },
          { exerciseId: 'nedtrekk', sets: 3, reps: [10, 10] },
          { exerciseId: 'tricepspress', sets: 3, reps: [10, 10], since: '2027-01-02T00:00:00.000Z' },
        ],
      },
      {
        title: 'Sirkel',
        subtitle: 'Supersett',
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
    title: 'Intervaller og styrke på slutten',
    footnote: 'Teknikk går foran vekt, spesielt på knebøy når du er sliten etter intervallene.',
    parts: [
      {
        title: 'Intervaller',
        plan: true,
        items: [
          { exerciseId: 'intervaller', sets: 1, timerId: 'plan' },
        ],
      },
      {
        title: 'Avslutt med styrke',
        note: 'Hvis du har overskudd etter intervallene',
        bonus: true,
        items: [
          { exerciseId: 'kneboy', sets: 3, reps: [8, 8], detail: 'Med stang', tip: 'Bruk gjerne litt lettere vekt hvis beina er slitne' },
          { exerciseId: 'hip-thrust', sets: 3, reps: [10, 10], tip: 'Med stang og vekter' },
          { exerciseId: 'toying', sets: 1, detail: '5–10 min' },
        ],
      },
    ],
  },
];

/** Egen økt, for når hun vil gjøre noe helt annet. */
export const FREE_WORKOUT = { id: 'fri', name: 'Egen økt', title: 'Egen økt', parts: [{ title: 'Øvelser', items: [] }] };

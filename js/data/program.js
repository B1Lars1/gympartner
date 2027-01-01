// Treningsprogrammet, skrevet av fra treningsplanen.
//
// Øvelsestyper:
//   weight   kg + reps per sett
//   optional som weight, men kg kan stå tomt (kroppsvekt)
//   time     sekunder per sett
//   check    hukes bare av (oppvarming, tøying)
//   interval hukes av, og lenker til intervalltimeren
//
// `id` er nøkkelen statistikken følger øvelsen på. Samme id i to økter
// (knebøy, hip thrust) gir én felles progresjonskurve.

export const WORKOUTS = [
  {
    id: 'okt1',
    name: 'Økt 1',
    day: 'Mandag',
    title: 'Bein, rygg og intervaller',
    parts: [
      {
        title: 'Styrke',
        exercises: [
          { id: 'oppvarming-bein', name: 'Oppvarming', detail: 'Rask gange eller sykkel', type: 'check', target: '5 min', tip: 'Puls opp, ledd i bevegelse' },
          { id: 'kneboy', name: 'Knebøy', detail: 'Med vekt', type: 'weight', sets: 3, reps: 10, target: '3 × 10–12', tip: 'Øk vekt når 12 reps føles lett' },
          { id: 'rumensk-markloft', name: 'Rumensk markløft', type: 'weight', sets: 3, reps: 8, target: '3 × 8–10', tip: 'Kjenn strekk i baksiden av lår' },
          { id: 'utfall', name: 'Utfall', detail: 'Gående eller stillestående', type: 'optional', sets: 3, reps: 10, perSide: true, target: '3 × 10 per side', tip: 'Kroppsvekt eller manualer' },
          { id: 'sittende-roing', name: 'Sittende roing i kabel', type: 'weight', sets: 3, reps: 10, target: '3 × 10–12', tip: 'Fokus på å klemme skulderbladene' },
          { id: 'hip-thrust', name: 'Hip thrust', type: 'optional', sets: 3, reps: 12, target: '3 × 12', tip: 'Med stang eller kroppsvekt' },
          { id: 'planke', name: 'Planke', type: 'time', sets: 3, sec: 30, target: '3 × 30–45 sek', tip: 'Rett rygg, spent mage' },
        ],
      },
      {
        title: 'Avslutning på tredemølla',
        note: 'Ca. 10 min totalt',
        exercises: [
          { id: 'intervall-mandag', name: 'Intervaller', type: 'interval', timerId: 'mandag', target: '5 × 1 min hardt / 1 min rolig' },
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
        exercises: [
          { id: 'oppvarming-overkropp', name: 'Oppvarming', detail: 'Armsirkler, lett kondisjon', type: 'check', target: '5 min', tip: 'Forbered skuldre og overkropp' },
          { id: 'benkpress', name: 'Benkpress', detail: 'Eller push-up', type: 'optional', sets: 3, reps: 10, target: '3 × 10', tip: 'Bruk knestøtte ved behov' },
          { id: 'nedtrekk', name: 'Nedtrekk i kabel', detail: 'Lat pulldown', type: 'weight', sets: 3, reps: 10, target: '3 × 10', tip: 'Kontrollert bevegelse' },
          { id: 'tricepspress', name: 'Tricepspress i kabel', type: 'weight', sets: 2, reps: 12, target: '2 × 12', tip: 'Albuer inntil kroppen' },
        ],
      },
      {
        title: 'Sirkel',
        note: '4 øvelser etter hverandre, 3 runder, 2–3 min pause mellom rundene',
        rounds: true,
        exercises: [
          { id: 'skulderpress', name: 'Skulderpress med manualer', type: 'weight', sets: 3, reps: 10, target: '10 reps', tip: 'Sittende eller stående' },
          { id: 'fransk-press', name: 'Fransk press', detail: 'Manual bak hodet', type: 'weight', sets: 3, reps: 10, target: '10 reps', tip: 'Stående eller liggende på benk' },
          { id: 'bicepscurl', name: 'Bicepscurl', type: 'weight', sets: 3, reps: 10, target: '10 reps', tip: 'Hold ryggen rett' },
          { id: 'staende-roing', name: 'Stående roing på benk', type: 'weight', sets: 3, reps: 10, perSide: true, target: '10 på hver arm', tip: 'Manualer' },
        ],
      },
      {
        title: 'Mageøkt',
        note: '4 øvelser etter hverandre, 2 runder, 4 min pause mellom rundene',
        rounds: true,
        timerId: 'mage',
        exercises: [
          { id: 'dead-bug', name: 'Dead bug', type: 'time', sets: 2, sec: 40, target: '40 sek', tip: 'Dype kjernemuskler og rett mage' },
          { id: 'russian-twist', name: 'Russian twist', type: 'time', sets: 2, sec: 40, target: '40 sek', tip: 'Skrå mage' },
          { id: 'liggende-benhev', name: 'Liggende benhev', type: 'time', sets: 2, sec: 40, target: '40 sek', tip: 'Nedre mage' },
          { id: 'sideplanke', name: 'Sideplanke på kne', type: 'time', sets: 2, sec: 20, perSide: true, target: '20 sek per side', tip: 'Sidene av magen' },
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
        plan: true, // ukeplanen (INTERVAL_PLAN) bestemmer hvilken timer
        exercises: [
          { id: 'oppvarming-gange', name: 'Oppvarming', detail: 'Rolig gange', type: 'check', target: '5 min', tip: 'Forbered bein og hjerte/kar' },
          { id: 'intervall-fredag', name: 'Ukas intervaller', type: 'interval', timerId: 'plan' },
        ],
      },
      {
        title: 'Avslutt med styrke',
        note: 'Hvis du har overskudd etter intervallene',
        bonus: true, // frivillig del
        exercises: [
          { id: 'kneboy', name: 'Knebøy', detail: 'Med stang', type: 'weight', sets: 3, reps: 8, target: '3 × 8', tip: 'Som mandag. Bruk gjerne litt lettere vekt hvis beina er slitne' },
          { id: 'hip-thrust', name: 'Hip thrust', type: 'optional', sets: 3, reps: 10, target: '3 × 10', tip: 'Med stang og vekter, som mandag' },
          { id: 'toying', name: 'Nedtrapping og tøying', type: 'check', target: '5–10 min', tip: 'Fokus på legger, lår og hofter' },
        ],
      },
    ],
  },
];

// Ukeplan for intervallene i økt 3.
export const INTERVAL_PLAN = [
  { weeks: [1, 2], timerId: 'ida' },
  { weeks: [3, 4], timerId: 'ida' },
  { weeks: [5, 6], timerId: 'gerilja' },
  { weeks: [7, 8], timerId: 'pyramide' },
  { weeks: [9, 10], timerId: '4x4' },
];
export const PLAN_WEEKS = 10;

export const getWorkout = (id) => WORKOUTS.find((w) => w.id === id);
export const exercisesOf = (workout) => workout.parts.flatMap((p) => p.exercises);
export const planTimerId = (week) => INTERVAL_PLAN.find((p) => p.weeks.includes(week)).timerId;

// Øvelser som kan vises i statistikken, én gang hver.
export const TRACKED = [...new Map(
  WORKOUTS.flatMap(exercisesOf)
    .filter((e) => ['weight', 'optional', 'time'].includes(e.type))
    .map((e) => [e.id, e]),
).values()];
export const getTracked = (id) => TRACKED.find((e) => e.id === id);

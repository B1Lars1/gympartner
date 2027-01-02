// Øvelsesbiblioteket.
//
// type:  weight   kg + reps per sett
//        optional som weight, men kg kan stå tomt (egenvekt)
//        time     sekunder per sett
//        check    hukes bare av (oppvarming, tøying)
//        interval hukes av, og lenker til intervalltimeren
// move:  bevegelsen. Øvelser med samme move trener det samme og er alternativer til hverandre.
// also:  andre navn hun kan søke på (body, per bevegelse: ord for kroppsdelen)
// each:  reps eller sekunder gjelder per 'bein', 'arm' eller 'side'
//
// perHand: kg føres per hånd, så «løftet til sammen» teller begge
//
// `id` kobler øvelsen til historikk og statistikk, og må aldri endres.

export const GROUPS = ['Bein', 'Sete', 'Rygg', 'Bryst', 'Skuldre', 'Armer', 'Mage', 'Annet'];

const MOVES = {
  kne: { group: 'Bein', muscles: 'Forside lår og sete', body: 'lår forlår quads framside' },
  hofte: { group: 'Bein', muscles: 'Bakside lår, sete og korsrygg', body: 'lår baklår hamstrings ryggstrekker' },
  ettbein: { group: 'Bein', muscles: 'Lår og sete, ett bein om gangen', body: 'lår forlår rumpe quads' },
  sete: { group: 'Sete', muscles: 'Sete og bakside lår', body: 'rumpe rompe bak glutes setemuskler' },
  ro: { group: 'Rygg', muscles: 'Øvre rygg og bakside skulder', body: 'rygg skulderblad' },
  trekk: { group: 'Rygg', muscles: 'Den brede ryggmuskelen', body: 'rygg lats vinger' },
  press: { group: 'Bryst', muscles: 'Bryst, fremside skulder og triceps', body: 'bryst brystmuskler' },
  skulder: { group: 'Skuldre', muscles: 'Skuldre', body: 'skuldre skulder delta' },
  triceps: { group: 'Armer', muscles: 'Bakside overarm (triceps)', body: 'armer bakside arm' },
  biceps: { group: 'Armer', muscles: 'Fremside overarm (biceps)', body: 'armer fremside arm' },
  kjerne: { group: 'Mage', muscles: 'Dype kjernemuskler og rett mage', body: 'mage magemuskler core' },
  skra: { group: 'Mage', muscles: 'Skrå mage og sidene', body: 'mage magemuskler core skråmuskler' },
  nedre: { group: 'Mage', muscles: 'Nedre mage og hofteleddsbøyere', body: 'mage magemuskler core' },
  annet: { group: 'Annet', muscles: '' },
};

const LIST = [
  // id, navn, type, move, utstyr, resten
  ['kneboy', 'Knebøy', 'weight', 'kne', 'Stang', { tip: 'Øk vekt når 12 reps føles lett', also: 'squat back squat bøy knebøy med stang' }],
  ['goblet-kneboy', 'Knebøy med manual foran', 'weight', 'kne', 'Manual eller kettlebell', { tip: 'Hold vekten tett inntil brystet', also: 'goblet squat' }],
  ['beinpress', 'Beinpress', 'weight', 'kne', 'Apparat', { tip: 'Ikke lås knærne helt på toppen', also: 'leg press' }],
  ['beinspark', 'Beinspark', 'weight', 'kne', 'Apparat', { tip: 'Rolig ned igjen', also: 'leg extension kneekstensjon lårstrekk' }],
  ['kneboy-egenvekt', 'Knebøy uten vekt', 'optional', 'kne', 'Uten utstyr', { tip: 'Rolig ned, kraftig opp', also: 'air squat knebøy uten vekter' }],

  ['rumensk-markloft', 'Rumensk markløft', 'weight', 'hofte', 'Stang', { tip: 'Kjenn strekk i baksiden av lår', also: 'romanian deadlift rdl strake markløft' }],
  ['rumensk-manualer', 'Rumensk markløft med manualer', 'weight', 'hofte', 'Manualer', { perHand: true, tip: 'Før manualene tett langs beina', also: 'dumbbell romanian deadlift rdl' }],
  ['markloft', 'Markløft', 'weight', 'hofte', 'Stang', { tip: 'Rett rygg, press fra med beina', also: 'deadlift mark' }],
  ['larcurl', 'Liggende lårcurl', 'weight', 'hofte', 'Apparat', { tip: 'Hold hoftene nede i benken', also: 'leg curl hamstring curl lårkrøll' }],
  ['rygghev', 'Rygghev', 'optional', 'hofte', 'Ryggbenk', { tip: 'Stopp når kroppen er en rett linje', also: 'back extension hyperextension ryggstrekk' }],

  ['utfall', 'Utfall', 'optional', 'ettbein', 'Manualer eller uten utstyr', { perHand: true, each: 'bein', detail: 'Gående eller stillestående', tip: 'Kroppsvekt eller manualer', also: 'lunges lunge utfallssteg' }],
  ['omvendt-utfall', 'Omvendt utfall', 'optional', 'ettbein', 'Manualer eller uten utstyr', { perHand: true, each: 'bein', tip: 'Steg bakover, mer skånsomt for knærne', also: 'reverse lunge lunges' }],
  ['bulgarsk-utfall', 'Bulgarsk utfall', 'optional', 'ettbein', 'Benk', { perHand: true, each: 'bein', tip: 'Bakerste fot på benken', also: 'bulgarian split squat' }],
  ['oppsteg', 'Oppsteg på kasse', 'optional', 'ettbein', 'Kasse eller benk', { perHand: true, each: 'bein', tip: 'Press fra med foten på kassen', also: 'step up stepup kassesteg' }],

  ['hip-thrust', 'Hip thrust', 'optional', 'sete', 'Benk og stang', { tip: 'Med stang eller kroppsvekt', also: 'hoftehev hofteløft hiptrust' }],
  ['seteloft', 'Seteløft på gulvet', 'optional', 'sete', 'Matte', { tip: 'Klem setet sammen på toppen', also: 'glute bridge hofteløft seteløft bro' }],
  ['ettbeins-seteloft', 'Seteløft på ett bein', 'optional', 'sete', 'Matte', { each: 'bein', tip: 'Hold hoftene i vater', also: 'single leg glute bridge ettbens hofteløft' }],
  ['kabelspark', 'Kabelspark bakover', 'weight', 'sete', 'Kabel', { each: 'bein', tip: 'Liten bevegelse, uten å svaie ryggen', also: 'kickback glute kickback cable kickback' }],

  ['sittende-roing', 'Sittende roing i kabel', 'weight', 'ro', 'Kabel', { tip: 'Fokus på å klemme skulderbladene', also: 'seated row cable row kabelroing' }],
  ['staende-roing', 'Stående roing på benk', 'weight', 'ro', 'Manual og benk', { each: 'arm', tip: 'Manualer', also: 'dumbbell row enarms roing manualroing' }],
  ['stangroing', 'Foroverbøyd roing med stang', 'weight', 'ro', 'Stang', { tip: 'Trekk stanga mot navlen', also: 'barbell row bent over row' }],
  ['brystroing', 'Roing med bryststøtte', 'weight', 'ro', 'Skråbenk og manualer', { perHand: true, tip: 'Brystet hviler mot benken', also: 'chest supported row' }],

  ['nedtrekk', 'Nedtrekk i kabel', 'weight', 'trekk', 'Kabel', { detail: 'Lat pulldown', tip: 'Kontrollert bevegelse', also: 'pulldown lat pulldown latsdrag' }],
  ['pullups-strikk', 'Pull-ups med strikk', 'optional', 'trekk', 'Stang og strikk', { tip: 'Strikken hjelper deg opp', also: 'pullup chins chinups kroppsheving hang ups' }],
  ['strake-nedtrekk', 'Nedtrekk med strake armer', 'weight', 'trekk', 'Kabel', { tip: 'Nesten strake armer hele veien', also: 'straight arm pulldown' }],
  ['pullover', 'Pullover', 'weight', 'trekk', 'Manual og benk', { tip: 'Senk til du kjenner strekk i siden', also: 'pull over' }],

  ['benkpress', 'Benkpress', 'optional', 'press', 'Stang og benk', { detail: 'Eller push-up', tip: 'Bruk knestøtte ved behov', also: 'bench press benk' }],
  ['pushups', 'Push-ups', 'optional', 'press', 'Uten utstyr', { tip: 'Bruk knestøtte ved behov', also: 'pushup armheving armhevninger' }],
  ['manualpress', 'Benkpress med manualer', 'weight', 'press', 'Manualer og benk', { perHand: true, tip: 'Albuene litt ned fra skulderhøyde', also: 'dumbbell bench press' }],
  ['brystpress', 'Brystpress', 'weight', 'press', 'Apparat', { tip: 'Skuldrene ned og bak', also: 'chest press' }],

  ['skulderpress', 'Skulderpress med manualer', 'weight', 'skulder', 'Manualer', { perHand: true, tip: 'Sittende eller stående', also: 'shoulder press military press' }],
  ['skulderpress-apparat', 'Skulderpress i apparat', 'weight', 'skulder', 'Apparat', { tip: 'Hold ryggen inntil puten', also: 'shoulder press' }],
  ['stangpress', 'Skulderpress med stang', 'weight', 'skulder', 'Stang', { tip: 'Stram mage og sete', also: 'overhead press military press militærpress' }],
  ['sidehev', 'Sidehev', 'weight', 'skulder', 'Manualer', { perHand: true, tip: 'Løft til skulderhøyde', also: 'lateral raise side raise' }],

  ['tricepspress', 'Tricepspress i kabel', 'weight', 'triceps', 'Kabel', { tip: 'Albuer inntil kroppen', also: 'triceps pushdown pushdown' }],
  ['fransk-press', 'Fransk press', 'weight', 'triceps', 'Manual', { detail: 'Manual bak hodet', tip: 'Stående eller liggende på benk', also: 'french press skullcrusher triceps extension' }],
  ['kickback', 'Triceps kickback', 'weight', 'triceps', 'Manual og benk', { each: 'arm', tip: 'Hold overarmen i ro', also: 'triceps spark' }],
  ['benkdips', 'Dips på benk', 'optional', 'triceps', 'Benk', { tip: 'Ryggen tett inntil benken', also: 'bench dips dip' }],

  ['bicepscurl', 'Bicepscurl', 'weight', 'biceps', 'Manualer', { perHand: true, tip: 'Hold ryggen rett', also: 'biceps curl krøll' }],
  ['hammercurl', 'Hammercurl', 'weight', 'biceps', 'Manualer', { perHand: true, tip: 'Håndflatene mot hverandre', also: 'hammer curl' }],
  ['kabelcurl', 'Bicepscurl i kabel', 'weight', 'biceps', 'Kabel', { tip: 'Albuene i ro inntil kroppen', also: 'cable curl' }],
  ['stangcurl', 'Bicepscurl med stang', 'weight', 'biceps', 'Stang', { tip: 'Ikke sving med kroppen', also: 'barbell curl' }],

  ['planke', 'Planke', 'time', 'kjerne', 'Matte', { tip: 'Rett rygg, spent mage', also: 'plank' }],
  ['dead-bug', 'Dead bug', 'time', 'kjerne', 'Matte', { tip: 'Dype kjernemuskler og rett mage', also: 'død bille' }],
  ['bird-dog', 'Bird dog', 'time', 'kjerne', 'Matte', { tip: 'Motsatt arm og bein, rolig', also: 'firfotstående diagonalhev' }],
  ['situps', 'Sit-ups', 'optional', 'kjerne', 'Matte', { tip: 'Rull opp, ikke rykk i nakken', also: 'situp magebøy sit up crunch' }],

  ['russian-twist', 'Russian twist', 'time', 'skra', 'Matte', { tip: 'Skrå mage', also: 'russisk vri' }],
  ['sideplanke', 'Sideplanke på kne', 'time', 'skra', 'Matte', { each: 'side', tip: 'Sidene av magen', also: 'side plank' }],
  ['sykkelcrunch', 'Sykkelcrunch', 'time', 'skra', 'Matte', { tip: 'Albue mot motsatt kne', also: 'bicycle crunch sykkel' }],
  ['kabelrotasjon', 'Rotasjon i kabel', 'weight', 'skra', 'Kabel', { each: 'side', tip: 'Vri fra overkroppen, hoftene i ro', also: 'woodchopper cable twist' }],

  ['liggende-benhev', 'Liggende benhev', 'time', 'nedre', 'Matte', { tip: 'Nedre mage', also: 'leg raise beinhev' }],
  ['omvendt-crunch', 'Omvendt crunch', 'time', 'nedre', 'Matte', { tip: 'Rull bekkenet opp fra gulvet', also: 'reverse crunch' }],
  ['fjellklatrer', 'Fjellklatrer', 'time', 'nedre', 'Uten utstyr', { tip: 'Kneet mot brystet, hoftene lavt', also: 'mountain climber' }],

  ['oppvarming', 'Oppvarming', 'check', 'annet', '', { tip: 'Puls opp, ledd i bevegelse', also: 'warmup', ideas: ['5 min på tredemølle', '5 min på sykkel', '5 min på romaskin', '5 min på ellipsemaskin'] }],
  ['intervaller', 'Intervaller', 'interval', 'annet', 'Tredemølle', { also: 'løping tredemølle sykkel cardio kondisjon' }],
  ['toying', 'Nedtrapping og tøying', 'check', 'annet', '', { tip: 'Fokus på legger, lår og hofter', also: 'stretching uttøying cooldown', ideas: ['5 min rolig gange', '5 min tøying', '10 min tøying'] }],
];

/** Ferdige øvelser: { id, name, type, move, group, muscles, body?, gear, each?, perHand?, detail?, tip?, also? } */
export const LIBRARY = LIST.map(([id, name, type, move, gear, rest]) => ({ id, name, type, move, ...MOVES[move], gear, ...rest }));

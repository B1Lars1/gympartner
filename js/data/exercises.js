// Øvelsesbiblioteket.
//
// type:  weight   kg + reps per sett
//        optional som weight, men kg kan stå tomt (egenvekt)
//        time     sekunder per sett
//        check    hukes bare av (oppvarming, tøying)
//        interval hukes av, og lenker til intervalltimeren
// move:  bevegelsen. Øvelser med samme move trener det samme og er alternativer til hverandre.
// each:  reps eller sekunder gjelder per 'bein', 'arm' eller 'side'
//
// `id` kobler øvelsen til historikk og statistikk, og må aldri endres.

export const GROUPS = ['Bein', 'Sete', 'Rygg', 'Bryst', 'Skuldre', 'Armer', 'Mage', 'Annet'];

const MOVES = {
  kne: { group: 'Bein', muscles: 'Forside lår og sete' },
  hofte: { group: 'Bein', muscles: 'Bakside lår, sete og korsrygg' },
  ettbein: { group: 'Bein', muscles: 'Lår og sete, ett bein om gangen' },
  sete: { group: 'Sete', muscles: 'Sete og bakside lår' },
  ro: { group: 'Rygg', muscles: 'Øvre rygg og bakside skulder' },
  trekk: { group: 'Rygg', muscles: 'Den brede ryggmuskelen' },
  press: { group: 'Bryst', muscles: 'Bryst, fremside skulder og triceps' },
  skulder: { group: 'Skuldre', muscles: 'Skuldre' },
  triceps: { group: 'Armer', muscles: 'Bakside overarm (triceps)' },
  biceps: { group: 'Armer', muscles: 'Fremside overarm (biceps)' },
  kjerne: { group: 'Mage', muscles: 'Dype kjernemuskler og rett mage' },
  skra: { group: 'Mage', muscles: 'Skrå mage og sidene' },
  nedre: { group: 'Mage', muscles: 'Nedre mage og hofteleddsbøyere' },
  annet: { group: 'Annet', muscles: '' },
};

const LIST = [
  // id, navn, type, move, utstyr, resten
  ['kneboy', 'Knebøy', 'weight', 'kne', 'Stang', { tip: 'Øk vekt når 12 reps føles lett' }],
  ['goblet-kneboy', 'Knebøy med manual foran', 'weight', 'kne', 'Manual eller kettlebell', { tip: 'Hold vekten tett inntil brystet' }],
  ['beinpress', 'Beinpress', 'weight', 'kne', 'Apparat', { tip: 'Ikke lås knærne helt på toppen' }],
  ['beinspark', 'Beinspark', 'weight', 'kne', 'Apparat', { tip: 'Rolig ned igjen' }],
  ['kneboy-egenvekt', 'Knebøy uten vekt', 'optional', 'kne', 'Uten utstyr', { tip: 'Rolig ned, kraftig opp' }],

  ['rumensk-markloft', 'Rumensk markløft', 'weight', 'hofte', 'Stang', { tip: 'Kjenn strekk i baksiden av lår' }],
  ['rumensk-manualer', 'Rumensk markløft med manualer', 'weight', 'hofte', 'Manualer', { tip: 'Før manualene tett langs beina' }],
  ['markloft', 'Markløft', 'weight', 'hofte', 'Stang', { tip: 'Rett rygg, press fra med beina' }],
  ['larcurl', 'Liggende lårcurl', 'weight', 'hofte', 'Apparat', { tip: 'Hold hoftene nede i benken' }],
  ['rygghev', 'Rygghev', 'optional', 'hofte', 'Ryggbenk', { tip: 'Stopp når kroppen er en rett linje' }],

  ['utfall', 'Utfall', 'optional', 'ettbein', 'Manualer eller uten utstyr', { each: 'bein', detail: 'Gående eller stillestående', tip: 'Kroppsvekt eller manualer' }],
  ['omvendt-utfall', 'Omvendt utfall', 'optional', 'ettbein', 'Manualer eller uten utstyr', { each: 'bein', tip: 'Steg bakover, mer skånsomt for knærne' }],
  ['bulgarsk-utfall', 'Bulgarsk utfall', 'optional', 'ettbein', 'Benk', { each: 'bein', tip: 'Bakerste fot på benken' }],
  ['oppsteg', 'Oppsteg på kasse', 'optional', 'ettbein', 'Kasse eller benk', { each: 'bein', tip: 'Press fra med foten på kassen' }],

  ['hip-thrust', 'Hip thrust', 'optional', 'sete', 'Benk og stang', { tip: 'Med stang eller kroppsvekt' }],
  ['seteloft', 'Seteløft på gulvet', 'optional', 'sete', 'Matte', { tip: 'Klem setet sammen på toppen' }],
  ['ettbeins-seteloft', 'Seteløft på ett bein', 'optional', 'sete', 'Matte', { each: 'bein', tip: 'Hold hoftene i vater' }],
  ['kabelspark', 'Kabelspark bakover', 'weight', 'sete', 'Kabel', { each: 'bein', tip: 'Liten bevegelse, uten å svaie ryggen' }],

  ['sittende-roing', 'Sittende roing i kabel', 'weight', 'ro', 'Kabel', { tip: 'Fokus på å klemme skulderbladene' }],
  ['staende-roing', 'Stående roing på benk', 'weight', 'ro', 'Manual og benk', { each: 'arm', tip: 'Manualer' }],
  ['stangroing', 'Foroverbøyd roing med stang', 'weight', 'ro', 'Stang', { tip: 'Trekk stanga mot navlen' }],
  ['brystroing', 'Roing med bryststøtte', 'weight', 'ro', 'Skråbenk og manualer', { tip: 'Brystet hviler mot benken' }],

  ['nedtrekk', 'Nedtrekk i kabel', 'weight', 'trekk', 'Kabel', { detail: 'Lat pulldown', tip: 'Kontrollert bevegelse' }],
  ['pullups-strikk', 'Pull-ups med strikk', 'optional', 'trekk', 'Stang og strikk', { tip: 'Strikken hjelper deg opp' }],
  ['strake-nedtrekk', 'Nedtrekk med strake armer', 'weight', 'trekk', 'Kabel', { tip: 'Nesten strake armer hele veien' }],
  ['pullover', 'Pullover', 'weight', 'trekk', 'Manual og benk', { tip: 'Senk til du kjenner strekk i siden' }],

  ['benkpress', 'Benkpress', 'optional', 'press', 'Stang og benk', { detail: 'Eller push-up', tip: 'Bruk knestøtte ved behov' }],
  ['pushups', 'Push-ups', 'optional', 'press', 'Uten utstyr', { tip: 'Bruk knestøtte ved behov' }],
  ['manualpress', 'Benkpress med manualer', 'weight', 'press', 'Manualer og benk', { tip: 'Albuene litt ned fra skulderhøyde' }],
  ['brystpress', 'Brystpress', 'weight', 'press', 'Apparat', { tip: 'Skuldrene ned og bak' }],

  ['skulderpress', 'Skulderpress med manualer', 'weight', 'skulder', 'Manualer', { tip: 'Sittende eller stående' }],
  ['skulderpress-apparat', 'Skulderpress i apparat', 'weight', 'skulder', 'Apparat', { tip: 'Hold ryggen inntil puten' }],
  ['stangpress', 'Skulderpress med stang', 'weight', 'skulder', 'Stang', { tip: 'Stram mage og sete' }],
  ['sidehev', 'Sidehev', 'weight', 'skulder', 'Manualer', { tip: 'Løft til skulderhøyde' }],

  ['tricepspress', 'Tricepspress i kabel', 'weight', 'triceps', 'Kabel', { tip: 'Albuer inntil kroppen' }],
  ['fransk-press', 'Fransk press', 'weight', 'triceps', 'Manual', { detail: 'Manual bak hodet', tip: 'Stående eller liggende på benk' }],
  ['kickback', 'Triceps kickback', 'weight', 'triceps', 'Manual og benk', { each: 'arm', tip: 'Hold overarmen i ro' }],
  ['benkdips', 'Dips på benk', 'optional', 'triceps', 'Benk', { tip: 'Ryggen tett inntil benken' }],

  ['bicepscurl', 'Bicepscurl', 'weight', 'biceps', 'Manualer', { tip: 'Hold ryggen rett' }],
  ['hammercurl', 'Hammercurl', 'weight', 'biceps', 'Manualer', { tip: 'Håndflatene mot hverandre' }],
  ['kabelcurl', 'Bicepscurl i kabel', 'weight', 'biceps', 'Kabel', { tip: 'Albuene i ro inntil kroppen' }],
  ['stangcurl', 'Bicepscurl med stang', 'weight', 'biceps', 'Stang', { tip: 'Ikke sving med kroppen' }],

  ['planke', 'Planke', 'time', 'kjerne', 'Matte', { tip: 'Rett rygg, spent mage' }],
  ['dead-bug', 'Dead bug', 'time', 'kjerne', 'Matte', { tip: 'Dype kjernemuskler og rett mage' }],
  ['bird-dog', 'Bird dog', 'time', 'kjerne', 'Matte', { tip: 'Motsatt arm og bein, rolig' }],
  ['situps', 'Sit-ups', 'optional', 'kjerne', 'Matte', { tip: 'Rull opp, ikke rykk i nakken' }],

  ['russian-twist', 'Russian twist', 'time', 'skra', 'Matte', { tip: 'Skrå mage' }],
  ['sideplanke', 'Sideplanke på kne', 'time', 'skra', 'Matte', { each: 'side', tip: 'Sidene av magen' }],
  ['sykkelcrunch', 'Sykkelcrunch', 'time', 'skra', 'Matte', { tip: 'Albue mot motsatt kne' }],
  ['kabelrotasjon', 'Rotasjon i kabel', 'weight', 'skra', 'Kabel', { each: 'side', tip: 'Vri fra overkroppen, hoftene i ro' }],

  ['liggende-benhev', 'Liggende benhev', 'time', 'nedre', 'Matte', { tip: 'Nedre mage' }],
  ['omvendt-crunch', 'Omvendt crunch', 'time', 'nedre', 'Matte', { tip: 'Rull bekkenet opp fra gulvet' }],
  ['fjellklatrer', 'Fjellklatrer', 'time', 'nedre', 'Uten utstyr', { tip: 'Kneet mot brystet, hoftene lavt' }],

  ['oppvarming', 'Oppvarming', 'check', 'annet', '', { tip: 'Puls opp, ledd i bevegelse' }],
  ['intervaller', 'Intervaller', 'interval', 'annet', 'Tredemølle', {}],
  ['toying', 'Nedtrapping og tøying', 'check', 'annet', '', { tip: 'Fokus på legger, lår og hofter' }],
];

/** Ferdige øvelser: { id, name, type, move, group, muscles, gear, each?, detail?, tip? } */
export const LIBRARY = LIST.map(([id, name, type, move, gear, rest]) => ({ id, name, type, move, ...MOVES[move], gear, ...rest }));

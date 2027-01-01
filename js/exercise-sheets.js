// Ark for øvelser: slik gjøres den, velg øvelse, finn et alternativ, lag egen.

import { GROUPS } from './data/exercises.js';
import { HOWTO } from './data/howto.js';
import { figure } from './figures.js';
import { alternativesTo, deleteExercise, getExercise, getExercises, getSessions, isLogged, isOwnExercise, lastSaveOk, saveExercise } from './store.js';
import { h, icon, sheet } from './ui.js';

const RECENT = 4;

/** Til sammenligning av navn: uten hensyn til store bokstaver, bindestrek og mellomrom. */
const plain = (text) => text.toLowerCase().replace(/[-–\s]+/g, ' ').trim();

/** Ark med lukkekryss. Fokus på tittelen, så VoiceOver begynner der og tastaturet blir nede. */
function openSheet({ name, onopen, ...options }) {
  return sheet({
    ...options,
    onopen: (dlg) => {
      dlg.classList.add('ex-sheet', name);
      dlg.append(h('button', { type: 'button', class: 'icon-btn ex-close', 'aria-label': 'Lukk', onclick: () => dlg.close() }, icon('close')));
      const title = dlg.querySelector('h2');
      title.tabIndex = -1;
      title.focus();
      onopen?.(dlg);
    },
  });
}

const stills = new Map(); // ferdige småbilder, så søket ikke tegner dem på nytt for hver bokstav
/** Øvelser uten tegning, som hennes egne, får forbokstaven. */
function thumbnail({ id, name }) {
  if (!stills.has(id)) stills.set(id, figure(id, { still: true }));
  return h('span', { class: 'ex-art', 'aria-hidden': 'true' }, stills.get(id)?.cloneNode(true) ?? name[0]);
}

/** Rad med bilde, navn og utstyr. Har hun øvelsen i økta fra før, kan den ikke velges. */
function row(ex, { taken, onpick, oninfo }) {
  return h('li', { class: 'ex-row' },
    h('button', { type: 'button', class: 'ex-pick', disabled: taken, onclick: () => onpick(ex.id) },
      thumbnail(ex),
      h('span', { class: 'ex-text' },
        h('span', { class: 'ex-name' }, ex.name),
        h('span', { class: 'ex-gear' }, taken ? 'Er i økta' : ex.gear || (isOwnExercise(ex.id) && ex.group)))),
    h('button', { type: 'button', class: 'icon-btn ex-info', 'aria-label': `Slik gjør du ${ex.name}`, onclick: () => oninfo(ex.id) }, icon('figure')));
}

// ---------- Slik gjør du ----------

export async function showHowTo(exerciseId) {
  const ex = getExercise(exerciseId);
  const own = isOwnExercise(exerciseId) && !ex.deleted;
  const art = figure(exerciseId);
  const steps = HOWTO[exerciseId] ?? [];
  const facts = [['Trener', ex.muscles || (ex.group !== 'Annet' && ex.group)], ['Utstyr', ex.gear]].filter(([, text]) => text);
  const choice = await openSheet({
    title: ex.name,
    name: 'howto',
    body: [
      art && h('div', { class: 'howto-art' }, art),
      steps.length > 0 && h('ol', { class: 'howto-steps' }, steps.map((step) => h('li', {}, step))),
      ex.tip && h('p', { class: 'howto-tip' }, ex.tip),
      facts.length > 0 && h('dl', { class: 'howto-facts' }, facts.map(([name, text]) => h('div', {}, h('dt', {}, name), h('dd', {}, text)))),
      own && !steps.length && h('p', { class: 'howto-own' }, 'Øvelsen har du laget selv.'),
    ],
    actions: own ? [{ label: 'Endre øvelsen', value: 'edit' }, { label: 'Slett øvelsen', value: 'delete', kind: 'danger' }] : [],
  });
  if (choice === 'edit') await exerciseForm(ex);
  if (choice === 'delete') await confirmDelete(ex);
}

async function confirmDelete(ex) {
  const ok = await sheet({
    title: `Slette ${ex.name}?`,
    body: 'Den forsvinner fra lista over øvelser. I øktene og historikken din blir den stående.',
    actions: [{ label: 'Slett', value: true, kind: 'danger' }, { label: 'Avbryt', kind: 'plain' }],
  });
  if (ok) deleteExercise(ex.id);
}

// ---------- Velg øvelse ----------

/** Det hun sist har trent, og som ikke er i økta fra før. */
function recentExercises(exclude) {
  const ids = new Set(getSessions().flatMap((s) => s.entries.map((e) => e.exerciseId)));
  const known = new Map(getExercises().map((ex) => [ex.id, ex]));
  return [...ids].filter((id) => known.has(id) && isLogged(known.get(id)) && !isOwnExercise(id) && !exclude.includes(id))
    .slice(0, RECENT).map((id) => known.get(id));
}

export async function pickExercise({ title = 'Velg øvelse', exclude = [] } = {}) {
  let picked = null;
  let group = null;
  let dialog;
  const pick = (id) => { picked = id; dialog.close(); };
  const info = async (id) => { await showHowTo(id); if (isOwnExercise(id)) draw(); };
  const create = async () => {
    const ex = await exerciseForm({ name: search.value.trim(), group }, exclude);
    if (ex) pick(ex.id);
  };

  const search = h('input', {
    class: 'input', type: 'search', placeholder: 'Søk etter øvelse eller utstyr', 'aria-label': 'Søk etter øvelse eller utstyr',
    autocomplete: 'off', autocorrect: 'off', spellcheck: 'false', enterkeyhint: 'search',
    oninput: () => { group = null; draw(); list.scrollTop = 0; },
    onkeydown: (e) => { if (e.key === 'Enter') search.blur(); },
  });
  const filter = h('div', { class: 'ex-groups', role: 'group', 'aria-label': 'Muskelgruppe' }, [null, ...GROUPS].map((g) => h('button', {
    type: 'button',
    onclick: (e) => {
      group = g;
      search.value = '';
      draw();
      list.scrollTop = 0;
      e.currentTarget.scrollIntoView({ inline: 'center', block: 'nearest' });
    },
  }, g ?? 'Alle')));
  const list = h('div', { class: 'ex-list' });
  const status = h('p', { class: 'sr-only', role: 'status' });

  const draw = () => {
    const words = plain(search.value).split(' ').filter(Boolean);
    const all = getExercises();
    const hits = all.filter((ex) => {
      const text = plain([ex.name, ex.group, ex.muscles, ex.gear].join(' '));
      return (!group || ex.group === group) && words.every((w) => text.includes(w));
    });
    [...filter.children].forEach((b, i) => b.setAttribute('aria-pressed', String(group === ([null, ...GROUPS][i]))));
    status.textContent = words.length ? `${hits.length} øvelser` : '';
    // Uten søk og gruppe ligger hennes egne øverst, og da ikke i muskelgruppen i tillegg.
    const own = all.filter((ex) => isOwnExercise(ex.id)).reverse();
    const front = !group && !words.length;
    const sections = [
      ...(front ? [['Dine øvelser', own], ['Brukt nylig', recentExercises(exclude)]] : []),
      ...GROUPS.map((g) => [g, hits.filter((ex) => ex.group === g && !(front && own.some((o) => o.id === ex.id)))]),
    ];
    const isNew = words.length > 0 && !all.some((ex) => plain(ex.name) === plain(search.value));
    list.replaceChildren(
      ...sections.filter(([, found]) => found.length).map(([g, found]) => h('section', {},
        h('h3', {}, g),
        h('ul', {}, found.map((ex) => row(ex, { taken: exclude.includes(ex.id), onpick: pick, oninfo: info }))))),
      h('div', { class: 'ex-own' },
        !hits.length && h('p', {}, 'Fant ingen øvelse med det navnet. Lag den selv, så ligger den øverst her neste gang.'),
        h('button', { type: 'button', class: 'btn btn-block btn-outline', onclick: create }, icon('plus'), isNew ? `Lag «${search.value.trim()}»` : 'Lag egen øvelse')));
  };
  draw();

  // Tastaturet legger seg over arket på iPhone. Da skal resten av lista fortsatt kunne rulles fram.
  const viewport = window.visualViewport;
  const fit = () => dialog.style.setProperty('--keyboard', `${Math.max(0, innerHeight - viewport.height - viewport.offsetTop)}px`);
  await openSheet({
    title, name: 'ex-picker', body: [search, filter, list, status],
    onopen: (dlg) => { dialog = dlg; viewport?.addEventListener('resize', fit); },
  });
  viewport?.removeEventListener('resize', fit);
  return picked;
}

// ---------- Alternativer ----------

export async function pickAlternative(exerciseId, { exclude = [] } = {}) {
  const ex = getExercise(exerciseId);
  const other = () => pickExercise({ title: `Bytt ut ${ex.name}`, exclude: [...exclude, exerciseId] });
  const alternatives = alternativesTo(exerciseId);
  if (!alternatives.length) return other();

  let picked = null;
  let dialog;
  const pick = (id) => { picked = id; dialog.close(); };
  const trains = ex.muscles || ex.group;
  await openSheet({
    title: `Alternativer til ${ex.name}`,
    name: 'ex-alternatives',
    body: [
      h('p', {}, `Trener det samme: ${trains[0].toLowerCase()}${trains.slice(1)}`),
      h('ul', {}, alternatives.map((alt) => row(alt, { taken: exclude.includes(alt.id), onpick: pick, oninfo: showHowTo }))),
      h('button', { type: 'button', class: 'btn btn-block btn-outline', onclick: async () => { const id = await other(); if (id) pick(id); } }, 'Velg en annen øvelse'),
    ],
    onopen: (dlg) => { dialog = dlg; },
  });
  return picked;
}

// ---------- Egen øvelse ----------

const TYPES = [['weight', 'Kg og reps'], ['optional', 'Reps, med eller uten kg'], ['time', 'Sekunder']];
const EACH = [[null, 'Samlet'], ['bein', 'Per bein'], ['arm', 'Per arm'], ['side', 'Per side']];

/**
 * Lager en ny øvelse, eller endrer navn og muskelgruppe på en hun har. Finnes navnet fra før, kan hun velge den i stedet.
 * Resolver med øvelsen, eller null.
 */
async function exerciseForm(exercise, exclude = []) {
  const draft = { type: 'weight', ...exercise, group: exercise.group ?? GROUPS[0] };
  let saved = null;
  let dialog;
  const choices = (label, key, options) => {
    const buttons = options.map(([value, text]) => h('button', {
      type: 'button', 'aria-pressed': String((draft[key] ?? null) === value),
      onclick: (e) => {
        draft[key] = value ?? undefined;
        buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      },
    }, text));
    return h('div', { class: 'ex-field' }, h('p', { class: 'label' }, label),
      h('div', { class: 'ex-choices', role: 'group', 'aria-label': label, style: { '--columns': options.length === 3 ? 1 : 4 } }, buttons));
  };
  const fail = (...text) => { error.replaceChildren(...text); error.hidden = false; name.focus(); return false; };
  const save = () => {
    draft.name = name.value.trim().replace(/^./, (c) => c.toUpperCase());
    if (!draft.name) return fail('Gi øvelsen et navn.');
    const twin = getExercises().find((e) => e.id !== draft.id && plain(e.name) === plain(draft.name));
    if (twin && (draft.id || exclude.includes(twin.id))) return fail(`${twin.name} finnes fra før${draft.id ? '' : ', og er i økta'}.`);
    if (twin) {
      return fail(`${twin.name} finnes fra før. `, h('button', {
        type: 'button', class: 'ex-twin', onclick: () => { saved = twin; dialog.close(); },
      }, 'Bruk den'));
    }
    saved = saveExercise(draft);
    return lastSaveOk() || fail('Telefonen fikk ikke lagret øvelsen. Frigjør plass og prøv igjen.');
  };
  const name = h('input', {
    class: 'input', type: 'text', id: 'ex-name', maxlength: 50, value: draft.name ?? '', autocomplete: 'off', enterkeyhint: 'done',
    'aria-describedby': 'ex-error', oninput: () => { error.hidden = true; }, onkeydown: (e) => { if (e.key === 'Enter') name.blur(); },
  });
  const error = h('p', { class: 'ex-error', id: 'ex-error', role: 'alert', hidden: true });
  await openSheet({
    title: draft.id ? 'Endre øvelsen' : 'Egen øvelse',
    name: 'ex-form',
    body: [
      h('div', { class: 'ex-field' }, h('label', { class: 'label', for: 'ex-name' }, 'Navn'), name, error),
      !draft.id && choices('Hva vil du skrive ned?', 'type', TYPES), // tallene i historikken henger på typen
      choices('Muskelgruppe', 'group', GROUPS.map((g) => [g, g])),
      choices('Hvordan teller du?', 'each', EACH),
    ],
    actions: [{ label: draft.id ? 'Lagre' : 'Lag øvelsen', kind: 'primary', onclick: save }],
    onopen: (dlg) => { dialog = dlg; },
  });
  return saved;
}

// Lag eller endre en fast økt (øktmal). Alt lagres med en gang, og kan angres.

import { WORKOUTS } from '../data/program.js';
import { pickAlternative, pickExercise } from '../exercise-sheets.js';
import {
  defaultItem, getDraft, getExercise, getTimer, getTimers, getWorkout, getWorkouts, isLogged, lastSaveOk, saveWorkout, setWorkouts, targetText,
} from '../store.js';
import { h, icon, sheet, toast } from '../ui.js';

const MAX_SETS = 20;
const facts = (...list) => list.filter(Boolean).join(' · ');

/** Likt innhold, uansett rekkefølgen på feltene. */
const sorted = (key, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v);
const same = (a, b) => JSON.stringify(a, sorted) === JSON.stringify(b, sorted);

// Kom hun hit fra en annen side i appen, skal «Ferdig» føre tilbake dit.
let cameFrom = null;
window.addEventListener('hashchange', (e) => {
  const old = new URL(e.oldURL).hash;
  if (!old.startsWith('#rediger')) cameFrom = old;
});
const leave = () => { if (cameFrom) history.back(); else location.replace('#ny'); };

function freeName() {
  const names = getWorkouts().map((w) => w.name);
  let n = names.length + 1;
  while (names.includes(`Økt ${n}`)) n++;
  return `Økt ${n}`;
}

export function editPage(root, workoutId) {
  document.querySelector('.toast')?.remove(); // en «Angre» herfra ville endret økta bak ryggen på denne siden
  const original = workoutId === 'ny' ? null : getWorkouts().find((w) => w.id === workoutId);
  if (!original && workoutId !== 'ny') { location.replace('#ny'); return undefined; }

  let workout = structuredClone(original) ?? { name: '', title: '', parts: [{ title: 'Øvelser', items: [] }] };
  const unnamed = original?.name ?? freeName();
  const builtIn = WORKOUTS.find((w) => w.id === workoutId);
  let open = null; // øvelsen som er foldet ut
  let deleted = false;

  const body = h('div');
  const status = h('p', { class: 'sr-only', role: 'status' });
  const undo = h('button', { type: 'button', class: 'ed-quiet', onclick: () => replaceAll(original, 'Endringene er angret') }, 'Angre endringene');
  const reset = h('button', { type: 'button', class: 'ed-quiet', onclick: () => replaceAll(builtIn, `${builtIn.name} er som den var fra start`) }, 'Tilbakestill til opprinnelig');
  const changed = () => Boolean(original) && !same(workout, original);

  const showWays = () => {
    undo.hidden = !changed();
    reset.hidden = !builtIn || same(workout, builtIn);
  };

  const save = () => {
    for (const part of workout.parts) {
      if (part.items.some((x) => x.timerId === 'plan')) part.plan = true; else delete part.plan;
    }
    const { id } = saveWorkout({ ...workout, name: workout.name.trim() || unnamed });
    workout.id = id;
    showAddress();
    showWays();
    if (!lastSaveOk()) toast('Telefonen fikk ikke lagret endringen. Frigjør plass og prøv igjen.', undefined, 7000);
  };

  /** En ny økt får sin egen adresse. Et åpent ark har et eget steg i historikken, så da venter vi til det er lukket. */
  const showAddress = () => {
    body.querySelector('.ed-more').hidden = false;
    if (location.hash === '#rediger-ny' && !history.state?.sheet) history.replaceState(null, '', `#rediger-${workout.id}`);
  };

  const replaceAll = (version, message) => {
    const before = workout;
    const use = (w) => { workout = structuredClone(w); open = null; save(); redraw(); };
    use(version);
    toast(message, { label: 'Gjør om', onclick: () => use(before) });
  };

  /** Tegner alt på nytt, men lar elementet med data-at=focus stå stille på skjermen og beholde fokus. */
  const redraw = (focus) => {
    const find = () => focus && body.querySelector(`[data-at="${focus}"]`);
    const before = find()?.getBoundingClientRect().top;
    fill();
    if (workout.id) showAddress();
    const el = find();
    if (!el) return;
    el.focus({ preventScroll: true });
    if (before != null) window.scrollBy(0, el.getBoundingClientRect().top - before);
    el.closest('.ed-item')?.scrollIntoView({ block: 'nearest' });
  };

  const taken = () => workout.parts.flatMap((p) => p.items.map((x) => x.exerciseId));
  const roundsOf = (part) => Math.max(0, ...part.items.filter((x) => isLogged(getExercise(x.exerciseId))).map((x) => x.sets));
  const setRounds = (part, n) => part.items.forEach((x) => { if (isLogged(getExercise(x.exerciseId))) x.sets = n; });

  // ---------- Én øvelse ----------

  const itemView = (part, p, i) => {
    const item = part.items[i];
    const { exerciseId: id } = item;
    const ex = getExercise(id);
    const isOpen = open === id;
    const goal = h('span', { class: 'ed-goal num' });
    const showGoal = () => {
      const timer = item.timerId === 'plan' ? 'Velges hver gang' : getTimer(item.timerId)?.name;
      goal.textContent = facts(targetText(item), item.detail ?? ex.detail, timer);
    };
    const update = () => { showGoal(); save(); };
    showGoal();

    const first = p === 0 && i === 0;
    const last = p === workout.parts.length - 1 && i === part.items.length - 1;
    const move = (dir) => {
      if (dir < 0 ? first : last) return;
      const inPart = part.items[i + dir];
      const to = inPart ? part : workout.parts[p + dir];
      const rounds = roundsOf(to);
      part.items.splice(i, 1);
      to.items.splice(inPart ? i + dir : (dir < 0 ? to.items.length : 0), 0, item);
      if (to.rounds && rounds && isLogged(ex)) item.sets = rounds;
      save();
      redraw(`${dir < 0 ? 'up' : 'down'}-${id}`);
      status.textContent = `${ex.name} er nå nummer ${to.items.indexOf(item) + 1} av ${to.items.length} i ${to.title}`;
    };
    const swap = async () => {
      const next = await pickAlternative(id, { exclude: taken().filter((x) => x !== id) });
      if (!next) return;
      const fresh = { ...defaultItem(next, isLogged(ex) ? item : undefined), ...intervalsFor(next) };
      if (part.rounds && isLogged(getExercise(next))) fresh.sets = roundsOf(part) || 3;
      part.items[i] = fresh;
      open = next;
      save();
      redraw(`row-${next}`);
    };
    const remove = () => {
      part.items.splice(i, 1);
      open = null;
      save();
      redraw();
      toast(`${ex.name} er fjernet`, { label: 'Angre', onclick: () => { part.items.splice(i, 0, item); save(); redraw(`row-${id}`); } });
    };

    const key = ex.type === 'time' ? 'sec' : 'reps';
    const per = ex.each ? ` per ${ex.each}` : '';
    const panel = () => h('div', { class: 'ed-panel' },
      isLogged(ex) && !part.rounds && counter('Sett', item.sets, (n) => { item.sets = n; update(); }),
      isLogged(ex) && rangeField(`${key === 'sec' ? 'Sekunder' : 'Reps'}${per}`, item[key], (range) => { item[key] = range; update(); }),
      ex.type === 'interval' && selectField('Intervaller', item.timerId, [['plan', 'Velges hver gang'], ...getTimers().filter((t) => !t.cycles.some((c) => c.labels)).map((t) => [t.id, t.name])], (v) => { item.timerId = v; update(); }),
      textField(ex.type === 'check' ? 'Hva du gjør' : 'Merknad', item.detail ?? '', ex.ideas ? `F.eks. ${ex.ideas[0]}` : ex.detail ?? 'Valgfritt', (v) => { if (v) item.detail = v; else delete item.detail; update(); }),
      h('div', { class: 'ed-tools' },
        h('button', { type: 'button', class: 'ed-quiet', onclick: swap }, icon('swap'), 'Bytt øvelse'),
        h('button', { type: 'button', class: 'icon-btn', 'data-at': `up-${id}`, 'aria-label': `Flytt ${ex.name} opp`, 'aria-disabled': String(first), onclick: () => move(-1) }, icon('up')),
        h('button', { type: 'button', class: 'icon-btn', 'data-at': `down-${id}`, 'aria-label': `Flytt ${ex.name} ned`, 'aria-disabled': String(last), onclick: () => move(1) }, icon('down')),
        h('button', { type: 'button', class: 'icon-btn', 'aria-label': `Fjern ${ex.name}`, onclick: remove }, icon('trash'))));

    return h('li', { class: `ed-item ${isOpen ? 'is-open' : ''}` },
      h('button', {
        type: 'button', class: 'ed-row', 'data-at': `row-${id}`, 'aria-expanded': String(isOpen),
        onclick: () => { open = isOpen ? null : id; redraw(`row-${id}`); },
      }, h('span', { class: 'ed-row-text' }, h('span', { class: 'ed-name' }, ex.name), goal), icon(isOpen ? 'up' : 'down')),
      isOpen && panel());
  };

  // ---------- Del ----------

  const partView = (part, p) => {
    const add = async () => {
      const id = await pickExercise({ title: 'Legg til øvelse', exclude: taken() });
      if (!id) return;
      const item = { ...defaultItem(id), ...intervalsFor(id) };
      if (part.rounds && isLogged(getExercise(id))) item.sets = roundsOf(part) || item.sets;
      part.items.push(item);
      open = id;
      save();
      redraw(`row-${id}`);
    };
    const about = facts(
      part.rounds && !/sirkel/i.test(part.title) && 'Sirkel',
      part.subtitle,
      part.bonus && 'Frivillig',
      part.timerId && `Timer: ${getTimer(part.timerId)?.name ?? 'slettet'}`,
      part.note,
    );
    return h('section', { class: 'ed-part' },
      h('div', { class: 'ed-part-head' },
        h('h2', {}, part.title),
        (workout.parts.length > 1 || about) && h('button', {
          type: 'button', class: 'ed-quiet', 'data-at': `part-${p}`, 'aria-label': `Oppsett for ${part.title}`, onclick: () => editPart(part),
        }, 'Oppsett')),
      about && h('p', { class: 'ed-about' }, about),
      part.rounds && roundsOf(part) > 0 && counter('Runder', roundsOf(part), (n, at) => { setRounds(part, n); save(); redraw(at); }, p),
      h('ul', { class: 'ed-list' }, part.items.map((_, i) => itemView(part, p, i))),
      h('button', { type: 'button', class: taken().length ? 'ed-quiet ed-add' : 'btn btn-block btn-outline', onclick: add }, icon('plus'), 'Legg til øvelse'));
  };

  const editPart = async (part) => {
    const p = workout.parts.indexOf(part);
    const title = part.title;
    const timers = getTimers();
    const timer = h('div', { hidden: !part.rounds && !part.timerId },
      selectField('Timer', part.timerId, [['', 'Uten timer'], ...timers.map((t) => [t.id, t.name])], (v) => { if (v) part.timerId = v; else delete part.timerId; save(); }),
      h('p', { class: 'ed-help' }, 'Timeren går gjennom øvelsene i rekkefølge, én om gangen.'));
    const kind = h('p', { class: 'ed-help' });
    const explain = () => { kind.textContent = part.rounds ? 'Øvelsene gjøres etter hverandre, runde for runde, med samme vekt i alle rundene.' : 'Alle settene på én øvelse før du går videre til neste.'; };
    explain();
    const choice = await sheet({
      title: `Oppsett for ${title}`,
      body: h('div', { class: 'ed-sheet' },
        textField('Navn', title, 'Navn på delen', (v) => { part.title = v || title; save(); }),
        textField('Undertittel', part.subtitle ?? '', 'F.eks. supersett', (v) => { if (v) part.subtitle = v; else delete part.subtitle; save(); }),
        h('div', {},
          toggles([['Én om gangen', false], ['Sirkel', true]], Boolean(part.rounds), (on) => {
            if (on) { part.rounds = true; setRounds(part, roundsOf(part)); } else delete part.rounds;
            timer.hidden = !part.rounds && !part.timerId;
            explain();
            save();
          }, 'Slik gjøres øvelsene'),
          kind),
        timer,
        textField('Merknad', part.note ?? '', 'F.eks. 2 min pause mellom rundene', (v) => { if (v) part.note = v; else delete part.note; save(); }),
        h('label', { class: 'ed-check' },
          h('input', { type: 'checkbox', checked: Boolean(part.bonus), onchange: (e) => { if (e.target.checked) part.bonus = true; else delete part.bonus; save(); } }),
          h('span', {}, 'Frivillig del', h('small', {}, 'For dager med overskudd')))),
      actions: [
        { label: 'Ferdig', kind: 'primary' },
        p > 0 && { label: 'Flytt delen opp', value: -1, kind: 'plain' },
        p < workout.parts.length - 1 && { label: 'Flytt delen ned', value: 1, kind: 'plain' },
        workout.parts.length > 1 && { label: 'Fjern delen', value: 'remove', kind: 'danger' },
      ].filter(Boolean),
    });
    const { parts } = workout;
    if (choice === 'remove') {
      parts.splice(p, 1);
      toast(`${part.title} er fjernet`, { label: 'Angre', onclick: () => { parts.splice(p, 0, part); save(); redraw(`part-${p}`); } });
    } else if (choice) {
      parts.splice(p + choice, 0, ...parts.splice(p, 1));
    }
    if (choice) save();
    redraw(`part-${parts.indexOf(part)}`);
  };

  const addPart = async () => {
    const rounds = await sheet({
      title: 'Ny del',
      body: 'I en sirkel gjør du øvelsene etter hverandre, runde for runde. I en vanlig del gjør du ferdig én øvelse om gangen.',
      actions: [{ label: 'Vanlig del', value: 'no' }, { label: 'Sirkel', value: 'yes' }, { label: 'Avbryt', kind: 'plain' }],
    });
    if (!rounds) return;
    workout.parts.push(rounds === 'yes' ? { title: 'Sirkel', rounds: true, items: [] } : { title: `Del ${workout.parts.length + 1}`, items: [] });
    save();
    redraw(`part-${workout.parts.length - 1}`);
  };

  // ---------- Hele økta ----------

  const copy = () => {
    const list = getWorkouts();
    const i = list.findIndex((w) => w.id === workout.id);
    const { id } = saveWorkout({ ...structuredClone(workout), id: undefined, name: `${list[i].name} kopi` });
    const after = getWorkouts();
    after.splice(i + 1, 0, after.pop());
    setWorkouts(after);
    deleted = true; // ingen kvittering for denne siden
    location.replace(`#rediger-${id}`);
  };

  /** Rekkefølgen øktene står i når hun velger økt. */
  const sortWorkouts = () => {
    const list = h('ul', { class: 'ed-sort' });
    let movedAt = 0;
    const draw = () => {
      const workouts = getWorkouts();
      list.replaceChildren(...workouts.map((w, i) => {
        const button = (dir, name, label) => h('button', {
          type: 'button', class: 'icon-btn', 'data-dir': dir, 'aria-label': `Flytt ${w.name} ${label}`, 'aria-disabled': String(!workouts[i + dir]),
          onclick: () => {
            // Raden flytter seg bort fra fingeren, så det andre trykket i et dobbelttrykk ville flyttet naboen tilbake.
            if (!workouts[i + dir] || performance.now() - movedAt < 350) return;
            movedAt = performance.now();
            workouts.splice(i + dir, 0, ...workouts.splice(i, 1));
            setWorkouts(workouts);
            draw();
            list.children[i + dir].querySelector(`[data-dir="${dir}"]`).focus({ preventScroll: true });
          },
        }, icon(name));
        return h('li', {}, h('span', { class: 'ed-name' }, w.name), button(-1, 'up', 'opp'), button(1, 'down', 'ned'));
      }));
    };
    draw();
    sheet({ title: 'Rekkefølgen på øktene', body: list, actions: [{ label: 'Ferdig', kind: 'primary' }] });
  };

  const remove = async () => {
    const { name } = getWorkout(workout.id);
    const ok = await sheet({
      title: `Slette ${name}?`,
      body: `Øktene du har gjort, blir liggende i statistikken.${getDraft(workout.id) ? ' Økta du holder på med nå, kan du fullføre.' : ''}`,
      actions: [{ label: 'Slett', value: true, kind: 'danger' }, { label: 'Avbryt', kind: 'plain' }],
    });
    if (!ok) return;
    const before = getWorkouts();
    setWorkouts(before.filter((w) => w.id !== workout.id));
    deleted = true;
    if (cameFrom === '#ny') history.back(); else location.replace('#ny');
    toast(`${name} er slettet`, { label: 'Angre', onclick: () => setWorkouts(before) });
  };

  const fill = () => {
    const name = h('input', {
      class: 'ed-title', type: 'text', value: workout.name, maxlength: 40, placeholder: unnamed, 'aria-label': 'Navn på økta',
      autocomplete: 'off', enterkeyhint: 'done',
      oninput: () => { workout.name = name.value; save(); },
      onblur: () => { if (original && !name.value.trim()) { name.value = workout.name = unnamed; save(); } },
      onkeydown: (e) => { if (e.key === 'Enter') name.blur(); },
    });
    const optional = (key) => (v) => { if (v) workout[key] = v; else delete workout[key]; save(); };
    const gone = workoutId === 'ny' && !workout.id ? WORKOUTS.filter((w) => !getWorkouts().some((x) => x.id === w.id)) : [];
    body.replaceChildren(
      h('p', { class: 'ed-kicker' }, original ? 'Endre fast økt' : 'Ny fast økt'),
      name,
      original ? h('p', { class: 'ed-hint' }, getDraft(workout.id) ? 'Du har begynt på denne økta. Det du endrer her, gjelder fra neste gang.' : 'Det du endrer her, gjelder hver gang du velger økta.') : '',
      ...workout.parts.map(partView),
      h('button', { type: 'button', class: 'ed-quiet ed-add-part', hidden: !taken().length && workout.parts.length === 1, onclick: addPart }, icon('plus'), 'Ny del eller sirkel'),
      h('section', { class: 'ed-part' },
        h('div', { class: 'ed-part-head' }, h('h2', {}, 'Om økta')),
        textField('Beskrivelse', workout.title, 'F.eks. bein og rygg', (v) => { workout.title = v; save(); }),
        textField('Merknad', workout.footnote ?? '', 'Valgfritt', optional('footnote'))),
      h('div', { class: 'ed-end' },
        h('button', { type: 'button', class: 'btn btn-primary btn-block', onclick: leave }, 'Ferdig'),
        h('p', { class: 'ed-help' }, 'Alt lagres mens du skriver.')),
      h('div', { class: 'ed-more', hidden: !workout.id },
        reset,
        h('button', { type: 'button', class: 'ed-quiet', onclick: copy }, 'Lag en kopi av økta'),
        getWorkouts().length > 1 && h('button', { type: 'button', class: 'ed-quiet', onclick: sortWorkouts }, 'Rekkefølgen på øktene'),
        h('button', { type: 'button', class: 'ed-quiet is-danger', onclick: remove }, 'Slett økta')),
      gone.length ? h('div', { class: 'ed-more' }, gone.map((w) => h('button', {
        type: 'button', class: 'ed-quiet', onclick: () => { setWorkouts([...getWorkouts(), w]); leave(); },
      }, `Hent tilbake ${w.name}: ${w.title.toLowerCase()}`))) : '',
    );
    showWays();
  };

  root.append(
    h('div', { class: 'ed-bar' },
      h('button', { type: 'button', class: 'home-back', onclick: leave }, icon('back'), 'Tilbake'),
      undo),
    h('h1', { class: 'sr-only' }, original ? `Endre ${original.name}` : 'Ny fast økt'),
    body, status);
  fill();

  return () => {
    if (deleted || !workout.id || !(original ? changed() : true)) return;
    toast(`${getWorkout(workout.id).name} er lagret`, original && { label: 'Angre', onclick: () => saveWorkout(original) });
  };
}

/** En ny intervalløvelse trenger et program å kjøre. */
const intervalsFor = (id) => (getExercise(id).type === 'interval' ? { timerId: getTimers()[0]?.id ?? 'plan' } : {});

// ---------- Felter ----------

let fieldId = 0;

function textField(label, value, placeholder, onchange) {
  const id = `ed-f${++fieldId}`;
  return h('div', { class: 'ed-field' }, h('label', { for: id }, label), h('input', {
    id, class: 'ed-input', type: 'text', value, placeholder, maxlength: 120, autocomplete: 'off', enterkeyhint: 'done',
    oninput: (e) => onchange(e.target.value.trim()),
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  }));
}

function selectField(label, value, options, onchange) {
  const id = `ed-f${++fieldId}`;
  const known = options.some(([v]) => v === (value ?? ''));
  const select = h('select', { id, class: 'ed-input', onchange: () => onchange(select.value) },
    !known && h('option', { value: '', disabled: true }, 'Velg'),
    options.map(([v, text]) => h('option', { value: v }, text)));
  select.value = known ? value ?? '' : '';
  return h('div', { class: 'ed-field' }, h('label', { for: id }, label), h('span', { class: 'ed-select' }, select, icon('down')));
}

function toggles(options, value, onchange, label) {
  const buttons = options.map(([text, v]) => h('button', {
    type: 'button', 'aria-pressed': String(v === value),
    onclick: (e) => { buttons.forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget))); onchange(v); },
  }, text));
  return h('div', { class: 'segmented', role: 'group', 'aria-label': label }, buttons);
}

/** − 3 + for sett og runder. */
function counter(label, value, onchange, key = '') {
  const shown = h('output', { class: 'num' }, String(value));
  const buttons = [[-1, 'minus', 'Færre', 'less'], [1, 'plus', 'Flere', 'more']].map(([dir, glyph, word, at]) => h('button', {
    type: 'button', 'data-at': `${at}-${label}-${key}`, 'aria-label': `${word} ${label.toLowerCase()}`,
    onclick: () => {
      const n = Math.min(MAX_SETS, Math.max(1, value + dir));
      if (n === value) return;
      value = n;
      shown.textContent = String(n);
      limits();
      onchange(n, `${at}-${label}-${key}`);
    },
  }, icon(glyph)));
  const limits = () => buttons.forEach((b, i) => b.setAttribute('aria-disabled', String(value === (i ? MAX_SETS : 1))));
  limits();
  return h('div', { class: 'ed-field' }, h('span', {}, label), h('div', { class: 'ed-counter' }, buttons[0], shown, buttons[1]));
}

/** Ett tall, eller fra–til. Det andre feltet kan stå tomt. */
function rangeField(label, [from, to] = [], onchange) {
  let range = [from ?? 10, to ?? from ?? 10];
  const field = (name) => h('input', {
    class: 'num', type: 'text', inputmode: 'numeric', maxlength: 3, autocomplete: 'off', 'aria-label': `${label}, ${name}`,
    onfocus: (e) => e.target.select(),
    oninput: (e) => {
      e.target.value = e.target.value.replace(/\D/g, '');
      const a = Number(low.value) || Number(high.value);
      const b = Number(high.value) || a;
      if (!a) return;
      // Skriver hun et høyere «fra» enn «til», er det gamle «til» utdatert.
      range = e.target === low && a > b ? [a, a] : [Math.min(a, b), Math.max(a, b)];
      onchange(range);
    },
    onblur: show,
    onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); },
  });
  const low = field('fra');
  const high = field('til, kan stå tomt');
  high.placeholder = 'til';
  function show() { low.value = range[0]; high.value = range[1] === range[0] ? '' : range[1]; }
  show();
  return h('div', { class: 'ed-field' }, h('span', {}, label), h('div', { class: 'ed-range' }, low, h('span', { 'aria-hidden': 'true' }, '–'), high));
}

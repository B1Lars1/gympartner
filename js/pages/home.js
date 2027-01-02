// Forsiden, og lista der hun velger økt.

import { FREE_WORKOUT } from '../data/program.js';
import { draftKey, getDraft, getDrafts, getExercise, getRunDraft, getRunDrafts, getSessions, getSettings, getWorkouts, mondayOf, nextWorkoutId, setSettings, setWorkouts, subscribe } from '../store.js';
import { cameFrom, dateField, dateFull, dateLong, dateRelative, dateShort, h, icon, isoDay, isPastDay, noon, sheet, upper } from '../ui.js';
import { addDays, weekView } from '../week.js';

const nameOf = (draft) => (draft.workoutId === FREE_WORKOUT.id ? draft.name.toLowerCase() : draft.name) + (draft.date ? ` fra ${dateShort(draft.startedAt)}` : '');
const runHash = (date) => (isPastDay(date) ? `#lop-${date}` : '#lop');
const facts = (...list) => list.filter(Boolean).join(' · ');

// Kommer hun fra en dag i en tidligere uke, eller fra en økt hun åpnet der, skal den uka fortsatt stå.
let shown;

export function homePage(root) {
  const from = cameFrom();
  const day = from.match(/\d{4}-\d\d-\d\d$/)?.[0];
  if (day) shown = noon(day); else if (!from.startsWith('logg-')) shown = undefined;
  // Knappen gjelder alltid i dag, også når hun ser på en tidligere uke.
  const label = h('span');
  const sync = () => { label.textContent = shown && mondayOf(shown) < mondayOf(Date.now()) ? 'Ny økt i dag' : 'Ny økt'; };
  const week = weekView({ navigable: true, onchange: (monday) => { shown = monday; sync(); } });
  if (shown) week.show(shown);
  sync();
  const [draft, ...others] = getDrafts();
  const runs = getRunDrafts();
  const last = getSessions()[0];
  root.append(h('div', { class: 'home' },
    h('header', { class: 'page-head' },
      h('p', { class: 'kicker' }, upper(dateLong(Date.now()))),
      h('h1', {}, 'Gympartner'),
      h('button', { type: 'button', class: 'icon-btn home-theme', 'aria-label': 'Lyst eller mørkt', onclick: pickTheme }, icon('contrast'))),
    week,
    !last && !draft && !runs.length && h('p', { class: 'home-first' }, 'Velg en økt og skriv inn vektene underveis. Neste gang står de klare.'),
    last && h('a', { class: 'home-last', href: `#logg-${last.id}` },
      h('span', { class: 'muted' }, 'Sist'),
      h('span', { class: 'home-last-name' }, last.name),
      h('span', { class: 'muted' }, dateRelative(last.startedAt)),
      icon('next')),
    h('div', { class: `home-go ${others.length + runs.length > 1 ? 'is-long' : ''}` },
      draft && inProgress(draft),
      others.map((d) => h('a', { class: 'btn btn-block btn-outline', href: `#okt-${draftKey(d)}` }, `Fortsett ${nameOf(d)}`)),
      runs.map(({ date }) => h('a', { class: 'btn btn-block btn-outline', href: runHash(date) }, `Fortsett løpetur${isPastDay(date) ? ` fra ${dateShort(noon(date))}` : ''}`)),
      h('a', { class: `btn btn-block ${draft ? 'btn-outline' : 'btn-primary'}`, href: '#ny' }, icon('plus'), label))));
}

/** Byttes med en gang, så hun ser det bak arket. */
function pickTheme() {
  const rows = [['light', 'Lyst'], ['dark', 'Mørkt'], ['auto', 'Som telefonen']].map(([theme, name]) => h('button', {
    type: 'button', 'data-theme-choice': theme, onclick: () => { setSettings({ theme }); sync(); },
  }, name, icon('check')));
  const sync = () => rows.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeChoice === getSettings().theme)));
  sync();
  return sheet({
    title: 'Utseende',
    body: h('div', { class: 'theme-list', role: 'group', 'aria-label': 'Utseende' }, rows),
    actions: [{ label: 'Ferdig', kind: 'primary' }],
  });
}

/** Teller som øktsiden: uten frivillige øvelser hun ikke har begynt på, og uten runder en byttet øvelse har tatt over. */
function inProgress(draft) {
  const { name, title, startedAt, parts, entries } = draft;
  const sets = entries.filter((e) => !parts[e.part].bonus || e.sets.some((s) => s.done))
    .flatMap((e) => e.sets.filter((s) => s.done || !s.skip));
  const done = sets.filter((s) => s.done).length;
  return h('section', { class: 'home-draft', 'aria-label': 'Påbegynt økt' },
    h('p', { class: 'home-draft-text' },
      h('span', {}, title && title !== name ? title : `Påbegynt ${dateRelative(startedAt)}`),
      sets.length > 0 && h('span', { class: 'num' }, `${done} av ${sets.length} gjort`)),
    h('span', { class: 'home-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${100 * done / (sets.length || 1)}%` } })),
    h('a', { class: 'btn btn-block btn-primary', href: `#okt-${draftKey(draft)}` }, `Fortsett ${nameOf(draft)}`));
}

// ---------- Velg økt ----------

/** day («2026-12-30») er satt når hun fører en økt i ettertid. */
export function pickPage(root, day) {
  const late = isPastDay(day);
  const body = h('div');
  const suffix = (mark) => (late && isPastDay(day) ? `${mark}${day}` : '');
  let sorting = false;

  const draw = () => {
    const workouts = getWorkouts();
    const sessions = getSessions();
    const next = nextWorkoutId();
    const toggle = (on) => { sorting = on; draw(); body.querySelector('.pick-sort')?.focus({ preventScroll: true }); };

    const pickRow = (w) => {
      const last = sessions.find((s) => s.workoutId === w.id);
      const count = w.parts.flatMap((p) => p.items).filter((x) => getExercise(x.exerciseId).type !== 'check').length;
      const started = getDraft(w.id + suffix('@'));
      const mark = started ? (started.date ? 'Påbegynt' : `Påbegynt ${dateRelative(started.startedAt)}`) : !late && w.id === next && 'Neste i rekka';
      return h('li', { class: `pick-row ${mark ? 'is-marked' : ''}` },
        h('a', { class: 'pick-go', href: `#okt-${w.id}${suffix('@')}` },
          mark && h('span', { class: 'pick-mark' }, mark),
          h('span', { class: 'pick-name' }, w.name),
          w.title && h('span', { class: 'pick-title' }, w.title),
          h('span', { class: 'pick-facts' }, facts(count ? `${count} ${count === 1 ? 'øvelse' : 'øvelser'}` : 'Ingen øvelser ennå', !late && last && `sist ${dateRelative(last.startedAt)}`))),
        !late && h('a', { class: 'pick-edit', href: `#rediger-${w.id}`, 'aria-label': `Endre ${w.name}` }, 'Endre'));
    };

    const sortRow = (w, i) => {
      const move = (dir) => {
        const list = [...workouts];
        list.splice(i + dir, 0, ...list.splice(i, 1));
        setWorkouts(list); // tegner på nytt
        body.querySelectorAll('.pick-row')[i + dir].querySelector(`[data-dir="${dir}"]`).focus({ preventScroll: true });
      };
      const button = (dir, name, label) => h('button', {
        type: 'button', class: 'icon-btn', 'data-dir': dir, 'aria-label': `Flytt ${w.name} ${label}`, 'aria-disabled': String(!workouts[i + dir]),
        onclick: () => workouts[i + dir] && move(dir),
      }, icon(name));
      return h('li', { class: 'pick-row is-sorting' }, h('span', { class: 'pick-name' }, w.name), button(-1, 'up', 'opp'), button(1, 'down', 'ned'));
    };

    const free = getDraft(FREE_WORKOUT.id + suffix('@'));
    const done = late && sessions.filter((s) => isoDay(s.startedAt) === day).map((s) => s.name);
    body.replaceChildren(
      late ? h('p', { class: 'pick-day' }, `${dateFull(noon(day))}. ${done.length ? `Ført fra før: ${done.join(' og ')}.` : 'Ingen økter er ført.'}`) : '',
      workouts.length ? h('ul', { class: 'pick-list' }, workouts.map(sorting ? sortRow : pickRow)) : h('p', { class: 'muted' }, 'Du har ingen faste økter.'),
      workouts.length > 1 && !late ? h('button', { type: 'button', class: 'pick-sort', onclick: () => toggle(!sorting) }, sorting ? 'Ferdig' : 'Endre rekkefølgen') : '',
      sorting ? '' : h('ul', { class: 'pick-other' },
        other(`#lop${suffix('-')}`, 'Løpetur ute', getRunDraft(suffix('') || isoDay(Date.now())) ? 'Påbegynt' : 'Skriv hvor langt du løp og hvor lang tid det tok', 'next'),
        other(`#okt-fri${suffix('@')}`, free ? `Fortsett ${nameOf(free)}` : 'Egen økt', free && !late ? `Påbegynt ${dateRelative(free.startedAt)}` : late ? 'Legg til øvelsene du gjorde' : 'Start uten plan, og legg til øvelser underveis', 'next'),
        !late && other('#rediger-ny', 'Lag en fast økt', 'Sett den opp én gang, og velg den herfra siden', 'plus'),
        !late && other(`#ny-${isoDay(addDays(new Date(), -1))}`, 'Tidligere økt', 'Har du glemt å føre en økt, legger du den inn her', 'next')));
  };

  const other = (href, name, text, glyph) => h('li', {}, h('a', { href },
    h('span', {}, h('span', { class: 'pick-other-name' }, name), h('span', { class: 'muted' }, text)), icon(glyph)));

  root.append(...[
    h('a', { class: 'home-back', href: '#hjem' }, icon('back'), 'Trening'),
    h('header', { class: 'page-head' }, h('h1', {}, late ? 'Tidligere økt' : 'Velg økt')),
    late && dateField(day, (d) => {
      day = d;
      history.replaceState(history.state, '', isPastDay(day) ? `#ny-${day}` : '#ny');
      draw();
    }),
    body].filter(Boolean));
  draw();
  return subscribe(draw);
}

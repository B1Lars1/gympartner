// Forsiden, og lista der hun velger økt.

import { FREE_WORKOUT } from '../data/program.js';
import { getDraft, getDrafts, getExercise, getSessions, getWorkouts, nextWorkoutId, setWorkouts, subscribe } from '../store.js';
import { dateLong, dateRelative, h, icon } from '../ui.js';
import { weekView } from '../week.js';

const upper = (text) => text[0].toUpperCase() + text.slice(1);
const nameOf = (draft) => (draft.workoutId === FREE_WORKOUT.id ? draft.name.toLowerCase() : draft.name);
const facts = (...list) => list.filter(Boolean).join(' · ');

export function homePage(root) {
  const [draft, ...others] = getDrafts();
  const last = getSessions()[0];
  root.append(h('div', { class: 'home' },
    h('header', { class: 'page-head' },
      h('p', { class: 'kicker' }, upper(dateLong(Date.now()))),
      h('h1', {}, 'Gympartner')),
    weekView(),
    !last && !draft && h('p', { class: 'home-first' }, 'Velg en økt og skriv inn vektene underveis. Neste gang står de klare.'),
    last && h('a', { class: 'home-last', href: `#logg-${last.id}` },
      h('span', { class: 'muted' }, 'Sist'),
      h('span', { class: 'home-last-name' }, last.name),
      h('span', { class: 'muted' }, dateRelative(last.startedAt)),
      icon('next')),
    h('div', { class: `home-go ${others.length > 1 ? 'is-long' : ''}` },
      draft && inProgress(draft),
      others.map((d) => h('a', { class: 'btn btn-block btn-outline', href: `#okt-${d.workoutId}` }, `Fortsett ${nameOf(d)}`)),
      h('a', { class: `btn btn-block ${draft ? 'btn-outline' : 'btn-primary'}`, href: '#ny' }, icon('plus'), 'Ny økt'))));
}

/** Teller som øktsiden: uten frivillige øvelser hun ikke har begynt på, og uten runder en byttet øvelse har tatt over. */
function inProgress(draft) {
  const { workoutId, name, title, startedAt, parts, entries } = draft;
  const sets = entries.filter((e) => !parts[e.part].bonus || e.sets.some((s) => s.done))
    .flatMap((e) => e.sets.filter((s) => s.done || !s.skip));
  const done = sets.filter((s) => s.done).length;
  return h('section', { class: 'home-draft', 'aria-label': 'Påbegynt økt' },
    h('p', { class: 'home-draft-text' },
      h('span', {}, title && title !== name ? title : `Påbegynt ${dateRelative(startedAt)}`),
      sets.length > 0 && h('span', { class: 'num' }, `${done} av ${sets.length} gjort`)),
    h('span', { class: 'home-bar', 'aria-hidden': 'true' }, h('i', { style: { width: `${100 * done / (sets.length || 1)}%` } })),
    h('a', { class: 'btn btn-block btn-primary', href: `#okt-${workoutId}` }, `Fortsett ${nameOf(draft)}`));
}

// ---------- Velg økt ----------

export function pickPage(root) {
  const body = h('div');
  let sorting = false;

  const draw = () => {
    const workouts = getWorkouts();
    const sessions = getSessions();
    const next = nextWorkoutId();
    const toggle = (on) => { sorting = on; draw(); body.querySelector('.pick-sort')?.focus({ preventScroll: true }); };

    const pickRow = (w) => {
      const last = sessions.find((s) => s.workoutId === w.id);
      const count = w.parts.flatMap((p) => p.items).filter((x) => getExercise(x.exerciseId).type !== 'check').length;
      const started = getDraft(w.id);
      const mark = started ? `Påbegynt ${dateRelative(started.startedAt)}` : w.id === next && 'Neste i rekka';
      return h('li', { class: `pick-row ${mark ? 'is-marked' : ''}` },
        h('a', { class: 'pick-go', href: `#okt-${w.id}` },
          mark && h('span', { class: 'pick-mark' }, mark),
          h('span', { class: 'pick-name' }, w.name),
          w.title && h('span', { class: 'pick-title' }, w.title),
          h('span', { class: 'pick-facts' }, facts(w.day, count ? `${count} ${count === 1 ? 'øvelse' : 'øvelser'}` : 'Ingen øvelser ennå', last && `sist ${dateRelative(last.startedAt)}`))),
        h('a', { class: 'pick-edit', href: `#rediger-${w.id}`, 'aria-label': `Endre ${w.name}` }, 'Endre'));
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

    const free = getDraft(FREE_WORKOUT.id);
    body.replaceChildren(
      workouts.length ? h('ul', { class: 'pick-list' }, workouts.map(sorting ? sortRow : pickRow)) : h('p', { class: 'muted' }, 'Du har ingen faste økter.'),
      workouts.length > 1 ? h('button', { type: 'button', class: 'pick-sort', onclick: () => toggle(!sorting) }, sorting ? 'Ferdig' : 'Endre rekkefølgen') : '',
      sorting ? '' : h('ul', { class: 'pick-other' },
        other('#okt-fri', free ? `Fortsett ${nameOf(free)}` : 'Egen økt', free ? `Påbegynt ${dateRelative(free.startedAt)}` : 'Start uten plan, og legg til øvelser underveis', 'next'),
        other('#rediger-ny', 'Lag en fast økt', 'Sett den opp én gang, og velg den herfra siden', 'plus')));
  };

  const other = (href, name, text, glyph) => h('li', {}, h('a', { href },
    h('span', {}, h('span', { class: 'pick-other-name' }, name), h('span', { class: 'muted' }, text)), icon(glyph)));

  root.append(
    h('a', { class: 'home-back', href: '#hjem' }, icon('back'), 'Trening'),
    h('header', { class: 'page-head' }, h('h1', {}, 'Velg økt')),
    body);
  draw();
  return subscribe(draw);
}

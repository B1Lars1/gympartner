// Lag og endre intervalløkter.

import { phasesOf, totalSec } from '../data/presets.js';
import { getTimer, lastSaveOk, saveTimer } from '../store.js';
import { clock, h, icon, sheet, toast } from '../ui.js';
import { wordsFor } from './engine.js';

const MAX_TOTAL = 3 * 3600;
const NEW = { name: '', warmup: 300, rest: 60, cooldown: 300, cycles: [{ sets: 5, high: 40, low: 20 }] };

/** Hele økta som søyler: bredden er tiden, høyden og fargen er fasen. */
export const timeline = (timer) => h('div', { class: 'timeline', 'aria-hidden': 'true' },
  phasesOf(timer).map((p) => h('span', { 'data-kind': p.kind, style: { '--sec': p.sec } })));

// Det hun holder på med, så et sveip tilbake ikke sletter noe. key er timerens id, eller 'ny'.
let unsaved = null;
let opened = false; // kom vi hit fra en annen side i appen?

export function openEditor(hash) {
  opened = true;
  location.hash = hash;
}

export function copyTimer({ id, ...timer }, hash) {
  const draft = { ...timer, name: `${timer.name} kopi` };
  unsaved = { key: 'ny', original: JSON.stringify(draft), draft, fresh: true };
  openEditor(hash);
}

/** exit(timerId) er siden hun kommer til etterpå: klarskjermen til timeren, eller økta når den er tom. */
export function editorView(root, timer, exit) {
  const key = timer?.id ?? 'ny';
  const changed = () => JSON.stringify(unsaved.draft) !== unsaved.original;
  const kept = unsaved?.key === key && !unsaved.fresh && changed();
  if (unsaved?.key !== key || !(unsaved.fresh || kept)) {
    const original = JSON.stringify(timer ?? NEW);
    unsaved = { key, original, draft: JSON.parse(original) };
  }
  delete unsaved.fresh;
  const { draft } = unsaved;

  const close = () => {
    unsaved = null;
    if (opened) history.back(); else location.replace(exit(timer?.id));
    opened = false;
  };

  const cancel = async () => {
    if (changed()) {
      const choice = await sheet({
        title: 'Forkaste endringene?',
        actions: [
          { label: 'Fortsett å redigere', value: 'stay', kind: 'primary' },
          { label: 'Forkast', value: 'discard', kind: 'danger' },
        ],
      });
      if (choice !== 'discard') return;
    }
    close();
  };

  const save = () => {
    document.activeElement?.blur(); // fullfører tallet hun skriver på
    if (!draft.name.trim()) {
      nameError.hidden = false;
      name.focus();
      return;
    }
    if (totalSec(draft) > MAX_TOTAL) return;
    const saved = saveTimer({ ...draft, name: draft.name.trim(), cycles: draft.cycles.map(cleanCycle) });
    warnIfUnsaved();
    if (timer) { close(); return; }
    unsaved = null;
    opened = false;
    location.replace(exit(saved.id));
  };

  const name = h('input', {
    class: 'input edit-name', id: 'edit-name', type: 'text', value: draft.name, maxlength: 40,
    placeholder: 'Navn på økta', autocomplete: 'off', enterkeyhint: 'done', 'aria-describedby': 'edit-name-error',
    oninput: () => { draft.name = name.value; nameError.hidden = true; },
    onkeydown: (e) => { if (e.key === 'Enter') name.blur(); },
  });
  const nameError = h('p', { class: 'edit-error', id: 'edit-name-error', role: 'alert', hidden: true }, 'Gi økta et navn.');
  const total = h('p', { class: 'edit-total num' });
  const line = h('div');
  const tooLong = h('p', { class: 'edit-error', role: 'alert', hidden: true }, 'Økta kan være høyst tre timer.');
  const body = h('div');

  const refresh = () => {
    total.textContent = clock(totalSec(draft));
    line.replaceChildren(timeline(draft));
    tooLong.hidden = totalSec(draft) <= MAX_TOTAL;
  };

  const time = (label, at, field, min = 0) => stepper({
    label, value: at[field], min, max: 3600, time: true, onchange: (v) => { at[field] = v; refresh(); },
  });

  const cycleView = (c, i) => {
    const names = namesView(c, i);
    const w = wordsFor(draft);
    const title = `${w.series} ${i + 1}`;
    return h('section', { class: 'edit-cycle' },
      h('div', { class: 'edit-cycle-head' },
        h('h2', {}, draft.cycles.length > 1 ? title : 'Intervaller'),
        draft.cycles.length > 1 && h('button', {
          type: 'button', class: 'btn btn-plain', 'aria-label': `Fjern ${title.toLowerCase()}`,
          onclick: () => {
            draft.cycles.splice(i, 1);
            fill();
            toast(`${title} er fjernet`, { label: 'Angre', onclick: () => { draft.cycles.splice(i, 0, c); fill(); } });
          },
        }, 'Fjern')),
      stepper({ label: `Antall ${w.sets}`, value: c.sets, min: 1, max: 50, onchange: (v) => { c.sets = v; refresh(); names.show(); } }),
      time(w.high, c, 'high', 1),
      time(w.low, c, 'low'),
      names.box);
  };

  const namesView = (c, cycle) => {
    const box = h('div', { class: 'edit-names' });
    const { set } = wordsFor(draft);
    const field = (_, i) => h('input', {
      class: 'input', type: 'text', maxlength: 60, autocomplete: 'off', value: c.labels[i] ?? '',
      placeholder: `Navn på ${set.toLowerCase()} ${i + 1}`, 'aria-label': `Navn på ${set.toLowerCase()} ${i + 1}`,
      oninput: (e) => { c.labels[i] = e.target.value; },
    });
    const start = () => {
      c.labels = [];
      fill();
      body.querySelectorAll('.edit-names')[cycle].querySelector('input').focus();
    };
    const show = () => box.replaceChildren(...(c.labels
      ? Array.from({ length: c.sets }, field)
      : [h('button', { type: 'button', class: 'btn btn-plain', onclick: start }, 'Gi hvert drag et navn')]));
    show();
    return { box, show };
  };

  const fill = () => {
    const w = wordsFor(draft);
    body.replaceChildren(
      time('Oppvarming', draft, 'warmup'),
      ...draft.cycles.map(cycleView),
      h('button', {
        type: 'button', class: 'btn btn-block edit-add',
        onclick: () => { draft.cycles.push(structuredClone(draft.cycles.at(-1))); fill(); },
      }, icon('plus'), `Legg til ${w.series.toLowerCase()}`),
      ...(draft.cycles.length > 1 ? [time(w.between, draft, 'rest')] : []),
      time('Nedtrapping', draft, 'cooldown'),
    );
    refresh();
  };

  fill();
  root.append(
    h('div', { class: 'edit-head' },
      h('div', { class: 'edit-actions' },
        h('button', { type: 'button', class: 'btn btn-plain', onclick: cancel }, 'Avbryt'),
        total,
        h('button', { type: 'button', class: 'btn btn-primary', onclick: save }, 'Lagre')),
      line, tooLong),
    h('h1', { class: 'sr-only' }, timer ? `Rediger ${timer.name}` : 'Ny intervalløkt'),
    name, nameError, body);
  document.body.classList.add('immersive');
  if (kept) toast('Hentet fram det du ikke hadde lagret');
  return undefined;
}

function cleanCycle({ sets, high, low, labels }) {
  const names = Array.from({ length: sets }, (_, i) => labels?.[i]?.trim() ?? '');
  return { sets, high, low, ...(names.some(Boolean) && { labels: names }) };
}

const warnIfUnsaved = () => {
  if (!lastSaveOk()) toast('Telefonen fikk ikke lagret endringen. Den blir borte når appen lukkes.', undefined, 7000);
};

/** Pausene i en timer som går gjennom øvelser, lagret med en gang. Slå av en rad som ikke har noe å si. */
export function pauseRows(timerId, { exercises = true, rounds = true, onchange } = {}) {
  const timer = getTimer(timerId);
  const w = wordsFor(timer);
  const row = (label, value, set) => stepper({
    label, value, min: 0, max: 3600, time: true,
    onchange: (v) => {
      const now = getTimer(timerId);
      set(now, v);
      saveTimer(now);
      warnIfUnsaved();
      onchange?.();
    },
  });
  return [
    exercises && row(w.low, timer.cycles[0].low, (t, v) => { t.cycles.forEach((c) => { c.low = v; }); }),
    rounds && row(w.between, timer.rest, (t, v) => { t.rest = v; }),
  ].filter(Boolean);
}

// ---------- Tallfelt ----------

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const stepOf = (sec) => { if (sec < 60) return 5; if (sec < 120) return 15; return sec < 300 ? 30 : 60; };

/** − verdi +. Tider skrives som på en mikrobølgeovn: 1, 3, 0 blir 1:30. */
function stepper({ label, value, min, max, time = false, onchange }) {
  const format = time ? clock : String;
  const input = h('input', { class: 'num', type: 'text', inputmode: 'numeric', autocomplete: 'off', value: format(value), 'aria-label': label });
  const set = (v) => {
    value = clamp(v, min, max);
    input.value = format(value);
    onchange(value);
  };
  const nudge = (dir) => {
    const s = time ? stepOf(dir > 0 ? value : value - 1) : 1;
    set(dir > 0 ? (Math.floor(value / s) + 1) * s : (Math.ceil(value / s) - 1) * s);
  };
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const digits = input.value.replace(/\D/g, '').slice(time ? -4 : -2);
    if (time) {
      const d = digits.padStart(4, '0');
      value = Number(d.slice(0, 2)) * 60 + Number(d.slice(2));
      input.value = `${Number(d.slice(0, 2))}:${d.slice(2)}`;
    } else {
      value = Number(digits);
      input.value = digits;
    }
    onchange(clamp(value, min, max));
  });
  input.addEventListener('blur', () => set(value));
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') input.blur(); });
  const button = (dir, name, text) => h('button', { type: 'button', 'aria-label': `${text} ${label.toLowerCase()}`, onclick: () => nudge(dir) }, icon(name));
  return h('div', { class: 'edit-row' },
    h('span', { class: 'edit-label' }, label),
    h('div', { class: 'stepper' }, button(-1, 'minus', 'Mindre'), input, button(1, 'plus', 'Mer')));
}

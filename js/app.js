// App-skall: faner, ruting og oppdatering.
//
// Ruter (hash): #okt1 #okt2 #okt3  #timer  #timer-<timerId>[~<workoutId>]  #statistikk  #logg-<sessionId>
// En side er en funksjon (root, param) som fyller root, og kan returnere en oppryddingsfunksjon.

import { workoutPage, sessionPage } from './pages/workout.js';
import { timerPage } from './pages/timer.js';
import { statsPage } from './pages/stats.js';
import { nextWorkoutId } from './store.js';
import { run } from './timer/engine.js';
import { h, icon, toast } from './ui.js';

const TABS = [
  { id: 'okt1', label: 'Økt 1', glyph: () => h('span', { class: 'tab-n', 'aria-hidden': 'true' }, '1') },
  { id: 'okt2', label: 'Økt 2', glyph: () => h('span', { class: 'tab-n', 'aria-hidden': 'true' }, '2') },
  { id: 'okt3', label: 'Økt 3', glyph: () => h('span', { class: 'tab-n', 'aria-hidden': 'true' }, '3') },
  { id: 'timer', label: 'Intervaller', glyph: () => icon('timer') },
  { id: 'statistikk', label: 'Statistikk', glyph: () => icon('chart') },
];

const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
tabs.append(...TABS.map((t) => h('a', { href: `#${t.id}`, 'data-tab': t.id }, t.glyph(), t.label)));

let cleanup;

function resolve() {
  const hash = decodeURIComponent(location.hash.slice(1));
  if (/^okt[123]$/.test(hash)) return { tab: hash, page: workoutPage, param: hash };
  if (hash === 'timer' || hash.startsWith('timer-')) return { tab: 'timer', page: timerPage, param: hash.slice(6) || null };
  if (hash === 'statistikk') return { tab: 'statistikk', page: statsPage };
  if (hash.startsWith('logg-')) return { tab: 'statistikk', page: sessionPage, param: hash.slice(5) };
  return null;
}

function render() {
  const route = resolve();
  if (!route) { location.replace(`#${nextWorkoutId()}`); return; }
  cleanup?.();
  document.body.classList.remove('immersive');
  document.querySelectorAll('dialog.sheet').forEach((d) => d.close());
  tabs.querySelectorAll('a').forEach((a) => {
    if (a.dataset.tab === route.tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  view.replaceChildren();
  cleanup = route.page(view, route.param);
  window.scrollTo(0, 0);
  view.focus({ preventScroll: true });
}

window.addEventListener('hashchange', render);
render();

// Be Safari om å ikke rydde bort treningsdagboka.
navigator.storage?.persist?.().catch(() => {});

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
  navigator.serviceWorker.register('sw.js').then((reg) => {
    // Oppdatering laster siden på nytt. Tilby den derfor aldri mens en timer går eller redigeres.
    let offered = false;
    const offer = () => {
      const busy = run.active || location.hash.startsWith('#timer') || document.querySelector('.toast');
      if (offered || busy || !reg.waiting || !hadController) return;
      offered = true;
      toast('Ny versjon er klar', { label: 'Oppdater', onclick: () => reg.waiting?.postMessage('skipWaiting') }, 15000);
    };
    offer();
    window.addEventListener('hashchange', offer);
    reg.addEventListener('updatefound', () => reg.installing.addEventListener('statechange', offer));

    // iOS holder appen åpen i dagevis, så se etter ny versjon når hun kommer tilbake til den.
    let checked = Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden || Date.now() - checked < 36e5) return;
      checked = Date.now();
      reg.update().catch(() => {});
    });
  }).catch(() => { /* appen virker uten, bare ikke uten nett */ });
}

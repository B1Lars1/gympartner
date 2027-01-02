// App-skall: faner, ruting og oppdatering.
//
// Ruter (hash):
//   #hjem  #ny (velg økt)  #okt-<workoutId>  #rediger-<workoutId>  #rediger-ny  #lop (løpetur ute)
//   #ny-<dag>  #okt-<workoutId>@<dag>  #lop-<dag>  i ettertid, dag er «2026-12-30»
//   #timer-<timerId>~<workoutId>[~rediger]  #timer-ny~<workoutId>  #statistikk  #logg-<sessionId>
// En side er en funksjon (root, param) som fyller root, og kan returnere en oppryddingsfunksjon.

import { homePage, pickPage } from './pages/home.js';
import { editPage } from './pages/edit.js';
import { workoutPage, sessionPage } from './pages/workout.js';
import { runPage, savedRunPage } from './pages/run.js';
import { timerPage } from './pages/timer.js';
import { statsPage } from './pages/stats.js';
import { run } from './timer/engine.js';
import { getSession, subscribe } from './store.js';
import { h, icon, toast } from './ui.js';

const TABS = [
  { id: 'hjem', label: 'Trening', glyph: () => icon('dumbbell') },
  { id: 'statistikk', label: 'Statistikk', glyph: () => icon('chart') },
];

const view = document.getElementById('view');
const tabs = document.getElementById('tabs');
tabs.append(...TABS.map((t) => h('a', { href: `#${t.id}`, 'data-tab': t.id }, t.glyph(), t.label)));

let cleanup;
history.scrollRestoration = 'manual'; // sidene begynner øverst, og å lukke et ark skal ikke rulle

function resolve() {
  const hash = decodeURIComponent(location.hash.slice(1));
  const [, name, param = null] = hash.match(/^([a-z]+)(?:-(.+))?$/) ?? [];
  return {
    hjem: { tab: 'hjem', page: homePage },
    ny: { tab: 'hjem', page: pickPage, param },
    lop: { tab: 'hjem', page: runPage, param },
    okt: { tab: 'hjem', page: workoutPage, param },
    rediger: { tab: 'hjem', page: editPage, param },
    timer: { tab: 'hjem', page: timerPage, param },
    statistikk: { tab: 'statistikk', page: statsPage },
    logg: { tab: 'statistikk', page: getSession(param)?.run ? savedRunPage : sessionPage, param },
  }[name];
}

function render() {
  const route = resolve();
  if (!route) { location.replace('#hjem'); return; }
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

subscribe(({ settings }) => applyTheme(settings.theme)); // også når en sikkerhetskopi hentes inn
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

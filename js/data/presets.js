// Intervalløktene fra appen hun bruker i dag. Alle tider i sekunder.
//
// Oppbygging: oppvarming → for hver syklus: sets × (high + low) → nedtrapping.
// `rest` ligger mellom syklusene, ikke etter den siste. Siste `low` er med.
// Faser på 0 sekunder hoppes over. `labels` (valgfritt) navngir hvert drag, og `highs` gir hvert drag sin egen tid.
// Med `labels` er `low` pausen mellom øvelsene. Etter den siste i runden kommer `rest` med en gang.

export const PRESETS = [
  { id: 'ida', name: 'Idas intervalløkt', warmup: 600, rest: 60, cooldown: 300, cycles: [
    { sets: 5, high: 40, low: 20 },
    { sets: 5, high: 30, low: 15 },
    { sets: 5, high: 20, low: 10 },
  ] }, // 28:15
  { id: 'jj', name: 'JJs intervalløkt', warmup: 300, rest: 120, cooldown: 300, cycles: [
    { sets: 5, high: 20, low: 10 },
    { sets: 5, high: 40, low: 20 },
    { sets: 8, high: 20, low: 10 },
    { sets: 8, high: 40, low: 20 },
    { sets: 10, high: 30, low: 30 },
  ] }, // 47:30
  { id: 'gerilja', name: 'Geriljaintervaller', warmup: 600, rest: 120, cooldown: 300, cycles: [
    { sets: 10, high: 40, low: 20 },
    { sets: 10, high: 40, low: 20 },
  ] }, // 37:00
  { id: 'pyramide', name: 'Pyramide', warmup: 600, rest: 0, cooldown: 300, cycles: [
    { sets: 3, high: 120, low: 60 },
    { sets: 5, high: 60, low: 30 },
    { sets: 7, high: 30, low: 30 },
  ] }, // 38:30
  { id: '4x4', name: '4x4', warmup: 300, rest: 0, cooldown: 300, cycles: [
    { sets: 4, high: 240, low: 60 },
  ] }, // 30:00
  { id: 'mage', name: 'Mageøkt sirkeltrening', warmup: 0, rest: 240, cooldown: 0, cycles: [
    { sets: 4, high: 40, low: 20, labels: ['Dead bug', 'Russian twist', 'Liggende benhev', 'Sideplanke på kne, bytt side halvveis'] },
    { sets: 4, high: 40, low: 20, labels: ['Dead bug', 'Russian twist', 'Liggende benhev', 'Sideplanke på kne, bytt side halvveis'] },
  ] }, // 11:20
];

/** Flat liste av faser: { kind: 'warmup'|'high'|'low'|'rest'|'cooldown', sec, cycle, set, sets, cycles, label } */
export function phasesOf(timer) {
  const out = [];
  const cycles = timer.cycles.length;
  const add = (kind, sec, extra) => { if (sec > 0) out.push({ kind, sec, cycles, ...extra }); };
  add('warmup', timer.warmup);
  timer.cycles.forEach((c, i) => {
    for (let s = 1; s <= c.sets; s++) {
      const at = { cycle: i + 1, set: s, sets: c.sets };
      add('high', c.highs?.[s - 1] ?? c.high, { ...at, label: c.labels?.[s - 1] });
      if (!c.labels || s < c.sets) add('low', c.low, { ...at, label: c.labels && 'Pause' });
    }
    if (i < cycles - 1) add('rest', timer.rest, { cycle: i + 1 });
  });
  add('cooldown', timer.cooldown);
  return out;
}

export const totalSec = (timer) => phasesOf(timer).reduce((sum, p) => sum + p.sec, 0);

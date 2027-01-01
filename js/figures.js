// Illustrasjoner av øvelsene: én leddet kropp, og en startstilling og en sluttstilling per øvelse.
//
// Mål: kroppshøyden er 100, gulvet er y = 0 og y peker opp. Hun ser mot høyre (eller rett frem med front: 1).
// En stilling:
//   h  hofte [x, y], eller S skulder [x, y] når det er overkroppen som ligger fast
//   t  helning i grader [bekken, bryst]: 0 rett opp, 90 på magen, -90 på ryggen. Ett tall gjelder begge
//   n  hodets helning i forhold til brystet, s skulderens forskyvning [frem, opp]
//   l  ankel [x, y, hæl opp i grader, fotens vinkel], L er det andre beinet. Kneet regnes ut
//   lx beinet som vinkler i stedet: [lår, knebøy, fotens strekk]. Lår: 0 ned, 90 frem, 180 opp
//   a  hånd [x, y], A er den andre. Albuen regnes ut. ax som vinkler: [overarm, albuebøy]
//   b  strak planke i stedet for h/S, t og l: [skulderhøyde, tærnes plass]
//   k  projisert lengde på armene [over, under, og det samme for den andre armen], m på beina [lår, legg]
//   w  vridning: grader forfra, fra siden -1 til 1 (1 vrir brystet mot oss). z er høyden på overkroppen
// above: 1 er sett litt ovenfra, med matta (deepMat) i stedet for gulvstreken.
// Sluttstillingen arver alt den ikke endrer fra startstillingen.

import { LIBRARY } from './data/exercises.js';

const THIGH = 24.5, SHANK = 24.5, UPPER = 17.5, FORE = 14.4, GRIP = 4.4, LOW = 13, HIGH = 15.5;
const R = Math.PI / 180;

/* ---------- Former ---------- */

const mix = (c, p) => `color-mix(in srgb, ${c} ${p}%, var(--surface))`;
const INK = 'var(--ink)';
// I mørk modus må huden være lysest og klærne mørkere, ellers ser hun ut som et negativ
const STYLE = `:where(.figure){display:block;width:100%}.figure{--tights:${mix(INK, 92)};--tights-far:${mix(INK, 52)};--top:${mix('var(--brand)', 78)};--skin:${mix('var(--gold)', 44)};--skin-far:${mix('var(--gold)', 27)};--hair:var(--tights);--muscle:${mix('var(--gold)', 78)};--muscle-skin:var(--muscle)}
@media(prefers-color-scheme:dark){.figure{--sage:color-mix(in srgb,var(--low) 74%,var(--ink));--tights:${mix('var(--sage)', 78)};--tights-far:${mix('var(--sage)', 42)};--top:${mix(INK, 80)};--skin:${mix('color-mix(in srgb,var(--gold) 70%,var(--ink))', 86)};--skin-far:${mix('var(--gold)', 50)};--hair:${mix('var(--gold)', 40)};--muscle:var(--gold);--muscle-skin:${mix('var(--gold)', 72)}}}`;
const TONE = {
  tights: 'var(--tights)', tightsFar: 'var(--tights-far)', top: 'var(--top)', skin: 'var(--skin)', skinFar: 'var(--skin-far)',
  hair: 'var(--hair)', muscle: 'var(--muscle)', line: mix(INK, 46), pad: mix(INK, 9),
};

const n1 = (v) => Math.round(v * 100) / 100;

/** Myk, lukket kurve gjennom punktene. */
function smooth(pts) {
  const N = pts.length, at = (i) => pts[(i + N) % N];
  let d = `M${n1(pts[0][0])} ${n1(pts[0][1])}`;
  for (let i = 0; i < N; i++) {
    const [a, b, c, e] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    d += `C${n1(b[0] + (c[0] - a[0]) / 6)} ${n1(b[1] + (c[1] - a[1]) / 6)} ${n1(c[0] - (e[0] - b[0]) / 6)} ${n1(c[1] - (e[1] - b[1]) / 6)} ${n1(c[0])} ${n1(c[1])}`;
  }
  return `${d}Z`;
}

/** Lem langs x-aksen: [avstand fra leddet, bredde foran, bredde bak] */
const limb = (rows) => smooth([...rows.map(([x, f]) => [x, -f]), ...rows.map(([x, f, b = f]) => [x, b]).reverse()]);

const SHAPE = {
  thigh: limb([[-5, 2.6, 2.8], [-2, 5, 5.2], [3, 5.8, 6.2], [9, 5.5, 5.6], [15, 4.7, 4.6], [20, 3.8, 3.8], [24.5, 3.1, 3.2], [26.8, 2, 2], [27.6, .6, .6]]),
  shank: limb([[-2.9, .8, .8], [-2, 2.2, 2.3], [0, 3, 3.1], [5, 3, 3.5], [9, 2.7, 3.8], [14, 2.3, 3], [19, 1.9, 2], [24.5, 1.8, 1.8]]),
  upper: limb([[-3.4, 1.4], [-1.6, 3], [2.5, 3.2, 3.1], [9, 2.6, 2.7], [16, 2, 2], [18.6, 1.7, 1.7], [19.5, .7, .7]]),
  fore: limb([[-1.8, 1], [0, 1.9], [4, 2.2, 2.1], [9, 1.7, 1.7], [14, 1.2, 1.2], [15.4, 1, 1]]),
  fist: limb([[-1, .9], [1.2, 1.5], [3.6, 2.1], [5.8, 2], [6.9, 1]]),
  open: limb([[-1, 1], [1.5, 1.4], [4, 1.5], [7, 1], [9.4, .4]]),
  foot: 'M-2.3 -2.8C-2.6 -1 -4.2 .2 -4.2 2.2C-4.2 3.5 -3.6 4 -2.6 4L9 4C10.6 4 11.3 3.3 11 2.4C10.5 1 8 .9 6 -.1C4 -1.1 2.8 -1.8 2.4 -3C1 -3.5 -1 -3.5 -2.3 -2.8Z',
  // Forfra
  thighF: limb([[-4, 3], [-1, 5], [6, 5.2], [15, 4.2], [23, 3.2], [26, 2.9], [27.4, 1.4]]),
  shankF: limb([[-2.5, 1.5], [0, 3], [7, 3.5], [14, 2.6], [21, 1.7], [25, 1.7], [26.3, .8]]),
  footF: 'M-2 -2.4C-2.4 0 -3.4 1.4 -3.4 2.8Q-3.4 4 -2.2 4L2.2 4Q3.4 4 3.4 2.8C3.4 1.4 2.4 0 2 -2.4Z',
  neck: limb([[-3, 3.2, 3.4], [0, 2.7, 2.9], [4, 2.5, 2.7], [7, 2.4, 2.6]]),
  head: 'M1 -.4C2.6 .4 4.4 .5 5 -.3C5.5 -1 5.2 -1.7 5.5 -2.4C5.7 -2.9 5.7 -3.3 5.6 -3.7C6.2 -4 6.9 -4.2 6.8 -4.7C6.6 -5.3 5.8 -6 5.7 -7C5.6 -8.1 6 -8.6 5.7 -9.9C5 -12.6 2.6 -13.6 0 -13.5C-3.7 -13.4 -6 -11 -6 -7.7C-6 -5 -4.6 -3 -2.8 -1.6Z',
  hair: smooth([[5.9, -9.9], [4.9, -12.4], [2.4, -14.1], [-.7, -14.5], [-3.9, -13.4], [-6.1, -10.9], [-6.6, -7.7], [-6, -4.8], [-4.8, -2.7], [-3.3, -1.5], [-1.9, -2.5], [-1.1, -4.6], [0, -6.6], [1.8, -8.3], [3.9, -9.2]]),
  bun: 'M-6.9 -15.6a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0Z',
  bunF: 'M-2.7 -15.4a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0Z',
  headF: 'M0 .3C-2.3 .3 -4.4 -2.4 -4.8 -5.8C-5.3 -10.4 -3.4 -13.3 0 -13.3C3.4 -13.3 5.3 -10.4 4.8 -5.8C4.4 -2.4 2.3 .3 0 .3Z',
  hairF: 'M-5 -5C-6.4 -10.8 -4 -14.2 0 -14.2C4 -14.2 6.4 -10.8 5 -5C4.9 -8.2 3.4 -10 .6 -10.9C-2.6 -10.4 -4.6 -8.4 -5 -5Z',
  hairB: 'M0 -1.4C-3 -1.4 -5.4 -4.4 -5.5 -8C-5.6 -11.8 -3.4 -14.2 0 -14.2C3.4 -14.2 5.6 -11.8 5.5 -8C5.4 -4.4 3 -1.4 0 -1.4Z',
};

// Overkroppen: [avstand fra hofta langs ryggraden, bredde foran, bredde bak]
const TORSO = [[-6.8, 1, 2.5], [-4.6, 3.6, 6], [-1, 5.2, 7.8], [3, 5.7, 7.7], [6.5, 5.6, 6.4], [10, 5.2, 4.9], [15, 5, 4.3], [20, 6.6, 5], [23.5, 7.1, 5.8], [27, 5.6, 6], [30.5, 3.2, 4.4], [33, 1.8, 2.8]];
const TORSO_F = [[-5.6, 4], [-3, 8.2], [0, 9.2], [3, 9.2], [6.5, 8.3], [10, 6.9], [14.5, 6.4], [20, 7.5], [24.5, 8.7], [28.2, 9.5], [30.6, 7.4], [32, 4.2], [33.4, 2.7]];
const WAIST = 5; // radene opp til og med denne er tights, og toppen går litt ned i dem

/* Musklene som jobber: på lemmene som faste former, på overkroppen som [fra, til, side, ytterst, innerst] */
const ON_LIMB = {
  quad: ['thigh', limb([[2, 4.6, -2.6], [8, 4.9, -1.4], [15, 3.9, -1.2], [22, 2.6, -1.8]])],
  ham: ['thigh', limb([[4, -2.6, 4.4], [9, -1.2, 4.6], [16, -1, 3.5], [22, -1.6, 2.5]])],
  biceps: ['upper', limb([[3, 2.2, -.8], [8, 2, .2], [13, 1.6, 0], [16, 1.2, -.6]])],
  triceps: ['upper', limb([[3, -.6, 2.2], [8, .2, 2.1], [13, 0, 1.7], [16.5, -.6, 1.2]])],
  delt: ['upper', limb([[-2.6, 1], [-1, 2.3], [2, 2.4], [6, 1.5], [8.5, .5]])],
};
const ON_TORSO = {
  back: [17, 29, -1, .86, .1], lat: [10, 26, -1, .86, .05], erector: [4, 17, -1, .86, .35],
  chest: [19.5, 28, 1, .88, .3], abs: [3.5, 18, 1, .84, .3], low: [-1, 9.5, 1, .84, .2], oblique: [5, 18, 1, .6, -.6],
};
const both = (...m) => [1, -1].map((q) => [m[0], m[1], q, m[2], m[3]]);
const ON_FRONT = { lat: both(11, 26, .92, .3), oblique: both(7.5, 18, .9, .4) };
const MUSCLE = {
  kne: ['quad'], hofte: ['ham', 'glute'], ettbein: ['quad', 'glute'], sete: ['glute'], ro: ['back'], trekk: ['lat'], press: ['chest'],
  skulder: ['delt'], triceps: ['triceps'], biceps: ['biceps'], kjerne: ['abs'], skra: ['oblique'], nedre: ['low'],
};

/* ---------- Skjelett ---------- */

const add = (p, [x, y], k = 1) => [p[0] + x * k, p[1] + y * k];
const up = (a) => [Math.sin(a * R), Math.cos(a * R)];
const fwd = (a) => [Math.cos(a * R), -Math.sin(a * R)];
const rot = ([x, y], a) => [x * Math.cos(a * R) + y * Math.sin(a * R), y * Math.cos(a * R) - x * Math.sin(a * R)];
const pair = (v) => (Array.isArray(v) ? v : [v, v]);

/** To ledd med faste lengder fra o til mål e. side avgjør hvilken vei leddet bøyes. */
function reach(o, e, l1, l2, side) {
  const dx = e[0] - o[0], dy = e[1] - o[1], d = Math.hypot(dx, dy) || .01;
  const c = Math.min(Math.max(d, Math.abs(l1 - l2) + .01), l1 + l2 - .01);
  const u = [dx / d, dy / d], x = (c * c + l1 * l1 - l2 * l2) / (2 * c), y = side * Math.sqrt(Math.max(l1 * l1 - x * x, 0));
  return { o, j: [o[0] + u[0] * x - u[1] * y, o[1] + u[1] * x + u[0] * y], e: add(o, u, c), miss: Math.abs(d - c) };
}

/** Samme lem gitt som vinkler. */
function swing(o, [a, bend], l1, l2, side, q) {
  const dir = (v) => [q * Math.sin(v * R), -Math.cos(v * R)];
  const j = add(o, dir(a), l1);
  return { o, j, e: add(j, dir(a + side * bend), l2), miss: 0 };
}

const handOf = (ex, key) => (ex.flatFar && key === 'f' ? 'flat' : ex.hand);

function solve(p, ex) {
  if (p.b) {
    const toe = [p.b[1] + 8.6, 10.1], drop = p.b[0] - toe[1], dx = Math.sqrt(77.48 ** 2 - drop ** 2);
    p = { l: [p.b[1], 4, 66], L: [p.b[1], 4.2, 66], ...p, S: [toe[0] + dx, p.b[0]], t: Math.atan2(dx, drop) / R };
  }
  const f = ex.front, [ta, tb] = pair(p.t), [sf, su] = p.s, len = p.z;
  const hip = p.h ?? add(add(add(p.S, fwd(tb), -sf), up(tb), -HIGH - su), up(ta), -LOW);
  const waist = add(hip, up(ta), LOW * len), chest = add(waist, up(tb), HIGH * len);
  const sh = add(add(chest, fwd(tb), sf), up(tb), su);
  const s = { ta, tb, hip, waist, chest, sh, len, tw: p.w, head: tb + p.n };
  s.neck = add(chest, up(tb), 4.5);
  s.ch = (x, y) => add(add(sh, fwd(tb), x), up(tb), y);
  s.pv = (x, y) => add(add(hip, fwd(ta), x), up(ta), y);
  const [ml, ms] = p.m;
  for (const [key, q] of [['n', 1], ['f', -1]]) {
    const far = key === 'f', flat = handOf(ex, key) === 'flat' ? 0 : GRIP, [ku, kf] = far ? p.k.slice(2) : p.k, pick = (lo, hi) => (far ? p[hi] : p[lo]);
    const mir = (v) => (f && v ? [2 * (p.h?.[0] ?? 0) - v[0], ...v.slice(1)] : v);
    // Beina
    const hj = f ? add(hip, fwd(ta), q * 4.6) : hip;
    const lx = pick('lx', 'Lx') ?? (far && !p.L ? p.lx : null), lt = pick('l', 'L') ?? (far ? mir(p.l) : null);
    let leg, foot;
    if (lx) {
      leg = swing(hj, lx, THIGH * ml, SHANK * ms, -1, f ? q : 1);
      foot = lx[1] - lx[0] + (lx[2] ?? 0);
    } else {
      const [x, y, lift = 0, pitch = 0] = lt;
      const ankle = lift ? add([x + 9, y - 3.6], rot([-9, 3.6], lift)) : [x, y];
      leg = reach(hj, ankle, THIGH * ml, SHANK * ms, f ? q : 1);
      foot = lift + pitch;
    }
    s[`leg${key}`] = { ...leg, foot };
    // Armene
    const sj = f ? add(add(sh, up(tb), -1), fwd(tb), q * 8.4 * Math.cos(s.tw * R)) : add(sh, fwd(tb), -2.6 * q * s.tw);
    const ax = pick('ax', 'Ax') ?? (far && !p.A ? p.ax : null);
    const grip = !ax && (ex.grip?.(s, q) ?? pick('a', 'A') ?? mir(p.a));
    const bend = f ? -q : ex.flip ? 1 : -1;
    s[`arm${key}`] = ax ? swing(sj, ax, UPPER * ku, (FORE + flat) * kf, 1, f ? q : 1)
      : reach(sj, grip, UPPER * ku, (FORE + flat) * kf, bend);
  }
  return s;
}

/* ---------- Tegning ---------- */

const el = (tag, attrs, parent) => {
  const e = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  parent?.append(e);
  return e;
};
const place = (e, o, j, len) => {
  const dx = j[0] - o[0], dy = o[1] - j[1], d = Math.hypot(dx, dy) || .01;
  e.setAttribute('transform', `matrix(${n1(dx / len)} ${n1(dy / len)} ${(-dy / d).toFixed(3)} ${(dx / d).toFixed(3)} ${n1(o[0])} ${n1(-o[1])})`);
};
const turn = (e, o, a) => e.setAttribute('transform', `translate(${n1(o[0])} ${n1(-o[1])})rotate(${n1(a)})`);

function torsoPath(s, rows, front) {
  const w = front ? 1 - .28 * Math.abs(Math.sin(s.tw * R)) : 1;
  // Ryggraden som en myk bue: retningen går gradvis fra bekken til bryst
  const at = (d, off) => {
    const bend = Math.min(Math.max((d - 4) / 18, 0), 1), a = s.ta + (s.tb - s.ta) * bend;
    const k = d * s.len, c = add(add(s.hip, up(s.ta), Math.min(k, LOW * s.len)), up(s.tb), Math.max(k - LOW * s.len, 0));
    const p = add(c, fwd(a), off);
    return [p[0], -p[1]];
  };
  return smooth([...rows.map(([d, f]) => at(d, f * (d > 12 ? w : 1))), ...rows.map(([d, f, b = f]) => at(d, -b * (d > 12 ? w : 1))).reverse()]);
}

function musclePath(s, [from, to, side, outer, inner], rows, front) {
  const col = side > 0 ? 1 : rows[0].length > 2 ? 2 : 1;
  const width = (d) => {
    const i = Math.max(rows.findIndex((r) => r[0] >= d), 1), [a, b] = [rows[i - 1], rows[i]];
    return a[col] + (b[col] - a[col]) * (d - a[0]) / (b[0] - a[0]);
  };
  const band = Array.from({ length: 5 }, (_, i) => {
    const d = from + (to - from) * i / 4, pinch = [.45, .9, 1, .9, .45][i], m = (outer + inner) / 2, h = (outer - inner) / 2 * pinch;
    const hi = width(d) * (m + h), lo = width(d) * (m - h);
    return side > 0 ? [d, hi, -lo] : [d, -lo, hi];
  });
  return torsoPath(s, band, front);
}

/** Tegner kroppen i gruppen g og gir tilbake en funksjon som setter stillingen. */
function body(g, ex, muscles) {
  const f = ex.front, set = [];
  const layer = {};
  for (const k of ['farGear', 'far', 'farArm', 'trunk', 'nearLeg', 'nearGear', 'nearArm']) layer[k] = el('g', {}, g);
  // Forfra ligger armene bak toppen, så skuldrene kommer naturlig ut av den, hvis de ikke krysser kroppen
  const arms = f && !ex.cross ? layer.far : layer.nearArm;

  const limbs = (key, legTo, armTo) => {
    const far = key === 'f' && !f, tights = far ? TONE.tightsFar : TONE.tights, skin = far ? TONE.skinFar : TONE.skin;
    const part = (to, name, fill) => {
      const e = el('g', {}, to);
      el('path', { d: SHAPE[f && SHAPE[`${name}F`] ? `${name}F` : name], fill }, e);
      for (const m of muscles) {
        if (far || ON_LIMB[m]?.[0] !== name) continue;
        el('path', { d: ON_LIMB[m][1], fill: name === 'upper' ? 'var(--muscle-skin)' : TONE.muscle, opacity: .8 }, e);
      }
      return e;
    };
    const drawArm = () => {
      const mode = handOf(ex, key), reachLen = mode === 'flat' ? FORE : FORE + GRIP;
      const fore = part(armTo, 'fore', skin), hand = part(armTo, mode ? 'open' : 'fist', skin), upper = part(armTo, 'upper', skin);
      set.push((s) => {
        const a = s[`arm${key}`];
        place(upper, a.o, a.j, UPPER);
        place(fore, a.j, a.e, reachLen);
        const wrist = add(a.j, [a.e[0] - a.j[0], a.e[1] - a.j[1]], FORE / reachLen);
        if (mode === 'flat') turn(hand, a.e, ex.palm ?? 0);
        else place(hand, wrist, a.e, GRIP);
      });
    };
    const drawLeg = () => {
      const shank = part(legTo, 'shank', tights), foot = part(legTo, 'foot', skin), thigh = part(legTo, 'thigh', tights);
      set.push((s) => {
        const a = s[`leg${key}`];
        place(thigh, a.o, a.j, THIGH); place(shank, a.j, a.e, SHANK);
        turn(foot, a.e, f ? ex.toes ?? 0 : a.foot);
      });
    };
    drawLeg(); drawArm();
  };
  limbs('f', f ? layer.nearLeg : layer.far, f ? arms : layer.farArm);

  const rows = f ? TORSO_F : TORSO, lower = [...rows.slice(0, WAIST + 1), f ? [10.9, 5.6] : [10.9, 4, 3.8]], upper = [[7.5, 4.4], ...rows.slice(WAIST)];
  const neck = el('path', { d: SHAPE.neck, fill: TONE.skin }, layer.trunk);
  const top = el('path', { fill: TONE.top }, layer.trunk), hips = el('path', { fill: TONE.tights }, layer.trunk);
  const marks = muscles.flatMap((m) => (f ? ON_FRONT[m] : ON_TORSO[m] && [ON_TORSO[m]]) ?? [])
    .map((m) => [m, el('path', { fill: TONE.muscle, opacity: .8 }, layer.trunk)]);
  const head = el('g', {}, layer.trunk);
  if (f !== 'back') el('path', { d: f ? SHAPE.headF : SHAPE.head, fill: TONE.skin }, head);
  for (const d of f ? [f === 'back' ? SHAPE.hairB : SHAPE.hairF, SHAPE.bunF] : [SHAPE.hair, SHAPE.bun]) el('path', { d, fill: TONE.hair }, head);
  set.push((s) => {
    top.setAttribute('d', torsoPath(s, upper, f));
    hips.setAttribute('d', torsoPath(s, lower, f));
    for (const [m, e] of marks) e.setAttribute('d', musclePath(s, m, rows, f));
    const hd = add(add(s.neck, up(s.head), 2.2), fwd(s.head), f ? 0 : .6);
    place(neck, s.neck, hd, 2.2);
    turn(head, hd, s.head);
  });
  limbs('n', layer.nearLeg, arms);
  if (!f && muscles.includes('glute')) {
    const glute = el('ellipse', { rx: 2.7, ry: 4.6, fill: TONE.muscle, opacity: .8 }, layer.nearLeg);
    set.push((s) => turn(glute, s.pv(-3.9, .8), s.ta - 8));
  }
  // Når armene svinger fra side til side, må de også bytte plass foran og bak kroppen
  if (ex.swing) set.push((s) => {
    if (s.tw > 0) g.append(layer.farArm, layer.nearArm);
    else { layer.far.after(layer.farArm); layer.trunk.after(layer.nearArm); }
  });
  return { layer, pose: (s) => set.forEach((fn) => fn(s)) };
}

/* ---------- Utstyr ---------- */
// Hvert utstyr er { at: lag, draw(g) → oppdatering(skjelett) eller ingenting, box: punkter utsnittet må ha med }

const stroke = (w = .55) => ({ fill: 'none', stroke: TONE.line, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
const hand = (k) => (s) => s[`arm${k}`].e;
const line = (...pts) => ({ at: 'back', box: pts, draw: (g) => void el('path', { d: `M${pts.map(([x, y]) => `${x} ${-y}`).join('L')}`, ...stroke(.9) }, g) });
/** Pute fra a til b med tykkelse, tegnet på undersiden av linjen. */
const pad = (a, b, w = 4) => ({ at: 'back', box: [a, b], draw: (g) => {
  const e = el('rect', { width: n1(Math.hypot(b[0] - a[0], b[1] - a[1])), height: w, rx: 1.5, fill: TONE.pad, stroke: TONE.line, 'stroke-width': .55 }, g);
  turn(e, a, -Math.atan2(b[1] - a[1], b[0] - a[0]) / R);
} });
const bench = (x1, x2, y = 24) => [pad([x1, y], [x2, y]), line([x1 + 5, y - 4], [x1 + 5, 0]), line([x2 - 5, y - 4], [x2 - 5, 0])];
const mat = (x1, x2) => ({ at: 'back', box: [], draw: (g) => void el('rect', { x: x1, y: -.9, width: x2 - x1, height: 1.5, rx: .7, fill: mix(INK, 20) }, g) });
/** Matte sett litt ovenfra, så det som peker bakover, ligger på den: venstre og høyre kant, og hvor langt den går ned og opp. */
const deepMat = (x1, x2, down, up) => ({ at: 'back', box: [[x1 + down, -down], [x2 + down, -down], [x1 - up, up]], draw: (g) => void el('path', {
  d: `M${x1 + down} ${down}H${x2 + down}L${x2 - up} ${-up}H${x1 - up}Z`, fill: mix(INK, 9), stroke: mix(INK, 16), 'stroke-width': .5, 'stroke-linejoin': 'round' }, g) });
const box = (x, w, h) => ({ at: 'back', box: [[x, 0], [x + w, h]], draw: (g) => void el('rect', { x, y: -h, width: w, height: h, rx: 1, fill: TONE.pad, stroke: TONE.line, 'stroke-width': .55 }, g) });
/** Stang sett fra enden, med skive. */
const plate = (r, at = hand('n'), layer = 'front') => ({ at: layer, pad: r, track: at, draw: (g) => {
  const e = el('g', {}, g);
  el('circle', { r, fill: TONE.pad, 'fill-opacity': .45, stroke: TONE.line, 'stroke-width': .7 }, e);
  if (r > 5) el('circle', { r: r * .72, ...stroke(.35) }, e);
  el('circle', { r: 1.5, fill: TONE.line }, e);
  return (s) => turn(e, at(s), 0);
} });
const grip = (r = 1.3) => ({ at: 'front', draw: (g) => { const e = el('circle', { r, fill: mix(INK, 80) }, g); return (s) => turn(e, s.armn.e, 0); } });
/** Manual: fra enden (end) eller fra siden, dreid i forhold til underarmen. */
const dumbbell = (k, { end, a = 90, at, abs, same } = {}) => ({ at: same && !end || k === 'f' && !same ? 'farGear' : end ? 'front' : 'nearGear', pad: 5, track: at ?? hand(k), draw: (g) => {
  const e = el('g', {}, g), tone = mix(INK, k === 'f' && !same ? 40 : 64);
  if (end) {
    el('circle', { r: 4.1, fill: tone }, e);
    el('circle', { r: 2.5, fill: 'none', stroke: 'var(--surface)', 'stroke-width': .35, opacity: .6 }, e);
  } else {
    el('path', { d: 'M-4 0H4', stroke: tone, 'stroke-width': 1.5 }, e);
    for (const x of [-7.2, 3.4]) el('rect', { x, y: -3.5, width: 3.8, height: 7, rx: 1, fill: tone }, e);
  }
  return (s) => {
    const m = s[`arm${k}`], [dx, dy] = [m.e[0] - m.j[0], m.j[1] - m.e[1]];
    turn(e, at ? at(s) : m.e, abs ?? Math.atan2(dy, dx) / R + a);
  };
} });
const bells = (o) => [dumbbell('f', o), dumbbell('n', o)];
/** Snor eller strikk mellom to punkter som kan flytte seg. */
const rope = (a, b, w = .5, at = 'back') => ({ at, draw: (g) => {
  const e = el('path', stroke(w), g), v = (p, s) => (typeof p === 'function' ? p(s) : p);
  return (s) => { const [p, q] = [v(a, s), v(b, s)]; e.setAttribute('d', `M${n1(p[0])} ${n1(-p[1])}L${n1(q[0])} ${n1(-q[1])}`); };
} });
/** Kabelapparat: søyle med vektmagasin, og trinse i høyden y. d er siden hun står på. */
const tower = (x, y, to = hand('n'), h = 108, d = -1) => [
  { at: 'back', box: [[x, 0], [x + 10, h]], draw: (g) => {
    el('path', { d: `M${x} 0V${-h}H${x + 10}V0`, ...stroke(.7) }, g);
    for (let i = 0; i < 7; i++) el('rect', { x: x + 2, y: -5 - i * 3.6, width: 6, height: 2.8, rx: .5, fill: TONE.pad, stroke: TONE.line, 'stroke-width': .35 }, g);
    el('path', { d: `M${x + 5} ${-h}V-29.4`, ...stroke(.35) }, g);
    el('circle', { cx: d < 0 ? x - 1.5 : x + 11.5, cy: -y, r: 2, fill: 'var(--surface)', stroke: TONE.line, 'stroke-width': .7 }, g);
  } },
  rope([d < 0 ? x - 2.5 : x + 12.5, y], to),
];
/** Rull som følger et punkt, på en arm fra dreiepunktet. */
const roller = (pivot, at, r = 2.4) => [rope(pivot, at, .9), { at: 'front', draw: (g) => {
  const e = el('circle', { r, fill: TONE.pad, stroke: TONE.line, 'stroke-width': .6 }, g);
  return (s) => turn(e, at(s), 0);
} }];
const onShank = (k, d, off) => (s) => {
  const { j, e } = s[`leg${k}`], u = [(e[0] - j[0]) / SHANK, (e[1] - j[1]) / SHANK];
  return [j[0] + u[0] * d - u[1] * off, j[1] + u[1] * d + u[0] * off];
};

/* ---------- Øvelsene ---------- */
// k: stillingene. To gir frem og tilbake, tre gir 0-1-0-2 (annenhver side). mid er et punkt bevegelsen går gjennom.

const BASE = { t: 0, n: 0, s: [0, 0], k: [1, 1], m: [1, 1], w: 0, z: 1 };
const STAND = { h: [0, 52.5], t: 3, l: [0, 4], L: [2.5, 4.6] };
const LYING = { h: [10, 31.6], t: -93, n: 7, l: [35, 4], L: [37, 4.6] };
const hang = (x, len = 36.2) => (s) => [x(s), s.sh[1] - Math.sqrt(len ** 2 - (x(s) - s.sh[0]) ** 2)];
const KETTLE = { at: (s) => s.ch(9.5, -8), abs: 90 };
const CHEST_ROW = { h: [2, 51.5], t: 78, n: -18, l: [-2, 4], L: [-14, 30, 0, 165], A: [30, 27.5] };
const SEAT = (x, y, back = 0, h = 32) => [pad([x - 7, y], [x + 13, y]), line([x + 3, y - 4], [x + 3, 0]), line([x - 6, 0], [x + 14, 0]),
  pad([x - 7 - Math.sin(back * R) * h, y + 3 + h], [x - 7, y + 3])];

const EX = {
  kneboy: { k: [
    { h: [2, 52.2], t: 7, n: -4, l: [0, 4], L: [3, 4.6], k: [.72, .74] },
    { h: [-12.5, 25], t: 38, n: -26 }],
    flip: 1, grip: (s) => s.ch(-5.5, 2.5), gear: [plate(9.5)] },
  'goblet-kneboy': { k: [
    { h: [0, 52.6], t: 3, l: [0, 4], L: [3, 4.6], k: [.8, .8] },
    { h: [-10, 24], t: 24, n: -14 }],
    grip: (s) => s.ch(8.5, -5), gear: [dumbbell('n', KETTLE)] },
  beinpress: { k: [
    { h: [0, 15], t: -47, n: 14, l: [33, 48, 0, -135], L: [35, 49, 0, -135], a: [6, 11] },
    { l: [19, 34, 0, -135], L: [21, 35, 0, -135] }],
    gear: [pad([-31, 36], [-4, 9]), pad([-4, 9], [8, 9]), line([-14, 0], [-4, 7]), line([20, 0], [68, 48]), line([60, 0], [60, 40]), line([-16, 0], [64, 0]),
      { at: 'back', box: [], draw: (g) => {
        const e = el('path', { d: 'M4.8 -12V13M4.8 -4L18 24.7M4.8 11L18 24.7', ...stroke(1.1) }, g);
        return (s) => turn(e, s.legn.e, -45);
      } }] },
  beinspark: { k: [
    { h: [0, 30], t: -10, n: 8, lx: [88, 92], Lx: [88, 89], a: [5, 23] },
    { lx: [88, 8], Lx: [88, 5] }],
    gear: [...SEAT(0, 24, 8), line([13, 22], [24, 22], [24, 0]), line([10, 0], [32, 0]), ...roller((s) => s.legn.j, onShank('n', 20, 4.4))] },
  'kneboy-egenvekt': { k: [
    { ...STAND, ax: [6, 14] },
    { h: [-12.5, 25], t: 34, n: -24, ax: [88, 8] }] },

  'rumensk-markloft': { k: [
    { h: [1.5, 52.3], t: 4, l: [0, 4], L: [3, 4.6] },
    { h: [-16, 49.3], t: 70, n: -14 }],
    grip: hang((s) => 6.6 - 2 * Math.sin(s.tb * R)), gear: [plate(11)] },
  'rumensk-manualer': { k: [
    { h: [1.5, 52.3], t: 4, l: [0, 4], L: [3, 4.6] },
    { h: [-16, 49.3], t: 70, n: -14 }],
    grip: hang((s) => 6.6 - 2 * Math.sin(s.tb * R)), gear: bells({ end: 1 }) },
  markloft: { k: [
    { h: [-17, 35], t: 60, n: -22, l: [0, 4], L: [3, 4.6] },
    { h: [1.5, 52.3], t: 4, n: 0 }], mid: { h: [-13, 46.5], t: 48, n: -16 },
    grip: hang(() => 7), gear: [plate(13)], m: ['ham', 'glute', 'erector'] },
  larcurl: { k: [
    { h: [0, 31.5], t: 88, n: -12, lx: [-91, 8, 20], Lx: [-91, 5, 20], a: [42, 14], A: [43.5, 14] },
    { lx: [-91, 112, 20], Lx: [-91, 109, 20] }],
    gear: [pad([-18, 24], [44, 24]), line([-12, 20], [-12, 0]), line([34, 20], [34, 0]), line([42.5, 20], [42.5, 10]), ...roller((s) => s.legn.j, onShank('n', 21, -4.2))] },
  rygghev: { k: [
    { h: [30, 49], t: 128, n: 0, l: [-3.5, 14, 0, 44], L: [-2, 14.6, 0, 44], k: [.8, .8] },
    { t: 47 }],
    grip: (s) => s.ch(8, -3), gear: [pad([20, 31.5], [33, 43]), line([28, 34], [28, 0]), line([-10, 0], [36, 0]), line([-11, 16], [3, 2]), line([-5, 10], [-5, 0]), line([-5, 4], [28, 22])], m: ['erector', 'glute', 'ham'] },

  utfall: { k: [
    { h: [-36, 52.5], t: 3, l: [-36, 4], L: [-34, 4.6], ax: [0, 6] },
    { h: [-9, 28.5], t: 5, l: [14, 4], L: [-37, 4.6, 58] }], mid: { h: [-22, 49], t: 4, l: [-8, 11], L: [-36.5, 4.6, 30] },
    gear: bells({ abs: 0 }) },
  'omvendt-utfall': { k: [
    { h: [14, 52.5], t: 3, l: [14, 4], L: [16, 4.6], ax: [0, 6] },
    { h: [-9, 28.5], t: 8, L: [-37, 4.6, 58] }], mid: { h: [6, 46], t: 6, L: [-12, 11, 22] },
    gear: bells({ abs: 0 }) },
  'bulgarsk-utfall': { k: [
    { h: [-4, 49.5], t: 8, l: [6, 4], L: [-35, 27, 0, 158], ax: [0, 6] },
    { h: [-12, 28.5], t: 16, n: -6 }],
    gear: [...bench(-50, -26, 23), ...bells({ abs: 0 })] },
  oppsteg: { k: [
    { h: [-3, 51.5], t: 12, n: -6, l: [15, 26], L: [-9, 4], ax: [0, 8] },
    { h: [15, 74.8], t: 3, n: 0, L: [17, 26.6] }], mid: { h: [8, 62], t: 14, n: -6, L: [-4, 27, 25] },
    gear: [box(8, 32, 22), ...bells({ abs: 0 })] },

  'hip-thrust': { k: [
    { S: [-27, 30], t: -50, n: 22, l: [22, 4], L: [24, 4.6] },
    { t: -91, n: 42 }],
    grip: (s) => s.pv(9, 3), gear: [...bench(-50, -24), plate(11, (s) => s.pv(9, 3))], m: ['glute', 'ham'] },
  seteloft: { k: [
    { S: [-28, 6.8], t: -93, n: 6, l: [17, 4], L: [19, 4.6], a: [3.4, 1.5] },
    { t: [-117, -113], n: 22 }],
    hand: 'flat', gear: [mat(-52, 34)], m: ['glute', 'ham'] },
  'ettbeins-seteloft': { k: [
    { S: [-28, 6.8], t: -93, n: 6, l: [17, 4], Lx: [128, 4, 10], a: [3.4, 1.5] },
    { t: [-117, -113], n: 22, Lx: [116, 2, 10] }],
    hand: 'flat', gear: [mat(-52, 34)], m: ['glute', 'ham'] },
  kabelspark: { k: [
    { h: [0, 52.4], t: 12, n: -6, lx: [12, 8], L: [1, 4], a: [34, 66] },
    { t: 16, n: -8, lx: [-30, 6] }],
    gear: tower(36, 8, onShank('n', 22, 0)), m: ['glute'] },

  'sittende-roing': { k: [
    { h: [0, 15], t: 9, n: -5, s: [2, 0], l: [43, 17, 0, -80], L: [45, 17.6, 0, -80], a: [42.2, 36] },
    { t: -4, n: 2, s: [-1.5, 0], a: [10.5, 29] }],
    gear: [pad([-12, 8], [22, 8], 3), line([5, 5], [5, 0]), line([-8, 0], [66, 0]), line([45.8, 10], [49, 28]), ...tower(66, 32, undefined, 84), grip(1.5)] },
  'staende-roing': { k: [{ ...CHEST_ROW, a: [30, 21] }, { a: [12, 45] }], flatFar: 1,
    gear: [...bench(-34, 44, 25), dumbbell('n', { abs: 0 })], m: ['back', 'lat'] },
  stangroing: { k: [
    { h: [-15, 48.5], t: 60, n: -18, l: [0, 4], L: [3, 4.6], a: [7, 27] },
    { a: [1.5, 45.5], k: [.92, .95] }],
    gear: [plate(10)], m: ['back', 'lat'] },
  brystroing: { k: [
    { h: [-8, 42.5], t: 48, n: -18, l: [-47.5, 4, 45], L: [-45.5, 4.6, 45], a: [15, 25.5] },
    { a: [7, 46], s: [-1.5, 0] }],
    gear: [pad([-4, 36.4], [20, 58]), line([-2, 33], [-2, 0]), line([17, 51], [6, 0]), line([-8, 0], [22, 0]), ...bells({ abs: 0 })] },

  nedtrekk: { front: 'back', k: [
    { h: [0, 29], t: 0, l: [7.5, 4], m: [.1, .95], a: [21, 88], s: [0, 1.5], k: [.97, .97] },
    { a: [21, 60], s: [0, 0], k: [.9, .85] }],
    gear: [
      { at: 'back', box: [[-16, 102], [16, 102]], draw: (g) => void el('path', { d: 'M-32 0V-102H32V0', ...stroke(.9) }, g) },
      pad([-14, 38.5], [14, 38.5], 3.6),
      rope([0, 102], (s) => [0, s.armn.e[1] + 4], .5),
      { at: 'back', box: [], draw: (g) => {
        const e = el('path', { d: 'M-31 3.5L-25 0H25L31 3.5M-5 0L0 -4L5 0', ...stroke(1.4) }, g);
        return (s) => turn(e, [0, s.armn.e[1]], 0);
      } },
      { at: 'front', box: [], draw: (g) => { el('rect', { x: -12, y: -23.5, width: 24, height: 4.4, rx: 2, fill: mix(INK, 14), stroke: TONE.line, 'stroke-width': .55 }, g); el('path', { d: 'M0 -19V0M-8 0H8', ...stroke(.9) }, g); } },
    ] },
  'pullups-strikk': { k: [
    { S: [-2, 75], t: 2, n: -8, s: [0, 1.5], lx: [12, 82, 30], Lx: [8, 82, 30], a: [3, 111] },
    { S: [-4.5, 107], t: -4, n: -6, s: [0, 0] }],
    gear: [plate(1.6, () => [3, 111], 'front'), rope([3, 111], onShank('n', 4, -2.5), 1.3, 'nearGear'), line([32, 0], [32, 111], [3, 111])] },
  'strake-nedtrekk': { k: [
    { h: [-4, 52.4], t: 22, n: -10, l: [0, 4], L: [3, 4.6], ax: [112, 12], k: [1, 1] },
    { t: 14, n: -4, ax: [8, 12] }],
    gear: [...tower(48, 104), grip()] },
  pullover: { k: [{ ...LYING, ax: [176, 12] }, { ax: [252, 18] }],
    gear: [...bench(-47, 18), dumbbell('n', { a: 0 })], m: ['lat', 'chest'] },

  benkpress: { k: [{ ...LYING, a: [-18, 65.5] }, { a: [-11, 40.5], k: [.72, 1] }],
    gear: [line([-33, 0], [-33, 60], [-30, 60]), ...bench(-47, 18), plate(10)] },
  pushups: { hand: 'flat', k: [
    { b: [33.3, -83], n: -14, a: [0, 1.8] }, { b: [12.5, -83], n: -10, k: [.62, 1] }], gear: [] },
  manualpress: { k: [{ ...LYING, a: [-12, 43], k: [.75, 1] }, { a: [-18, 65.5], k: [1, 1] }],
    gear: [...bench(-47, 18), ...bells({ end: 1 })] },
  brystpress: { k: [
    { h: [0, 29], t: -8, n: 8, l: [25, 4], L: [27, 4.6], a: [9, 50], k: [.85, .9] },
    { a: [31, 53], k: [1, 1] }],
    gear: [...SEAT(0, 22.5, 8, 36), rope([2, 98], hand('n'), 1.1), line([-22, 0], [-22, 98], [2, 98]), line([-26, 0], [14, 0]), grip(1.5)] },

  skulderpress: { front: 1, k: [
    { h: [0, 52.9], l: [6, 4], a: [20, 88] }, { a: [11, 118], s: [0, 1.5] }],
    gear: bells({ abs: 0, same: 1 }) },
  'skulderpress-apparat': { k: [
    { h: [0, 29], t: -5, n: 5, l: [25, 4], L: [27, 4.6], a: [8, 63], k: [.9, 1] },
    { a: [2, 93.5], s: [0, 1.5], k: [1, 1] }],
    gear: [...SEAT(0, 22.5, 5, 36), rope([-22, 84], hand('n'), 1.1), line([-22, 0], [-22, 84]), line([-26, 0], [14, 0]), grip(1.5)] },
  stangpress: { k: [
    { h: [1, 52.8], t: -3, n: -3, l: [0, 4], L: [3, 4.6], a: [9, 85], k: [.9, .9] },
    { t: 1, n: 3, s: [0, 1.5], a: [2, 118.5], k: [1, 1] }], mid: { t: -4, n: -6, a: [8.5, 101], k: [1, 1, 1, 1] },
    gear: [plate(10)] },
  sidehev: { front: 1, k: [
    { h: [0, 52.9], l: [6, 4], ax: [9, 6] }, { ax: [84, 8] }], gear: bells({ end: 1, same: 1 }) },

  tricepspress: { k: [
    { ...STAND, t: 8, n: -3, h: [-2, 52.6], ax: [4, 108] }, { ax: [2, 8] }],
    gear: [...tower(30, 104), grip()] },
  'fransk-press': { k: [
    { ...STAND, t: 0, s: [0, 1.5], ax: [168, 146] }, { ax: [176, 6] }], gear: [dumbbell('n', { a: 0 })] },
  kickback: { k: [{ ...CHEST_ROW, ax: [-80, 84] }, { ax: [-80, 6] }], flatFar: 1,
    gear: [...bench(-34, 44, 25), dumbbell('n')] },
  benkdips: { hand: 'flat', k: [
    { h: [3.5, 29], t: -3, l: [42, 4, 0, -12], L: [44, 4.6, 0, -12], a: [-4, 26] },
    { h: [5, 17], t: -3, n: 4 }], gear: bench(-30, 0, 24.5) },

  bicepscurl: { k: [{ ...STAND, ax: [-2, 10] }, { ax: [10, 128] }], gear: bells({ end: 1 }) },
  hammercurl: { k: [{ ...STAND, ax: [-2, 10] }, { ax: [10, 122] }], gear: bells() },
  kabelcurl: { k: [{ ...STAND, h: [-1, 52.5], t: 0, ax: [0, 12] }, { ax: [10, 122] }], gear: [...tower(38, 8), grip()] },
  stangcurl: { k: [{ ...STAND, ax: [0, 14] }, { ax: [10, 128] }], gear: [plate(8)] },

  planke: { hold: 2600, k: [
    { S: [-6, 19.6], t: 92, n: -18, l: [-84.7, 4, 62], L: [-84.4, 4.4, 62], ax: [20, 70] },
    { S: [0, 20], t: 82.6, n: -10, ax: [0, 90] }], gear: [mat(-84, 22)] },
  'dead-bug': { hand: 'open', k: [
    { S: [-28, 6.8], t: -93, n: 6, lx: [180, 90], Lx: [180, 90], ax: [178, 4], Ax: [178, 4] },
    { lx: [102, 4, 20], Ax: [256, 4] }, { Lx: [102, 4, 20], ax: [256, 4] }], gear: [mat(-66, 50)] },
  'bird-dog': { hand: 'flat', k: [
    { h: [0, 28], t: 77, n: -8, lx: [0, 90, 88], Lx: [0, 90, 88], a: [28.5, 2.6], A: [30, 2.6] },
    { lx: [-88, 4, 20], A: [59, 38] }, { Lx: [-88, 4, 20], a: [59, 38] }], gear: [mat(-34, 44)] },
  situps: { k: [
    { h: [0, 8.2], t: -93, n: 8, l: [22, 4], L: [24, 4.6], k: [.8, .8] },
    { t: [-42, 4], n: 14 }], grip: (s) => s.ch(8, 0), gear: [mat(-52, 38)] },

  'russian-twist': { swing: 1, k: [
    { h: [0, 8], t: [-38, -32], n: 14, w: 1, l: [31, 4.6, 0, -14], L: [33, 5, 0, -14], a: [5, 11], A: [6.5, 11.5] },
    { w: -1, a: [11, 12], A: [12.5, 12.5] }], mid: { a: [13, 38], A: [14, 38] }, gear: [mat(-34, 50)] },
  sideplanke: { front: 1, cross: 1, hold: 2600, toes: 135, above: 1, k: [
    { S: [21.3, 26.2], t: 51, n: 8, lx: [-87, 48], Lx: [77, -58], m: [1, .8], ax: [10, 40], A: [-6, 17], k: [1, .8, .8, .8] },
    { S: [26.4, 27.8], t: 67.7, n: 0, lx: [-67.7, 67.3], Lx: [58, -77], ax: [0, 50], A: [-1, 25] }], gear: [deepMat(-38, 42, 12, 18)] },
  sykkelcrunch: { k: [
    { h: [0, 7.6], t: [-84, -52], n: 20, lx: [158, 100], Lx: [106, 6, 20], w: 1, k: [.7, .7, 1, 1] },
    { lx: [106, 6, 20], Lx: [158, 100], w: -1, k: [1, 1, .7, .7] }], gear: [mat(-50, 50)], grip: (s) => s.ch(1, 9) },
  kabelrotasjon: { front: 1, cross: 1, k: [
    { h: [0, 52.6], l: [8, 4], w: 40, a: [-27, 72], A: [-29, 72], k: [1, 1, .65, .65] }, { w: -40, a: [29, 72], A: [27, 72], k: [.65, .65, 1, 1] }],
    mid: { a: [1.5, 72], A: [-1.5, 72], k: [.46, .46, .46, .46] },
    gear: [...tower(-52, 74, undefined, 108, 1), grip(1.6)] },

  'liggende-benhev': { hand: 'flat', k: [
    { S: [-28, 6.8], t: -93, n: 6, lx: [97, 3, 24], Lx: [99, 3, 24], a: [3, 1.5] }, { lx: [176, 4, 10], Lx: [178, 4, 10] }], gear: [mat(-52, 52)] },
  'omvendt-crunch': { hand: 'flat', k: [
    { S: [-28, 6.8], t: -93, n: 6, lx: [180, 92], Lx: [182, 92], a: [3, 1.5] }, { t: [-132, -94], lx: [226, 104], Lx: [228, 104] }], gear: [mat(-52, 34)] },
  fjellklatrer: { hand: 'flat', d: 700, hold: 120, k: [
    { b: [33.3, -83], n: -14, l: [-36, 15, 0, 62], L: [-82.7, 4, 66], a: [0, 1.8] },
    { l: [-82.7, 4, 66], L: [-36, 15, 0, 62] }], mid: { l: [-62, 20, 20, 55], L: [-62, 20, 20, 55] }, gear: [] },
};

/* ---------- Bevegelse ---------- */

/** fn over tall eller lister av tall; et enkelt tall gjelder alle plassene. */
const zip = (fn, ...v) => (v.some(Array.isArray)
  ? Array.from({ length: Math.max(...v.map((x) => x.length ?? 0)) }, (_, i) => fn(...v.map((x) => (Array.isArray(x) ? x[i] ?? 0 : x)))) : fn(...v));

/** Stillingen u (0 til 1) mellom a og b, i en myk bue gjennom m hvis den finnes. */
function between(a, b, u, m = {}) {
  const p = {};
  for (const key in b) {
    const x = a[key] ?? b[key], y = b[key];
    p[key] = zip((v, w) => v + (w - v) * u, x, y);
    if (key in m) p[key] = zip((v, via, c, d) => v + 4 * u * (1 - u) * (via - (c + d) / 2), p[key], m[key], x, y);
  }
  return p;
}

/** Utsnittet, alltid 4:3: kroppen gjennom hele bevegelsen og utstyret, med jevn luft rundt. */
function viewBox(ex, poses, gear) {
  let [x1, y1, x2, y2] = [1e9, 0, -1e9, 0];
  const see = ([x, y], r = 0) => { x1 = Math.min(x1, x - r); x2 = Math.max(x2, x + r); y1 = Math.min(y1, y - r); y2 = Math.max(y2, y + r); };
  for (const s of poses) {
    see(add(s.neck, up(s.head), 9), 7.5);
    for (const p of [s.hip, s.waist]) see(p, 7);
    for (const m of [s.legn, s.legf, s.armn, s.armf]) { see(m.j, 3); see(m.e, 4); }
    if (ex.hand) for (const m of [s.armn, s.armf]) see(m.e, 9);
    for (const m of [s.legn, s.legf]) see(add(m.e, rot([ex.front ? 0 : 10, -2], m.foot)));
    for (const g of gear) if (g.track) see(g.track(s), g.pad);
  }
  for (const g of gear) g.box?.forEach((p) => see(p));
  const w = Math.max(x2 - x1 + 14, (y2 - y1 + 12) * 4 / 3, 118), h = w * .75;
  return [(x1 + x2 - w) / 2, -(y1 + y2 + h) / 2, w, h].map(n1);
}

const names = new Map(LIBRARY.map((e) => [e.id, e]));
const running = new Set(), stateOf = new WeakMap();
let frame = 0, style;

function tick(now) {
  for (const svg of running) {
    if (svg.isConnected) stateOf.get(svg)(now);
    else running.delete(svg);
  }
  frame = running.size ? requestAnimationFrame(tick) : 0;
}

// Beveger seg bare når den er synlig. Fjernes den fra siden, melder observatøren det også.
const seen = typeof IntersectionObserver === 'function' && new IntersectionObserver((entries) => {
  for (const e of entries) running[e.isIntersecting ? 'add' : 'delete'](e.target);
  if (running.size && !frame) frame = requestAnimationFrame(tick);
});

export const hasFigure = (id) => Object.hasOwn(EX, id);

/**
 * Illustrasjon av øvelsen som <svg>, eller null hvis den ikke finnes.
 * still: true viser den mest talende stillingen uten bevegelse, et tall (0 til 1) velger hvor i bevegelsen.
 */
export function figure(id, { still } = {}) {
  if (still === false) still = null;
  if (!hasFigure(id)) return null;
  const ex = EX[id];
  const keys = ex.k.map((k) => ({ ...BASE, ...ex.k[0], ...k })).map((p) => ({ ...p, k: [...p.k, ...p.k].slice(0, 4) }));
  const gear = (ex.gear ?? []).flat(Infinity);
  const at = (from, to, u) => solve(between(keys[from], keys[to], u, ex.mid), ex);
  const box = viewBox(ex, keys.flatMap((_, i) => [at(0, i, .5), at(0, i, 1)]), gear), [x, , w] = box;
  const svg = el('svg', { viewBox: box.join(' '), role: 'img', 'aria-label': `Illustrasjon: ${names.get(id).name}`, class: 'figure' });
  if (!style?.isConnected) { style = document.createElement('style'); style.textContent = STYLE; document.head.append(style); }
  if (!ex.above) el('path', { d: `M${x + w * .06} .3H${x + w * .94}`, stroke: 'var(--line)', 'stroke-width': .6, 'stroke-linecap': 'round' }, svg);

  const muscles = ex.m ?? MUSCLE[names.get(id).move] ?? [];
  const draw = (parent, things = gear) => {
    const back = el('g', {}, parent), { layer, pose } = body(el('g', {}, parent), ex, muscles), front = el('g', {}, parent);
    const moving = things.map((g) => g.draw({ back, front }[g.at] ?? layer[g.at])).filter(Boolean);
    return (s) => { pose(s); for (const fn of moving) fn(s); };
  };
  const quiet = still == null && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (quiet) draw(el('g', { opacity: .22 }, svg), gear.filter((g) => g.track))(at(0, 1, 0));
  const set = draw(svg);

  if (still != null) set(at(0, 1, still === true ? 1 : still));
  else if (quiet) set(at(0, 1, 1));
  else {
    const order = keys.length > 2 ? [0, 1, 0, 2] : [0, 1], { d = 1500, hold = 350 } = ex;
    const steps = order.map((k, i) => ({ from: k, to: order[(i + 1) % order.length], rest: k === 0 ? Math.min(hold, 350) : hold }));
    const total = steps.reduce((t, s) => t + s.rest + d, 0);
    let t0;
    stateOf.set(svg, (now) => {
      let t = (now - (t0 ??= now)) % total, i = 0;
      while (t > steps[i].rest + d) t -= steps[i++].rest + d;
      const u = (1 - Math.cos(Math.PI * Math.max(t - steps[i].rest, 0) / d)) / 2;
      set(steps[i].from === 0 || keys.length < 3 ? at(steps[i].from, steps[i].to, u) : at(0, steps[i].from, 1 - u));
    });
    set(at(0, 1, 0));
    seen.observe?.(svg);
  }
  return svg;
}

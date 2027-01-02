// Tempo og fart for løpeturer ute: run er { km, sec }.

import { duration, num, parseNum } from './ui.js';

const oneDecimal = new Intl.NumberFormat('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const speed = ({ km, sec }) => km / (sec / 3600);
/** «11,0» km/t */
export const speedText = (run) => oneDecimal.format(speed(run));
/** «5:26 per km» */
export const pace = ({ km, sec }) => `${duration(sec / km)} per km`;
export const runText = (run) => `${num(run.km)} km · ${duration(run.sec)} · ${pace(run)}`;

/** Det hun har skrevet som { km, sec }, eller null til både distanse og tid er på plass. */
export function readRun({ km, h: hours, m, s }) {
  const run = {
    km: Math.round((parseNum(km) ?? 0) * 100) / 100,
    sec: Math.round((parseNum(hours) ?? 0) * 3600 + (parseNum(m) ?? 0) * 60 + (parseNum(s) ?? 0)),
  };
  return run.km > 0 && run.sec > 0 ? run : null;
}

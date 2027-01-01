// Konfetti når uka er i mål: små foliestrimler i champagne og grønt som skytes opp, og daler ned.

const COLORS = ['#D9C59B', '#C9B182', '#E9DDBF', '#F7F1E3', '#1F5540', '#3E7C62'];
const PIECES = 110;
const DURATION = 2.8; // sekunder
const between = (a, b) => a + Math.random() * (b - a);

/** Spilles én gang over arket `dialog`, uten å være i veien for trykk. */
export function confetti(dialog) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const width = innerWidth;
  const height = innerHeight;
  const scale = Math.min(devicePixelRatio, 2);
  const canvas = document.createElement('canvas');
  canvas.ariaHidden = 'true';
  canvas.className = 'confetti';
  canvas.width = width * scale;
  canvas.height = height * scale;
  dialog.append(canvas); // arket ligger i nettleserens øverste lag, så det gjør også det som er inni
  const ctx = canvas.getContext('2d');

  // Skytes opp fra begge sider av arkets overkant, litt spredt i tid.
  const top = Math.max(dialog.getBoundingClientRect().top, height * .3);
  const pieces = Array.from({ length: PIECES }, (_, i) => {
    const side = i % 2 ? 1 : -1;
    const angle = between(.08, .62) * side;
    const speed = between(.75, 1.5) * Math.sqrt(height) * 30;
    return {
      x: width / 2 - side * width * .42,
      y: top + 20,
      vx: Math.sin(angle) * speed,
      vy: -Math.cos(angle) * speed,
      delay: between(0, .28),
      size: between(3, 5.5),
      long: between(1.4, 2.6),
      turn: between(0, 6.3),
      spin: between(-3, 3),
      flip: between(0, 6.3),
      flips: between(5, 11),
      sway: between(10, 34),
      color: COLORS[i % COLORS.length],
    };
  });

  let before = performance.now();
  let time = 0;
  const draw = (now) => {
    if (!canvas.isConnected) return;
    const dt = Math.min(now - before, 40) / 1000;
    before = now;
    time += dt;
    if (time > DURATION) { canvas.remove(); return; }
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.clearRect(0, 0, width, height);
    for (const p of pieces) {
      const age = time - p.delay;
      if (age < 0) continue;
      const drag = Math.exp(-2.6 * dt); // folie bremser fort og daler så rolig
      p.vx *= drag;
      p.vy = p.vy * drag + 620 * dt;
      p.x += (p.vx + Math.sin(age * 3 + p.flip) * p.sway) * dt;
      p.y += p.vy * dt;
      const face = Math.cos(p.flip + age * p.flips); // vender seg i lufta og glimter
      ctx.globalAlpha = Math.min(1, (DURATION - time) / .7);
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.turn + age * p.spin);
      ctx.scale(1, Math.max(.12, Math.abs(face)));
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size * p.long / 2, -p.size / 2, p.size * p.long, p.size);
      if (face > .8) {
        ctx.fillStyle = 'rgb(255 255 255 / .35)';
        ctx.fillRect(-p.size * p.long / 2, -p.size / 2, p.size * p.long, p.size);
      }
      ctx.restore();
    }
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}

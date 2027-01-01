// Lyd og klokke. En avspiller har time(), play(), pause(), seek(t), release() og destroy().
//
// always  Hele økta er ett lydspor i et <audio>-element, og sporet er klokka. iOS regner det som
//         avspilling, så signalene høres på lydløs og med låst skjerm.
// mix     Web Audio oppå andre appers musikk. Klokka er telefonens, lyden legges etter den.
// off     Bare klokka.

export const RATE = 8000;

// Signalene som toner: [frekvens, start, varighet]. Telefonhøyttaleren er svak under 800 Hz.
const NOTES = {
  tick: [[1568, 0, .11]],
  go: [[1047, 0, .11], [1568, .11, .11], [2093, .22, .55]],
  ease: [[1319, 0, .2], [880, .2, .58]],
  switch: [[1760, 0, .1], [1319, .13, .1], [1760, .26, .1], [1319, .39, .1]],
  finish: [[1047, 0, .15], [1319, .15, .15], [1568, .3, .15], [2093, .45, .36], [1568, .87, .15], [2093, 1.02, 1.3]],
};
const PARTIALS = [1, .5, .35, .2];

/** Ett signal som Float32Array, normalisert til nær full styrke. */
export function synth(type, rate) {
  const notes = NOTES[type];
  const [, lastStart, lastDur] = notes.at(-1);
  const out = new Float32Array(Math.ceil((lastStart + lastDur) * rate));
  for (const [freq, start, dur] of notes) {
    const from = Math.round(start * rate);
    const n = Math.min(Math.round(dur * rate), out.length - from);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const envelope = Math.min(1, t / .004, (n - i) / rate / .03) * (1 - .4 * t / dur);
      let x = 0;
      PARTIALS.forEach((amp, k) => {
        const f = freq * (k + 1);
        if (f < rate * .45) x += amp * Math.sin(2 * Math.PI * f * t);
      });
      out[from + i] = x * envelope;
    }
  }
  const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  return out.map((x) => x * .97 / peak);
}

const memo = (fn) => { const seen = {}; return (key) => (seen[key] ??= fn(key)); };
const pcm = memo((type) => Uint8Array.from(synth(type, RATE), (x) => 128 + Math.round(x * 127)));

function wavHeader(samples) {
  const v = new DataView(new ArrayBuffer(44));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); // PCM, mono
  v.setUint32(24, RATE, true); v.setUint32(28, RATE, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); // 8 bit
  text(36, 'data'); v.setUint32(40, samples, true);
  return new Uint8Array(v.buffer);
}

/** Lydsporet som biter til en Blob. Stillheten deles, så selv en lang økt bygges på et øyeblikk. */
export function wavParts(cues, sec) {
  const total = Math.round(sec * RATE);
  const silence = new Uint8Array(RATE * 30).fill(128);
  const parts = [wavHeader(total)];
  let at = 0;
  const pad = (to) => {
    while (at < to) {
      const n = Math.min(to - at, silence.length);
      parts.push(silence.subarray(0, n));
      at += n;
    }
  };
  for (const cue of cues) {
    pad(Math.round(cue.at * RATE));
    parts.push(pcm(cue.type));
    at += pcm(cue.type).length;
  }
  pad(total);
  return parts;
}

// ---------- Avspillere ----------

function setAudioSession(type) {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* eldre iOS */ }
}

class TrackPlayer {
  #wanted = false; // skal det spille? Avvik betyr at telefonen har grepet inn.
  #off = new AbortController();

  constructor(cues, sec, on) {
    setAudioSession('playback');
    this.on = on;
    this.url = URL.createObjectURL(new Blob(wavParts(cues, sec), { type: 'audio/wav' }));
    this.audio = new Audio(this.url);
    const listen = (event, fn) => this.audio.addEventListener(event, fn, { signal: this.#off.signal });
    listen('timeupdate', on.ontick);
    listen('pause', () => { if (this.audio.paused && !this.audio.ended) this.#stopped(); });
    listen('playing', () => {
      if (this.#wanted || this.audio.paused) return;
      this.#wanted = true;
      on.onplay();
    });
    listen('error', () => this.#fail());
    listen('ended', () => this.destroy());
  }

  #stopped() {
    if (!this.#wanted) return;
    this.#wanted = false;
    this.on.onpause();
  }

  #fail() {
    if (this.#off.signal.aborted) return;
    this.destroy();
    this.on.onfail();
  }

  time() { return this.audio.currentTime; }

  play() {
    this.#wanted = true;
    this.audio.play().catch((e) => {
      if (e.name === 'NotSupportedError') this.#fail();
      else if (this.audio.paused) this.#stopped();
    });
  }

  pause() {
    this.#wanted = false;
    this.audio.pause();
  }

  seek(t) { this.audio.currentTime = t; }
  release() { /* sporet spiller fanfaren ferdig og rydder etter seg på 'ended' */ }

  destroy() {
    if (this.#off.signal.aborted) return;
    this.#off.abort();
    this.#wanted = false;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    URL.revokeObjectURL(this.url);
    setAudioSession('auto');
  }
}

class ClockPlayer {
  #base = 0;
  #since = null;
  #interval;

  constructor(on) { this.on = on; }

  get playing() { return this.#since !== null; }
  time() { return this.#base + (this.playing ? (Date.now() - this.#since) / 1000 : 0); }

  play() {
    this.#since = Date.now();
    clearInterval(this.#interval);
    this.#interval = setInterval(this.on.ontick, 200);
  }

  pause() {
    this.#base = this.time();
    this.#since = null;
    clearInterval(this.#interval);
  }

  seek(t) {
    this.#base = t;
    if (this.playing) this.#since = Date.now();
  }

  release() { this.pause(); }
  destroy() { this.pause(); }
}

let ctx;
const BUFFER_RATE = 22050;
const buffer = memo((type) => {
  const data = synth(type, BUFFER_RATE);
  const b = ctx.createBuffer(1, data.length, BUFFER_RATE);
  b.copyToChannel(data, 0);
  return b;
});

class MixPlayer extends ClockPlayer {
  #sources = [];
  #offset = 0; // lydklokka minus øktklokka
  #off = new AbortController();

  constructor(cues, on) {
    super({ ontick: () => { this.#sync(); on.ontick(); } });
    setAudioSession('ambient');
    ctx ??= new AudioContext();
    this.cues = cues;
    const { signal } = this.#off;
    ctx.addEventListener('statechange', () => { if (this.playing) this.#schedule(); }, { signal });
    // iOS stopper lyden ved låst skjerm og samtaler. Vekk den så snart hun er tilbake.
    const wake = () => this.#wake();
    document.addEventListener('visibilitychange', wake, { signal });
    document.addEventListener('pointerdown', wake, { signal });
  }

  #wake() {
    if (this.playing && ctx.state !== 'running') ctx.resume().catch(() => {});
  }

  /** Legger alle signalene som gjenstår på lydklokka. */
  #schedule() {
    this.#silence();
    if (!this.playing || ctx.state !== 'running') return;
    const now = this.time();
    this.#offset = ctx.currentTime - now;
    for (const cue of this.cues) {
      if (cue.at < now - .25) continue;
      const source = ctx.createBufferSource();
      source.buffer = buffer(cue.type);
      source.connect(ctx.destination);
      source.start(Math.max(ctx.currentTime, cue.at + this.#offset));
      this.#sources.push(source);
    }
  }

  #sync() {
    if (ctx.state === 'running' && Math.abs(ctx.currentTime - this.time() - this.#offset) > .15) this.#schedule();
  }

  #silence() {
    this.#sources.forEach((s) => s.stop());
    this.#sources = [];
  }

  play() {
    super.play();
    this.#schedule();
    ctx.resume().catch(() => {}); // alltid: en lydtest kan ha bedt om stans i samme trykk
  }

  pause() {
    super.pause();
    this.#silence();
  }

  seek(t) {
    super.seek(t);
    this.#schedule();
  }

  release() {
    super.pause();
    this.tail = setTimeout(() => this.destroy(), 4000);
  }

  destroy() {
    if (this.#off.signal.aborted) return;
    this.#off.abort();
    clearTimeout(this.tail);
    this.pause();
    ctx.suspend().catch(() => {});
    setAudioSession('auto');
  }
}

/** on: { ontick, onpause, onplay, onfail }. De tre siste gjelder når telefonen griper inn. */
export function createPlayer(sound, cues, sec, on) {
  if (sound === 'always') return new TrackPlayer(cues, sec, on);
  if (sound === 'mix') return new MixPlayer(cues, on);
  return new ClockPlayer(on);
}

const DEMO = [[0, 'tick'], [1, 'tick'], [2, 'tick'], [3, 'go'], [5, 'ease']].map(([at, type]) => ({ at, type }));

/** Spiller nedtelling, start og rolig på samme måte som i økta. Returnerer en stoppfunksjon. */
export function playDemo(sound, onend) {
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    player.destroy();
    onend();
  };
  const player = createPlayer(sound, DEMO, 7, {
    ontick: () => { if (player.time() >= 6) end(); },
    onpause: end,
    onplay: () => {},
    onfail: end,
  });
  player.play();
  return end;
}

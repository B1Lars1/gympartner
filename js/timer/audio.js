// Lyd og klokke. En avspiller har time(), play(), pause(), seek(t), release() og destroy().
//
// mix     «Med musikk»: Web Audio oppå andre appers musikk. Klokka er telefonens, lyden legges etter den.
//         iOS demper dette på lydløs og når skjermen låses, og det kan ikke appen se eller gjøre noe med.
//         Noen iPhoner stanser musikken likevel. Derfor finnes det flere veier (`via`), og lydveiviseren finner den som virker:
//           ambient  Web Audio, og vi ber uttrykkelig om å spille oppå. Slik er det fra start.
//           plain    Web Audio uten at vi ber om noe, og uten den dype tonen under.
//           track    hele økta som ett lydspor, men med beskjed om å spille oppå.
//           voice    telefonens egen stemme. Den har sin egen lydkanal i iOS og demper musikken mens den snakker.
// always  «Uten musikk»: hele økta er ett lydspor i et <audio>-element, og sporet er klokka. iOS regner det
//         som avspilling, så signalene høres på lydløs og med låst skjerm, men annen musikk stopper.

export const RATE = 8000;
const FULL = 32767; // 16 bit

// Signalene som toner: [frekvens, start, varighet]. Hver tone har en oktav under seg for tyngde og sterke overtoner
// over, for telefonhøyttaleren gjengir lite under 500 Hz. Der hører øret bassen gjennom overtonene.
const NOTES = {
  start: [[784, 0, .2], [1175, .18, .5]],
  tick: [[784, 0, .22]],
  go: [[784, 0, .16], [988, .15, .16], [1568, .3, .65]],
  ease: [[1175, 0, .28], [784, .26, .6]],
  bell: [[784, 0, 1.1], [784, .55, 2]],
  switch: [[1175, 0, .15], [880, .15, .15], [1175, .3, .15], [880, .45, .15], [1175, .6, .24]],
  finish: [[784, 0, .18], [988, .17, .18], [1175, .34, .18], [1568, .51, .42], [1175, .95, .18], [1568, 1.12, 1.3]],
};
const TONE = [[.25, .3], [.5, .8], [1, 1], [2, 1.1], [3, .8], [4, .5]]; // [ganger frekvensen, styrke]
// En klokke har overtoner som ikke går opp, og de lyse dør ut først: [ganger frekvensen, styrke, hvor fort den dør ut]
const BELL = [[.25, .4, 1.2], [.5, .8, 1.2], [1, 1, 1.6], [1.19, .5, 2], [1.5, .4, 2.4], [2, 1, 2], [2.74, .8, 3], [3.76, .5, 4.5], [5.4, .25, 8]];
const THUMP = { from: 190, to: 70, sec: .14 }; // et slag i bunnen, som en basstromme

const sine = (f, t) => Math.sin(2 * Math.PI * f * t);

/** Ett signal som Float32Array, tett og normalisert til nær full styrke. */
export function synth(type, rate) {
  const notes = NOTES[type];
  const [, lastStart, lastDur] = notes.at(-1);
  const out = new Float32Array(Math.ceil((lastStart + lastDur) * rate));
  const isBell = type === 'bell';
  for (const [freq, start, dur] of notes) {
    const from = Math.round(start * rate);
    const n = Math.min(Math.round(dur * rate), out.length - from);
    const partials = (isBell ? BELL : TONE).filter(([k]) => freq * k < rate * .45);
    for (let i = 0; i < n; i++) {
      const t = i / rate;
      const edge = Math.min(1, t / .004, (n - i) / rate / .04);
      let x = 0;
      for (const [k, amp, decay] of partials) x += amp * sine(freq * k, t) * (isBell ? Math.exp(-decay * t) : 1 - .35 * t / dur);
      if (t < THUMP.sec) x += 1.8 * Math.sin(2 * Math.PI * (THUMP.to * t + (THUMP.from - THUMP.to) * .03 * (1 - Math.exp(-t / .03)))) * (1 - t / THUMP.sec);
      out[from + i] += x * edge;
    }
  }
  // Myk metning løfter det svake opp mot det sterke. Det gir kraft uten å sprake.
  const peak = out.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const drive = isBell ? 4 : 6;
  return out.map((x) => .97 * Math.tanh(drive * x / peak) / Math.tanh(drive));
}

const memo = (fn) => { const seen = {}; return (key) => (seen[key] ??= fn(key)); };
const pcm = memo((type) => Int16Array.from(synth(type, RATE), (x) => Math.round(x * FULL)));

// Under signalene ligger en dyp tone på -50 dB, som ingen hører. Ved helt stille lyd sovner mange
// trådløse hodetelefoner, og da blir starten på neste signal borte. Ti sekunder er et helt antall svingninger.
const HUM = { freq: 40, level: .003, sec: 10 };
const hum = memo(() => {
  const samples = Int16Array.from({ length: HUM.sec * RATE }, (_, i) => Math.round(HUM.level * FULL * Math.sin(2 * Math.PI * HUM.freq * i / RATE)));
  return { samples, blob: new Blob([samples]) };
});

function wavHeader(samples) {
  const v = new DataView(new ArrayBuffer(44));
  const text = (at, s) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); v.setUint32(4, 36 + samples * 2, true); text(8, 'WAVE');
  text(12, 'fmt '); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); // PCM, mono
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); // 16 bit
  text(36, 'data'); v.setUint32(40, samples * 2, true);
  return new Uint8Array(v.buffer);
}

/** Lydsporet som biter til en Blob. Den dype tonen deles, så selv en lang økt bygges på et øyeblikk. */
export function wavParts(cues, sec) {
  const total = Math.round(sec * RATE);
  const { samples, blob } = hum('');
  const parts = [wavHeader(total)];
  let at = 0;
  const pad = (to) => {
    while (at < to) {
      const n = Math.min(to - at, samples.length);
      parts.push(n === samples.length ? blob : samples.subarray(0, n));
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

// Er typen «auto», kan iOS stanse musikken fra andre apper når vi spiller, og når vi slutter. Derfor er den
// «ambient» (spiller oppå), fra appen åpnes, og bare noe annet mens en økt uten musikk går.
function setAudioSession(type = 'ambient') {
  try { if (navigator.audioSession) navigator.audioSession.type = type; } catch { /* eldre iOS */ }
}
setAudioSession();

/** Safari sender ikke samme type to ganger, og kan ha overstyrt den i mellomtida. Veien om «auto» får den sendt på nytt. */
function askToMix() {
  setAudioSession('auto');
  setAudioSession('ambient');
}

class TrackPlayer {
  #wanted = false; // skal det spille? Avvik betyr at telefonen har grepet inn.
  #off = new AbortController();

  constructor(cues, sec, on, session = 'playback') {
    setAudioSession(session);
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
    const at = this.time();
    const playing = this.#wanted;
    this.destroy();
    this.on.onfail(at, playing);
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
    setAudioSession();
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

const BUFFER_RATE = 44100;
const buffer = memo((type) => {
  const data = synth(type, BUFFER_RATE);
  const b = new AudioBuffer({ length: data.length, sampleRate: BUFFER_RATE });
  b.copyToChannel(data, 0);
  return b;
});

class MixPlayer extends ClockPlayer {
  #sources = [];
  #offset = 0; // lydklokka minus øktklokka
  #off = new AbortController();
  #woke = 0;

  constructor(cues, on, session) {
    super({ ontick: () => { this.#sync(); on.ontick(); } });
    const claim = session ? () => setAudioSession(session) : askToMix;
    claim(); // må stå før AudioContext lages
    this.cues = cues;
    this.ctx = new AudioContext(); // ny hver gang: iOS kan etterlate en gammel stum
    claim();
    const { signal } = this.#off;
    this.ctx.addEventListener('statechange', () => {
      if (this.ctx.state === 'running') claim();
      if (this.playing) this.#schedule();
    }, { signal });
    // iOS stopper lyden ved låst skjerm og samtaler. Vekk den så snart hun er tilbake.
    const wake = () => this.#wake();
    document.addEventListener('visibilitychange', wake, { signal });
    document.addEventListener('pointerdown', wake, { signal });

    if (session === 'auto') return;
    const tone = new OscillatorNode(this.ctx, { frequency: HUM.freq });
    tone.connect(new GainNode(this.ctx, { gain: HUM.level })).connect(this.ctx.destination);
    tone.start();
  }

  #wake() {
    if (!this.playing || this.ctx.state === 'running' || document.hidden) return;
    this.#woke = Date.now();
    this.ctx.resume().catch(() => {});
  }

  /** Legger alle signalene som gjenstår på lydklokka. */
  #schedule() {
    this.#silence();
    if (!this.playing || this.ctx.state !== 'running') return;
    const now = this.time();
    this.#offset = this.ctx.currentTime - now;
    for (const cue of this.cues) {
      if (cue.at < now - .25) continue;
      const source = new AudioBufferSourceNode(this.ctx, { buffer: buffer(cue.type) });
      source.connect(this.ctx.destination);
      source.start(Math.max(this.ctx.currentTime, cue.at + this.#offset));
      this.#sources.push(source);
    }
  }

  #sync() {
    if (this.ctx.state !== 'running') {
      if (Date.now() - this.#woke > 1000) this.#wake();
    } else if (Math.abs(this.ctx.currentTime - this.time() - this.#offset) > .15) this.#schedule();
  }

  #silence() {
    this.#sources.forEach((s) => s.stop());
    this.#sources = [];
  }

  play() {
    super.play();
    this.#schedule();
    this.#wake();
  }

  pause() {
    super.pause();
    this.#silence();
  }

  seek(t) {
    super.seek(t);
    this.#schedule();
  }

  /** Lar sluttfanfaren klinge ut. */
  release() {
    super.pause();
    this.tail = setTimeout(() => this.destroy(), 4000);
  }

  destroy() {
    if (this.#off.signal.aborted) return;
    this.#off.abort();
    clearTimeout(this.tail);
    this.pause();
    this.ctx.close().catch(() => {});
    setAudioSession();
  }
}

/** Telefonens egen stemme: «Hardt», «Rolig», «3, 2, 1». */
class VoicePlayer extends ClockPlayer {
  #timer;

  constructor(cues, on) {
    super(on);
    this.cues = cues;
  }

  #say(text, volume = 1) {
    this.words = Object.assign(new SpeechSynthesisUtterance(text), { lang: 'nb-NO', rate: 1.1, volume }); // holdes i live, ellers kan Safari avbryte den
    speechSynthesis.speak(this.words);
  }

  #next(slack = 0) {
    clearTimeout(this.#timer);
    if (!this.playing) return;
    const now = this.time();
    const cue = this.cues.find((c) => c.at > now - slack);
    if (!cue) return;
    this.#timer = setTimeout(() => {
      if (this.time() - cue.at < .5) this.#say(cue.say); // ikke det som skulle vært sagt mens skjermen var låst
      this.#next();
    }, (cue.at - now) * 1000 + 5);
  }

  #hush() {
    clearTimeout(this.#timer);
    speechSynthesis.cancel();
  }

  play() {
    super.play();
    this.#say('.', 0); // iOS slipper stemmen til først når den er brukt i et trykk
    this.#next(.1);
  }

  pause() {
    super.pause();
    this.#hush();
  }

  seek(t) {
    super.seek(t);
    this.#hush();
    this.#next(.1); // hopper hun til en ny del, skal hun høre hva den heter
  }

  /** Lar stemmen snakke ferdig. */
  release() {
    super.pause();
    clearTimeout(this.#timer);
  }
}

/** Veiene lydveiviseren prøver, den vi helst vil bruke først. */
export const ways = () => ['ambient', 'plain', 'track', ...(globalThis.speechSynthesis ? ['voice'] : [])];

/**
 * on: { ontick, onpause, onplay, onfail }. De tre siste gjelder når telefonen griper inn. Nekter den å spille
 * lydsporet, har Web Audio overtatt når onfail kalles: fortsatt hørbart på lydløs, men bare med skjermen på.
 */
export function createPlayer(sound, cues, sec, on, via) {
  const alone = sound === 'always';
  if (!alone && via === 'voice' && ways().includes(via)) return new VoicePlayer(cues, on);
  if (!alone && via !== 'track') return new MixPlayer(cues, on, via === 'plain' ? 'auto' : undefined);
  const session = alone ? 'playback' : 'ambient';
  let player = new TrackPlayer(cues, sec, {
    ...on,
    onfail: (at, playing) => {
      player = new MixPlayer(cues, on, session);
      player.seek(at);
      if (playing) player.play();
      on.onfail();
    },
  }, session);
  return Object.fromEntries(['time', 'play', 'pause', 'seek', 'release', 'destroy'].map((name) => [name, (t) => player[name](t)]));
}

const DEMO = [[.25, 'start', 'Klar'], [2, 'tick', '3'], [3, 'tick', '2'], [4, 'tick', '1'], [5, 'go', 'Hardt'], [7, 'bell', 'Pause']]
  .map(([at, type, say]) => ({ at, type, say }));

/** Spiller startsignal, nedtelling, hardt og ringeklokka gjennom nøyaktig samme avspiller som økta. Returnerer en stoppfunksjon. */
export function playDemo(sound, { onend, onfail, via }) {
  let over = false;
  const end = () => {
    if (over) return;
    over = true;
    player.destroy();
    onend();
  };
  const player = createPlayer(sound, DEMO, 11, {
    ontick: () => { if (player.time() >= 10) end(); },
    onpause: end,
    onplay: () => {},
    onfail,
  }, via);
  player.play();
  return end;
}

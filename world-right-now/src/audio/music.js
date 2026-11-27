import * as Tone from 'tone';
import { AUDIO } from '../config.js';

// Generative ambient layer that sits under Ludo's own tracks.
// Every synth and effect is created ONCE at start; notes only trigger existing
// voices, so it can run for days without growing memory.
//
// Signal chain:  pads ─┐
//                notes ─┼─> reverb -> compressor -> limiter -> master volume -> out
//                fx    ─┘

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const ROOT_MIDI = 50 + ((NOTE_NAMES.indexOf(AUDIO.root) - 2 + 12) % 12); // root near D3

// Chords as scale-degree stacks (indices into AUDIO.scale, can exceed length = next octave)
const CHORDS = [
  [0, 2, 4, 6],     // I add9-ish
  [4, 6, 8, 9],     // vi
  [3, 5, 7, 9],     // IV-ish
  [1, 3, 5, 7],     // ii
  [0, 3, 5, 8],     // sus colour
  [5, 7, 9, 11],    // upper colour
];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

function degreeToMidi(deg, octaveShift = 0) {
  const n = AUDIO.scale.length;
  const oct = Math.floor(deg / n);
  const idx = ((deg % n) + n) % n;
  return ROOT_MIDI + AUDIO.scale[idx] + 12 * (oct + octaveShift);
}
const midiToFreq = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function createMusic() {
  let started = false;
  let ctx = null;
  const last = { chime: -1e9, quake: -1e9, shimmer: -1e9, launch: -1e9, issCity: -1e9, alert: -1e9, hourly: -1e9, sunrise: -1e9 };
  let userDb = 0;
  try {
    userDb = Number(localStorage.getItem('twrn-volume')) || 0;
  } catch (_) {
    /* storage may be blocked */
  }
  let muted = false;
  let droneOn = false;
  let chordIdx = 0;
  let currentChord = [];
  let meter, master, limiter, comp, reverb, delay, pad, padFilter, padLfo, bell, chime, low, shimmer, riser, drone, droneFilter;
  let chordTimer = null;
  let noteTimer = null;

  let built = false;
  function build() {
    if (built) return;
    built = true;
    master = new Tone.Volume(AUDIO.masterDb + userDb).toDestination();
    meter = new Tone.Meter({ smoothing: 0 });
    master.connect(meter);
    limiter = new Tone.Limiter(AUDIO.limiterDb).connect(master);
    comp = new Tone.Compressor({ threshold: -24, ratio: 3, attack: 0.3, release: 0.8 }).connect(limiter);
    reverb = new Tone.Reverb({ decay: 14, preDelay: 0.08, wet: 0.72 }).connect(comp);
    delay = new Tone.FeedbackDelay({ delayTime: 0.75, feedback: 0.35, wet: 0.25 }).connect(reverb);

    padFilter = new Tone.Filter({ type: 'lowpass', frequency: 900, Q: 0.4 }).connect(reverb);
    padLfo = new Tone.LFO({ frequency: 0.013, min: 500, max: 1500 }).connect(padFilter.frequency).start();
    pad = new Tone.PolySynth(Tone.Synth, {
      maxPolyphony: 12,
      volume: -16,
      oscillator: { type: 'fattriangle', count: 3, spread: 18 },
      envelope: { attack: 6, decay: 2, sustain: 0.8, release: 10, attackCurve: 'sine', releaseCurve: 'sine' },
    }).connect(padFilter);

    bell = new Tone.PolySynth(Tone.FMSynth, {
      maxPolyphony: 6,
      volume: -24,
      harmonicity: 2,
      modulationIndex: 1.5,
      oscillator: { type: 'sine' },
      modulation: { type: 'sine' },
      envelope: { attack: 0.02, decay: 2.5, sustain: 0, release: 4 },
      modulationEnvelope: { attack: 0.01, decay: 1.2, sustain: 0, release: 2 },
    }).connect(delay);

    chime = new Tone.PolySynth(Tone.FMSynth, {
      maxPolyphony: 4,
      volume: -22,
      harmonicity: 3.01,
      modulationIndex: 4,
      envelope: { attack: 0.005, decay: 4, sustain: 0, release: 6 },
      modulationEnvelope: { attack: 0.005, decay: 1.5, sustain: 0, release: 3 },
    }).connect(delay);

    low = new Tone.MonoSynth({
      volume: -18,
      oscillator: { type: 'sine' },
      filter: { type: 'lowpass', frequency: 300, Q: 0.5 },
      envelope: { attack: 2.5, decay: 3, sustain: 0.4, release: 8 },
      filterEnvelope: { attack: 2, decay: 3, sustain: 0.5, release: 6, baseFrequency: 120, octaves: 1.5 },
    }).connect(reverb);

    shimmer = new Tone.PolySynth(Tone.Synth, {
      maxPolyphony: 8,
      volume: -30,
      oscillator: { type: 'sine' },
      envelope: { attack: 1.5, decay: 1, sustain: 0.3, release: 5 },
    }).connect(delay);

    // rising tone for rocket launches
    riser = new Tone.MonoSynth({
      volume: -20,
      oscillator: { type: 'fattriangle', count: 3, spread: 25 },
      filter: { type: 'lowpass', Q: 1 },
      envelope: { attack: 3, decay: 2, sustain: 0.6, release: 6 },
      filterEnvelope: { attack: 6, decay: 2, sustain: 0.8, release: 6, baseFrequency: 200, octaves: 3.5 },
    }).connect(reverb);

    // deep drone that lasts while a geomagnetic storm is on
    droneFilter = new Tone.Filter({ type: 'lowpass', frequency: 260, Q: 0.7 }).connect(reverb);
    drone = new Tone.PolySynth(Tone.Synth, {
      maxPolyphony: 4,
      volume: -20,
      oscillator: { type: 'fatsawtooth', count: 3, spread: 12 },
      envelope: { attack: 10, decay: 4, sustain: 0.9, release: 16, attackCurve: 'sine', releaseCurve: 'sine' },
    }).connect(droneFilter);
  }

  function nextChord() {
    let i;
    do i = Math.floor(Math.random() * CHORDS.length);
    while (i === chordIdx && CHORDS.length > 1);
    chordIdx = i;
    const now = Tone.now();
    pad.releaseAll(now);
    currentChord = CHORDS[i].map((d) => degreeToMidi(d, 0));
    // Soft bass note an octave below the chord root
    const voices = [currentChord[0] - 12, ...currentChord];
    voices.forEach((m, k) => pad.triggerAttack(midiToFreq(m), now + 0.15 + k * rand(0.3, 0.9), rand(0.35, 0.55)));
    chordTimer = setTimeout(nextChord, rand(...AUDIO.chordChangeSeconds) * 1000);
  }

  function sparseNote() {
    if (currentChord.length && Math.random() < 0.75) {
      const deg = Math.floor(rand(0, AUDIO.scale.length * 2));
      const m = degreeToMidi(deg, 1);
      bell.triggerAttackRelease(midiToFreq(m), rand(1, 3), Tone.now() + 0.05, rand(0.15, 0.35));
    }
    noteTimer = setTimeout(sparseNote, rand(...AUDIO.sparseNoteEverySeconds) * 1000);
  }

  function allow(kind) {
    const t = performance.now() / 1000;
    if (t - last[kind] < AUDIO.minSecondsBetween[kind]) return false;
    last[kind] = t;
    return true;
  }

  let starting = false;
  async function start() {
    if (started || starting || !AUDIO.enabled) return started;
    starting = true;
    try {
      // resume() never settles in a normal browser without a user gesture,
      // so don't wait on it forever.
      await Promise.race([Tone.start(), new Promise((r) => setTimeout(r, 1500))]);
      ctx = Tone.getContext();
      if (ctx.state !== 'running') return false;
      build();
      started = true;
      nextChord();
      noteTimer = setTimeout(sparseNote, 8000);
      try {
        sessionStorage.setItem('twrn-audio', '1');
      } catch (_) {
        /* storage may be blocked */
      }
      console.info('[audio] generative layer started');
    } catch (err) {
      console.warn('[audio] could not start', err);
    } finally {
      starting = false;
    }
    return started;
  }

  // Keep the context alive if the browser suspends it (e.g. after sleep)
  setInterval(() => {
    if (started && Tone.getContext().state !== 'running') Tone.getContext().resume().catch(() => {});
  }, 10000);

  return {
    start,
    get started() {
      return started;
    },
    /** Current output level in dB (for checking the mix from the console). */
    level() {
      return meter ? meter.getValue() : -Infinity;
    },
    /** ISS crosses the day/night line */
    chime() {
      if (!started || !allow('chime')) return;
      const base = degreeToMidi(pick([4, 6, 7, 9]), 1);
      const t = Tone.now() + 0.05;
      chime.triggerAttackRelease(midiToFreq(base), 3, t, 0.3);
      chime.triggerAttackRelease(midiToFreq(base + 7), 3, t + 0.35, 0.2);
    },
    /** Earthquake ring appears (wired up when the USGS layer is added) */
    quake(magnitude = 4) {
      if (!started || !allow('quake')) return;
      const vel = Math.min(0.7, 0.25 + magnitude * 0.06);
      low.triggerAttackRelease(midiToFreq(ROOT_MIDI - 12), 6, Tone.now() + 0.05, vel);
    },
    /** Rocket launch time reached */
    launch() {
      if (!started || !allow('launch')) return;
      const t = Tone.now() + 0.05;
      riser.triggerAttack(midiToFreq(ROOT_MIDI - 12), t, 0.5);
      riser.frequency.exponentialRampTo(midiToFreq(ROOT_MIDI + 12), 7, t);
      riser.triggerRelease(t + 8);
    },
    /** The ISS passes over a viewer's city or a clock city */
    issCity() {
      if (!started || !allow('issCity')) return;
      const t = Tone.now() + 0.05;
      const base = degreeToMidi(pick([0, 2, 4]), 1);
      chime.triggerAttackRelease(midiToFreq(base), 3, t, 0.28);
      chime.triggerAttackRelease(midiToFreq(base + 5), 3, t + 0.25, 0.22);
      chime.triggerAttackRelease(midiToFreq(base + 12), 4, t + 0.55, 0.18);
    },
    /** A new official alert appears */
    alert() {
      if (!started || !allow('alert')) return;
      const t = Tone.now() + 0.05;
      bell.triggerAttackRelease(midiToFreq(ROOT_MIDI), 3, t, 0.35);
      bell.triggerAttackRelease(midiToFreq(ROOT_MIDI + 7), 3, t + 0.6, 0.28);
    },
    /** The sun rises over a city: a soft rising arpeggio */
    sunrise() {
      if (!started || !allow('sunrise')) return;
      const t = Tone.now() + 0.05;
      [0, 2, 4, 6].forEach((deg, k) => shimmer.triggerAttackRelease(midiToFreq(degreeToMidi(deg, 1)), 3.5, t + k * 0.45, 0.24));
    },
    /** Top of the hour summary */
    hourly() {
      if (!started || !allow('hourly')) return;
      const t = Tone.now() + 0.05;
      currentChord.forEach((m, k) => shimmer.triggerAttackRelease(midiToFreq(m + 12), 4, t + k * 0.35, 0.22));
    },
    /** Geomagnetic storm: a drone that holds while `on` is true */
    storm(on) {
      if (!started || on === droneOn) return;
      droneOn = on;
      const notes = [midiToFreq(ROOT_MIDI - 24), midiToFreq(ROOT_MIDI - 17)];
      if (on) drone.triggerAttack(notes, Tone.now() + 0.1, 0.4);
      else drone.triggerRelease(notes, Tone.now() + 0.1);
    },
    /** Volume trim in dB (↑/↓ keys); returns the new trim */
    nudge(db) {
      userDb = Math.max(-30, Math.min(12, userDb + db));
      try {
        localStorage.setItem('twrn-volume', String(userDb));
      } catch (_) {
        /* ignore */
      }
      if (master) master.volume.rampTo(AUDIO.masterDb + userDb, 0.3);
      return userDb;
    },
    toggleMute() {
      muted = !muted;
      if (master) master.mute = muted;
      return muted;
    },
    get trim() {
      return userDb;
    },
    /** City lights switch on at dusk */
    shimmer() {
      if (!started || !allow('shimmer')) return;
      const t = Tone.now() + 0.05;
      for (let k = 0; k < 4; k++) {
        const m = degreeToMidi(pick([0, 2, 4, 6, 7]), 2);
        shimmer.triggerAttackRelease(midiToFreq(m), 2.5, t + k * rand(0.15, 0.4), 0.2);
      }
    },
  };
}

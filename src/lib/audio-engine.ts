/**
 * Web Audio soundscape (lazy chunk — only loaded after the user turns sound on).
 *
 * street: rain on the roof is loud, the bar behind the door is barely audible (lowpass 500 Hz).
 * bar:    over 1.2 s the rain goes to lowpass 600 Hz and −18 dB, the bar filter opens to 20 kHz.
 * Inside: quiet chatter, a rare glass clink every 10–25 s, a clink on a correct answer.
 */
export type Scene = 'street' | 'bar';

/** One revealed subtitle word: a short mumbled syllable (see `speak`). */
export interface SpeakParams {
  readonly word: string;
  readonly index: number;
  readonly count: number;
  readonly ending: '?' | '.' | '!' | '';
}

export interface Engine {
  setScene(scene: Scene, animate: boolean): void;
  clink(): void;
  speak(info: SpeakParams): void;
  setMuted(muted: boolean): void;
}

const BASE = `${import.meta.env.BASE_URL}audio/`;
const RAMP_S = 1.2;
const CLINK_LEN_S = 2.4;
const CLINK_COUNT = 4;

const RAIN_STREET = 0.9;
const RAIN_BAR = RAIN_STREET * Math.pow(10, -18 / 20); // −18 dB
const BAR_STREET = 0.5;
const BAR_INSIDE = 0.35;
const LP_BAR_STREET = 500;
const LP_RAIN_BAR = 600;
const LP_OPEN = 20000;
const MASTER = 0.8;

function preferredExt(): 'webm' | 'mp3' {
  const probe = document.createElement('audio');
  return probe.canPlayType('audio/webm; codecs="opus"') ? 'webm' : 'mp3';
}

async function loadBuffer(ctx: AudioContext, name: string): Promise<AudioBuffer> {
  const first = preferredExt();
  const order = first === 'webm' ? (['webm', 'mp3'] as const) : (['mp3', 'webm'] as const);
  let lastError: unknown;
  for (const ext of order) {
    try {
      const res = await fetch(`${BASE}${name}.${ext}`);
      if (!res.ok) throw new Error(`${name}.${ext}: ${res.status}`);
      return await ctx.decodeAudioData(await res.arrayBuffer());
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

function loopSource(ctx: AudioContext, buffer: AudioBuffer): AudioBufferSourceNode {
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.loop = true;
  src.loopStart = 0;
  src.loopEnd = buffer.duration;
  return src;
}

/** Vowel → (F1, F2) in Hz: a rough «vowel colour» for the mumble. */
const FORMANTS: Record<string, [number, number]> = {
  а: [800, 1250],
  я: [750, 1500],
  о: [500, 900],
  ё: [500, 1100],
  у: [330, 800],
  ю: [360, 1400],
  э: [550, 1800],
  е: [520, 1700],
  и: [300, 2200],
  ы: [320, 1500],
};
const DEFAULT_FORMANT: [number, number] = [560, 1400];
export const SPEAK_GAIN = 0.06;
export const SPEAK_BASE_HZ = 118;

function hashWord(word: string): number {
  let h = 2166136261;
  for (let i = 0; i < word.length; i += 1) {
    h ^= word.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 1000;
}

/** Pitch multiplier along the phrase: «?» climbs at the end, «.» sinks, «!» peaks in the middle. */
export function melody(ending: SpeakParams['ending'], index: number, count: number): number {
  const p = count <= 1 ? 1 : index / (count - 1);
  if (ending === '?') return 1 + 0.55 * Math.max(0, (p - 0.5) / 0.5) ** 1.4;
  if (ending === '.') return 1.06 - 0.3 * p ** 1.6;
  if (ending === '!') return 1 + 0.25 * Math.sin(Math.PI * p);
  return 1;
}

function ramp(param: AudioParam, to: number, now: number, seconds: number): void {
  param.cancelScheduledValues(now);
  param.setValueAtTime(Math.max(param.value, 0.0001), now);
  param.exponentialRampToValueAtTime(Math.max(to, 0.0001), now + seconds);
}

export async function createEngine(ctx: AudioContext, initial: Scene): Promise<Engine> {
  const [rainBuf, barBuf, glassBuf, doorBuf] = await Promise.all([
    loadBuffer(ctx, 'rain'),
    loadBuffer(ctx, 'bar'),
    loadBuffer(ctx, 'glass'),
    loadBuffer(ctx, 'door'),
  ]);

  const master = ctx.createGain();
  master.gain.value = MASTER;
  master.connect(ctx.destination);

  const rainLp = ctx.createBiquadFilter();
  rainLp.type = 'lowpass';
  const rainGain = ctx.createGain();
  rainLp.connect(rainGain).connect(master);

  const barLp = ctx.createBiquadFilter();
  barLp.type = 'lowpass';
  const barGain = ctx.createGain();
  barLp.connect(barGain).connect(master);

  let scene: Scene = initial;
  const apply = (s: Scene) => {
    rainLp.frequency.value = s === 'street' ? LP_OPEN : LP_RAIN_BAR;
    rainGain.gain.value = s === 'street' ? RAIN_STREET : RAIN_BAR;
    barLp.frequency.value = s === 'street' ? LP_BAR_STREET : LP_OPEN;
    barGain.gain.value = s === 'street' ? BAR_STREET : BAR_INSIDE;
  };
  apply(initial);

  const rain = loopSource(ctx, rainBuf);
  rain.connect(rainLp);
  rain.start();
  const bar = loopSource(ctx, barBuf);
  bar.connect(barLp);
  bar.start();

  let muted = false;
  let clinkTimer: number | undefined;

  const playOnce = (buffer: AudioBuffer, gain: number, offset = 0, length?: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(g).connect(master);
    if (length === undefined) src.start(0, offset);
    else src.start(0, offset, length);
  };

  const randomClink = (gain: number) => {
    const i = Math.floor(Math.random() * CLINK_COUNT);
    playOnce(glassBuf, gain, i * CLINK_LEN_S, CLINK_LEN_S);
  };

  const stopClinkTimer = () => {
    if (clinkTimer !== undefined) window.clearTimeout(clinkTimer);
    clinkTimer = undefined;
  };
  const scheduleClink = () => {
    stopClinkTimer();
    if (scene !== 'bar' || muted) return;
    const delay = 10_000 + Math.random() * 15_000;
    clinkTimer = window.setTimeout(() => {
      if (scene === 'bar' && !muted) randomClink(0.35);
      scheduleClink();
    }, delay);
  };
  if (initial === 'bar') scheduleClink();

  const onVisibility = () => {
    if (document.hidden) void ctx.suspend();
    else if (!muted) void ctx.resume();
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    setScene(next, animate) {
      if (next === scene) return;
      scene = next;
      if (!animate || next === 'street') {
        apply(next);
      } else {
        const now = ctx.currentTime;
        playOnce(doorBuf, 0.8);
        ramp(rainLp.frequency, LP_RAIN_BAR, now, RAMP_S);
        ramp(rainGain.gain, RAIN_BAR, now, RAMP_S);
        ramp(barLp.frequency, LP_OPEN, now, RAMP_S);
        ramp(barGain.gain, BAR_INSIDE, now, RAMP_S);
      }
      scheduleClink();
    },
    clink() {
      if (!muted) randomClink(0.6);
    },
    speak(info) {
      if (muted || scene !== 'bar' || ctx.state !== 'running') return;
      const vowel = [...info.word.toLowerCase()].find((c) => c in FORMANTS);
      const [f1, f2] = (vowel ? FORMANTS[vowel] : undefined) ?? DEFAULT_FORMANT;
      const now = ctx.currentTime;
      const hz =
        (SPEAK_BASE_HZ + (hashWord(info.word) % 50)) * melody(info.ending, info.index, info.count);
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(hz, now);
      const a = ctx.createBiquadFilter();
      a.type = 'bandpass';
      a.frequency.value = f1;
      a.Q.value = 4;
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f2;
      b.Q.value = 5;
      const g = ctx.createGain();
      const len = 0.06;
      g.gain.setValueAtTime(0.0001, now);
      g.gain.exponentialRampToValueAtTime(SPEAK_GAIN, now + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, now + len);
      osc.connect(a).connect(g);
      osc.connect(b).connect(g);
      g.connect(master);
      osc.start(now);
      osc.stop(now + len + 0.02);
    },
    setMuted(next) {
      muted = next;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(next ? 0 : MASTER, now + 0.12);
      if (next) {
        stopClinkTimer();
        window.setTimeout(() => {
          if (muted) void ctx.suspend();
        }, 200);
      } else {
        void ctx.resume();
        scheduleClink();
      }
    },
  };
}

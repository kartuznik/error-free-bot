/**
 * Web Audio soundscape (lazy chunk — only loaded after the user turns sound on).
 *
 * street: rain on the roof is loud, the bar behind the door is barely audible (lowpass 500 Hz).
 * bar:    over 1.2 s the rain goes to lowpass 600 Hz and −18 dB, the bar filter opens to 20 kHz.
 * Inside: quiet chatter, a rare glass clink every 10–25 s, a clink on a correct answer.
 */
export type Scene = 'street' | 'bar';

export interface Engine {
  setScene(scene: Scene, animate: boolean): void;
  clink(): void;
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

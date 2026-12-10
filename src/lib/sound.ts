/**
 * Sound facade. Nothing here touches Web Audio until the user clicks something:
 * `enableSound()` is called from a click handler, creates the AudioContext synchronously
 * (so Safari accepts it), and only then lazy-loads the engine chunk and the audio files.
 */
import type { Engine, Scene, SpeakParams } from './audio-engine';

const KEY = 'botobar:sound';

let ctx: AudioContext | null = null;
let engine: Engine | null = null;
let starting: Promise<void> | null = null;
let on = false;
let scene: Scene = 'street';
const listeners = new Set<() => void>();

/** v8: sound is on by default; only an explicit «off» sticks. */
function readPref(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

function writePref(value: boolean): void {
  try {
    window.localStorage.setItem(KEY, value ? 'on' : 'off');
  } catch {
    // storage unavailable: preference just does not persist
  }
}

function publish(): void {
  document.documentElement.dataset.sound = on ? scene : 'off';
  listeners.forEach((cb) => cb());
}

export function onSoundChange(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/** True while the soundscape is actually playing. */
export function soundIsOn(): boolean {
  return on;
}

/** Call from a user gesture. Safe to call repeatedly. */
export function enableSound(): Promise<void> {
  writePref(true);
  if (engine && ctx) {
    on = true;
    void ctx.resume();
    engine.setMuted(false);
    publish();
    return Promise.resolve();
  }
  if (starting) return starting;

  const AudioCtor: typeof AudioContext | undefined =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtor) return Promise.resolve();

  ctx = new AudioCtor();
  void ctx.resume();
  const localCtx = ctx;
  const startScene = scene;
  starting = import('./audio-engine')
    .then((m) => m.createEngine(localCtx, startScene))
    .then((e) => {
      engine = e;
      on = readPref();
      if (!on) e.setMuted(true);
      // The guest pressed «Войти» while the engine was still loading: the door still creaks,
      // just a moment late, instead of the bar simply being there.
      if (scene !== startScene) e.setScene(scene, on);
      publish();
    })
    .catch(() => {
      // Files blocked or undecodable: stay silent, the toggle falls back to "off".
      on = false;
      void localCtx.close();
      ctx = null;
      engine = null;
      publish();
    })
    .finally(() => {
      starting = null;
    });
  return starting;
}

export function disableSound(): void {
  writePref(false);
  on = false;
  engine?.setMuted(true);
  publish();
}

/** Street (outside) or bar (inside). Animates only when the soundscape is playing. */
export function setScene(next: Scene, animate = true): void {
  if (scene === next) return;
  scene = next;
  if (engine) engine.setScene(next, animate && on);
  publish();
}

export function clink(): void {
  if (engine && on) engine.clink();
}

/** The bartender's mumble: one short syllable per revealed subtitle word. */
export function speak(info: SpeakParams): void {
  if (engine && on) engine.speak(info);
}

/**
 * Returning visitor who left sound on: browsers need a gesture, so the first
 * pointer/keyboard interaction re-enables it. Until then nothing is created.
 */
export function armResumeOnGesture(): void {
  publish();
  if (!readPref() || on || ctx) return;
  const handler = () => {
    document.removeEventListener('pointerdown', handler, true);
    document.removeEventListener('keydown', handler, true);
    void enableSound();
  };
  document.addEventListener('pointerdown', handler, true);
  document.addEventListener('keydown', handler, true);
}

export function soundPreferred(): boolean {
  return readPref();
}

import type { StageState } from '../data/scenario';

const BASE = `${import.meta.env.BASE_URL}bar/`;

export type VisualState = StageState | 'entrance';

export interface StageAssets {
  readonly still1280: string;
  readonly stillM: string;
  readonly webm1280?: string;
  readonly mp41280?: string;
  readonly webmM?: string;
  readonly mp4M?: string;
}

const ASSETS: Record<Exclude<VisualState, 'entrance'>, StageAssets> = {
  story: {
    still1280: `${BASE}story_1280.jpg`,
    stillM: `${BASE}story_m.jpg`,
    webm1280: `${BASE}story_1280.webm`,
    mp41280: `${BASE}story_1280.mp4`,
    webmM: `${BASE}story_m.webm`,
    mp4M: `${BASE}story_m.mp4`,
  },
  no: {
    still1280: `${BASE}no_1280.jpg`,
    stillM: `${BASE}no_m.jpg`,
    webm1280: `${BASE}no_1280.webm`,
    mp41280: `${BASE}no_1280.mp4`,
    webmM: `${BASE}no_m.webm`,
    mp4M: `${BASE}no_m.mp4`,
  },
  hint: {
    still1280: `${BASE}hint_1280.jpg`,
    stillM: `${BASE}hint_m.jpg`,
    webm1280: `${BASE}hint_1280.webm`,
    mp41280: `${BASE}hint_1280.mp4`,
    webmM: `${BASE}hint_m.webm`,
    mp4M: `${BASE}hint_m.mp4`,
  },
  yes: {
    still1280: `${BASE}yes_1280.jpg`,
    stillM: `${BASE}yes_m.jpg`,
    webm1280: `${BASE}yes_1280.webm`,
    mp41280: `${BASE}yes_1280.mp4`,
    webmM: `${BASE}yes_m.webm`,
    mp4M: `${BASE}yes_m.mp4`,
  },
  final: {
    // the bartender wiping a glass: waiting just inside the door, and again after the bill
    still1280: `${BASE}final_1280.jpg`,
    stillM: `${BASE}final_m.jpg`,
    webm1280: `${BASE}final_1280.webm`,
    mp41280: `${BASE}final_1280.mp4`,
    webmM: `${BASE}final_m.webm`,
    mp4M: `${BASE}final_m.mp4`,
  },
  bill: {
    still1280: `${BASE}bill_end_1280.jpg`,
    stillM: `${BASE}bill_end_m.jpg`,
    webm1280: `${BASE}bill_1280.webm`,
    mp41280: `${BASE}bill_1280.mp4`,
    webmM: `${BASE}bill_m.webm`,
    mp4M: `${BASE}bill_m.mp4`,
  },
};

export const ENTRANCE = {
  still1280: `${BASE}entrance_1280.jpg`,
  stillM: `${BASE}entrance_m.jpg`,
} as const;

export function assetsFor(state: Exclude<VisualState, 'entrance'>): StageAssets {
  return ASSETS[state];
}

/** Must match the mobile media query in bar.css: phones and any portrait screen. */
export function isMobileViewport(): boolean {
  return window.matchMedia('(max-width: 600px), (max-aspect-ratio: 1/1)').matches;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function preloadImage(src: string): void {
  const img = new Image();
  img.src = src;
}

function fillVideo(
  video: HTMLVideoElement,
  webm: string | undefined,
  mp4: string | undefined,
  poster: string,
): void {
  if (poster) video.poster = poster;
  else video.removeAttribute('poster');
  video.replaceChildren();
  if (webm) {
    const s = document.createElement('source');
    s.src = webm;
    s.type = 'video/webm';
    video.append(s);
  }
  if (mp4) {
    const s = document.createElement('source');
    s.src = mp4;
    s.type = 'video/mp4';
    video.append(s);
  }
  video.load();
}

type LayerSlot = 'a' | 'b';

function otherSlot(slot: LayerSlot): LayerSlot {
  return slot === 'a' ? 'b' : 'a';
}

/**
 * Single-frame stage: poster + video share the same box.
 * Crossfade via two layers; bill plays once then holds bill_end.
 */
export function applyStageVisual(
  root: HTMLElement,
  state: VisualState,
  opts: { playBillClip?: boolean; onBillEnded?: () => void } = {},
): void {
  const mobile = isMobileViewport();
  const reduced = prefersReducedMotion();
  root.dataset.stage = state;
  root.classList.toggle('is-mobile', mobile);
  root.classList.toggle('is-entrance', state === 'entrance');

  const frame = root.querySelector<HTMLElement>('[data-frame]');
  if (!frame) return;

  if (state === 'entrance') {
    applyEntrance(root, mobile);
    return;
  }

  const assets = ASSETS[state];
  const still = mobile ? assets.stillM : assets.still1280;
  const webm = mobile ? assets.webmM : assets.webm1280;
  const mp4 = mobile ? assets.mp4M : assets.mp41280;

  const activeSlot = (root.dataset.activeLayer as LayerSlot) || 'a';
  const nextSlot = otherSlot(activeSlot);
  const nextLayer = root.querySelector<HTMLElement>(`[data-layer="${nextSlot}"]`);
  const activeLayer = root.querySelector<HTMLElement>(`[data-layer="${activeSlot}"]`);
  if (!nextLayer || !activeLayer) return;

  const nextImg = nextLayer.querySelector<HTMLImageElement>('img[data-poster]');
  const nextVid = nextLayer.querySelector<HTMLVideoElement>('video[data-loop]');
  if (nextImg) nextImg.src = still;

  // bill hold frame is still-only; clip plays only via playBillClip on the bill layer
  const useVideo = Boolean(webm && nextVid && !reduced && state !== 'bill');

  if (useVideo && nextVid) {
    fillVideo(nextVid, webm, mp4, still);
    nextVid.muted = true;
    nextVid.playsInline = true;
    nextVid.loop = true;
    void nextVid.play().catch(() => undefined);
  } else if (nextVid) {
    nextVid.pause();
    nextVid.removeAttribute('src');
    nextVid.replaceChildren();
    nextVid.load();
  }

  // Preload likely next posters
  if (state === 'story') {
    preloadImage(mobile ? ASSETS.no.stillM : ASSETS.no.still1280);
    preloadImage(mobile ? ASSETS.yes.stillM : ASSETS.yes.still1280);
  } else if (state === 'no' || state === 'hint') {
    preloadImage(mobile ? ASSETS.hint.stillM : ASSETS.hint.still1280);
    preloadImage(mobile ? ASSETS.yes.stillM : ASSETS.yes.still1280);
  } else if (state === 'yes' || state === 'final') {
    if (state === 'final') preloadImage(mobile ? ASSETS.story.stillM : ASSETS.story.still1280);
    preloadImage(mobile ? ASSETS.final.stillM : ASSETS.final.still1280);
    preloadImage(mobile ? ASSETS.bill.stillM : ASSETS.bill.still1280);
  }

  const fadeMs = reduced ? 200 : 400;
  nextLayer.classList.add('is-on');
  activeLayer.classList.remove('is-on');
  root.dataset.activeLayer = nextSlot;

  window.setTimeout(() => {
    // A quick second transition may already have made this layer the live one again: leave it alone.
    if (activeLayer.classList.contains('is-on')) return;
    const prevImg = activeLayer.querySelector<HTMLImageElement>('img[data-poster]');
    const prevVid = activeLayer.querySelector<HTMLVideoElement>('video[data-loop]');
    if (prevVid) {
      prevVid.pause();
      prevVid.replaceChildren();
      prevVid.load();
    }
    if (prevImg && prevImg !== nextImg) prevImg.removeAttribute('src');
  }, fadeMs + 50);

  const billWrap = root.querySelector<HTMLElement>('[data-bill-layer]');
  const billVideo = root.querySelector<HTMLVideoElement>('video[data-bill]');
  const billEnd = root.querySelector<HTMLImageElement>('img[data-bill-end]');

  if (opts.playBillClip && billWrap && billVideo && billEnd) {
    const bill = ASSETS.bill;
    const bStill = mobile ? bill.stillM : bill.still1280;
    const bWebm = mobile ? bill.webmM : bill.webm1280;
    const bMp4 = mobile ? bill.mp4M : bill.mp41280;
    // v8: do NOT hang the end-frame as poster or as an <img> over the playing clip —
    // that was why the guest saw a freeze while currentTime still grew.
    billEnd.removeAttribute('src');
    billEnd.hidden = true;
    billVideo.removeAttribute('poster');
    billWrap.classList.add('is-on');
    fillVideo(billVideo, bWebm, bMp4, '');
    billVideo.loop = false;
    billVideo.muted = true;
    billVideo.playsInline = true;
    billVideo.hidden = false;

    const finish = () => {
      billVideo.pause();
      billVideo.hidden = true;
      billEnd.src = bStill;
      billEnd.hidden = false;
      if (nextImg) nextImg.src = bStill;
      // like the G mock: a short beat after the clip, then the paper rises
      window.setTimeout(() => opts.onBillEnded?.(), prefersReducedMotion() ? 0 : 350);
    };

    // The bill is a story beat, not decoration: it plays even with «reduce motion». The guest can skip it.
    if (!bWebm) finish();
    else {
      const skipBtn = root.querySelector<HTMLButtonElement>('[data-bill-skip]');
      const stopWatching = watchBillClip(billVideo, {
        onFinish: () => {
          if (skipBtn) skipBtn.hidden = true;
          finish();
        },
      });
      // «Пропустить» only under reduced motion; otherwise the clip plays through
      if (skipBtn) {
        skipBtn.hidden = !prefersReducedMotion();
        skipBtn.onclick = () => stopWatching();
      }
    }
  } else if (billWrap && !opts.playBillClip) {
    billWrap.classList.remove('is-on');
    if (billVideo) {
      billVideo.pause();
      billVideo.hidden = true;
      billVideo.removeAttribute('poster');
    }
    if (billEnd) {
      billEnd.hidden = true;
      billEnd.removeAttribute('src');
    }
  }
}

function applyEntrance(root: HTMLElement, mobile: boolean): void {
  const still = mobile ? ENTRANCE.stillM : ENTRANCE.still1280;
  const slot = (root.dataset.activeLayer as LayerSlot) || 'a';
  const layer = root.querySelector<HTMLElement>(`[data-layer="${slot}"]`);
  const img = layer?.querySelector<HTMLImageElement>('img[data-poster]');
  const vid = layer?.querySelector<HTMLVideoElement>('video[data-loop]');
  if (img) img.src = still;
  if (vid) {
    vid.pause();
    vid.replaceChildren();
    vid.load();
  }
  layer?.classList.add('is-on');
  const other = root.querySelector<HTMLElement>(`[data-layer="${otherSlot(slot)}"]`);
  other?.classList.remove('is-on');
  root.querySelector('[data-bill-layer]')?.classList.remove('is-on');
  preloadImage(mobile ? ASSETS.story.stillM : ASSETS.story.still1280);
}

export const ENTRANCE_FADE_MS = 600;

/**
 * Entering the bar: the screen goes dark for 600 ms (the door creaks meanwhile), the scene is
 * swapped under the dark, then the veil lifts. No zoom. Reduced motion: no fade at all.
 */
export function playEntranceTransition(
  root: HTMLElement,
  onDone: () => void,
): void {
  if (prefersReducedMotion()) {
    onDone();
    return;
  }
  root.classList.add('is-dark');
  window.setTimeout(() => {
    onDone();
    // let the new scene paint under the dark, then lift the veil
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => root.classList.remove('is-dark'));
    });
  }, ENTRANCE_FADE_MS);
}

export interface BillClipOptions {
  /** Called exactly once: when the clip ends, fails, stalls or the safety timer fires. */
  onFinish: () => void;
}

const BILL_MAX_MS = 15_000;
const BILL_STALL_TICKS = 4;

/**
 * Plays the bill clip once and *always* finishes: `ended`, any error, a stalled picture
 * (no progress for ~4 s) or a hard cap all lead to `onFinish`, so the guest never sits
 * on a hidden menu waiting for a video that will not come.
 */
export function watchBillClip(video: HTMLVideoElement, opts: BillClipOptions): () => void {
  let finished = false;
  let timer = 0;
  const finish = () => {
    if (finished) return;
    finished = true;
    window.clearInterval(timer);
    window.clearTimeout(cap);
    video.removeEventListener('ended', finish);
    video.removeEventListener('error', onError, true);
    opts.onFinish();
  };
  // A failing <source> does not reach the video's own listener, so listen in capture. Only the last source failing
  // (or the video itself) is fatal: the browser still tries the mp4 after a bad webm.
  const onError = (ev: Event) => {
    if (ev.target === video || ev.target === video.lastElementChild) finish();
  };
  video.addEventListener('ended', finish);
  video.addEventListener('error', onError, true);
  const cap = window.setTimeout(finish, BILL_MAX_MS);

  let last = -1;
  let still = 0;
  timer = window.setInterval(() => {
    const t = video.currentTime;
    if (video.ended || (video.duration > 0 && t >= video.duration - 0.05)) return finish();
    still = t === last ? still + 1 : 0;
    last = t;
    // a clip that has not started yet (slow network) gets twice the patience
    if (still >= (t === 0 ? BILL_STALL_TICKS * 2 : BILL_STALL_TICKS)) finish();
  }, 1000);

  void video.play().catch(finish);
  return finish;
}

export function stageShellHtml(): string {
  return `
    <div class="stage" data-stage-root data-active-layer="a">
      <div class="stage__veil" aria-hidden="true"></div>
      <div class="stage__dark" aria-hidden="true"></div>
      <div class="stage__frame" data-frame>
        <div class="stage__layer is-on" data-layer="a">
          <img data-poster alt="" />
          <video data-loop muted playsinline></video>
        </div>
        <div class="stage__layer" data-layer="b">
          <img data-poster alt="" />
          <video data-loop muted playsinline></video>
        </div>
        <div class="stage__layer stage__layer--bill" data-bill-layer>
          <video data-bill muted playsinline></video>
          <img data-bill-end alt="" hidden />
        </div>
        <div class="stage__ui" data-stage-ui></div>
        <button type="button" class="plaque plaque--small stage__skip" data-bill-skip hidden>Пропустить</button>
      </div>
    </div>
  `;
}

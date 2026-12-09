import type { StageState } from '../data/scenario';

const BASE = `${import.meta.env.BASE_URL}bar/`;

export interface StageAssets {
  readonly desktop: string;
  readonly mobile: string;
  readonly poster?: string;
  readonly webm?: string;
  readonly mp4?: string;
}

const ASSETS: Record<StageState, StageAssets> = {
  story: {
    desktop: `${BASE}F_story_desktop.jpg`,
    mobile: `${BASE}F_story_mobile.jpg`,
    poster: `${BASE}F_story_poster.jpg`,
    webm: `${BASE}F_story_loop.webm`,
    mp4: `${BASE}F_story_loop.mp4`,
  },
  no: {
    desktop: `${BASE}F_no_desktop.jpg`,
    mobile: `${BASE}F_no_mobile.jpg`,
    poster: `${BASE}F_no_poster.jpg`,
    webm: `${BASE}F_no_loop.webm`,
    mp4: `${BASE}F_no_loop.mp4`,
  },
  hint: {
    desktop: `${BASE}F_hint_desktop.jpg`,
    mobile: `${BASE}F_hint_mobile.jpg`,
    poster: `${BASE}F_hint_poster.jpg`,
    webm: `${BASE}F_hint_loop.webm`,
    mp4: `${BASE}F_hint_loop.mp4`,
  },
  yes: {
    desktop: `${BASE}F_yes_desktop.jpg`,
    mobile: `${BASE}F_yes_mobile.jpg`,
    poster: `${BASE}F_yes_poster.jpg`,
    webm: `${BASE}F_yes_loop.webm`,
    mp4: `${BASE}F_yes_loop.mp4`,
  },
  final: {
    desktop: `${BASE}F_final_desktop.jpg`,
    mobile: `${BASE}F_final_mobile.jpg`,
  },
  bill: {
    desktop: `${BASE}F_bill_end_desktop.jpg`,
    mobile: `${BASE}F_bill_end_mobile.jpg`,
    poster: `${BASE}F_bill_slide_poster.jpg`,
    webm: `${BASE}F_bill_slide.webm`,
    mp4: `${BASE}F_bill_slide.mp4`,
  },
};

export function assetsFor(state: StageState): StageAssets {
  return ASSETS[state];
}

export function isMobileViewport(): boolean {
  return window.matchMedia('(max-width: 600px)').matches;
}

export function prefersReducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Applies background for state. Desktop may lazy-load loop video;
 * mobile never loads video — static mobile JPG only.
 */
export function applyStageVisual(
  root: HTMLElement,
  state: StageState,
  opts: { playBillClip?: boolean; onBillEnded?: () => void } = {},
): void {
  const assets = ASSETS[state];
  const mobile = isMobileViewport();
  const reduced = prefersReducedMotion();

  root.style.setProperty('--bgd', `url("${assets.desktop}")`);
  root.style.setProperty('--bgm', `url("${assets.mobile}")`);
  root.dataset.stage = state;

  const videoWrap = root.querySelector<HTMLElement>('[data-stage-video]');
  const video = root.querySelector<HTMLVideoElement>('video[data-loop]');
  const billVideo = root.querySelector<HTMLVideoElement>('video[data-bill]');

  if (billVideo) {
    billVideo.pause();
    billVideo.removeAttribute('src');
    billVideo.load();
    billVideo.classList.remove('on');
  }

  if (mobile || reduced || !assets.webm || !video || !videoWrap) {
    videoWrap?.classList.remove('on');
    if (video) {
      video.pause();
      video.removeAttribute('src');
      video.load();
    }
  } else {
    // Lazy: only current state poster first, then sources
    video.poster = assets.poster ?? assets.desktop;
    const needReload = video.dataset.state !== state;
    if (needReload) {
      video.dataset.state = state;
      video.replaceChildren();
      const sWebm = document.createElement('source');
      sWebm.src = assets.webm;
      sWebm.type = 'video/webm';
      video.append(sWebm);
      if (assets.mp4) {
        const sMp4 = document.createElement('source');
        sMp4.src = assets.mp4;
        sMp4.type = 'video/mp4';
        video.append(sMp4);
      }
      video.load();
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    void video.play().catch(() => {
      /* autoplay may fail — poster remains */
    });
    videoWrap.classList.add('on');
  }

  if (opts.playBillClip && billVideo && !mobile) {
    const billAssets = ASSETS.bill;
    billVideo.poster = billAssets.poster ?? billAssets.desktop;
    billVideo.replaceChildren();
    if (billAssets.webm) {
      const sWebm = document.createElement('source');
      sWebm.src = billAssets.webm;
      sWebm.type = 'video/webm';
      billVideo.append(sWebm);
    }
    if (billAssets.mp4) {
      const sMp4 = document.createElement('source');
      sMp4.src = billAssets.mp4;
      sMp4.type = 'video/mp4';
      billVideo.append(sMp4);
    }
    billVideo.loop = false;
    billVideo.muted = true;
    billVideo.playsInline = true;
    billVideo.classList.add('on');
    const ended = () => {
      billVideo.classList.remove('on');
      opts.onBillEnded?.();
      billVideo.removeEventListener('ended', ended);
    };
    billVideo.addEventListener('ended', ended);
    billVideo.load();
    void billVideo.play().catch(() => {
      ended();
    });
  } else if (opts.playBillClip && mobile) {
    // No video on mobile — jump to end frame via CSS bg already set to bill end
    opts.onBillEnded?.();
  }
}

export function stageShellHtml(): string {
  return `
    <div class="stage" data-stage-root>
      <div class="stage__bg" aria-hidden="true"></div>
      <div class="stage__vid" data-stage-video>
        <video data-loop muted playsinline loop></video>
      </div>
      <div class="stage__vid stage__vid--bill" data-bill-wrap>
        <video data-bill muted playsinline></video>
      </div>
      <div class="stage__ui" data-stage-ui></div>
    </div>
  `;
}

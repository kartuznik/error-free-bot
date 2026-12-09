import { chunkSubtitles } from '../lib/subtitle-split';
import { bindRussianTypography } from '../lib/typography';

export interface Beat {
  readonly label: string;
  readonly text: string;
}

export interface SubtitlePlayer {
  destroy(): void;
}

export const WORD_MS = 35;
/** A subtitle stays on screen for reading: ~55 ms per character, never under 2.2 s. */
export const READ_MS_PER_CHAR = 55;
export const READ_MIN_MS = 2200;
const TICK_MS = 100;
const MAX_LINES = 3;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Returns a predicate: does this text stay within MAX_LINES in the live subtitle box? */
function makeFits(host: HTMLElement): { fits: (s: string) => boolean; done: () => void } {
  const probe = document.createElement('p');
  probe.className = 'sub sub--probe';
  probe.setAttribute('aria-hidden', 'true');
  host.append(probe);
  const lineHeight = parseFloat(getComputedStyle(probe).lineHeight) || 30;
  const fits = (s: string) => {
    probe.textContent = bindRussianTypography(s);
    return probe.getBoundingClientRect().height <= lineHeight * MAX_LINES + 2;
  };
  return { fits, done: () => probe.remove() };
}

/**
 * Cinema subtitles: word-by-word reveal, next on click / Space / →.
 * `onLast` fires once the last subtitle is fully shown (answer options appear then).
 */
export function playSubtitles(
  host: HTMLElement,
  beats: readonly Beat[],
  opts: { reducedMotion: boolean; onLast: () => void },
): SubtitlePlayer {
  let destroyed = false;
  let index = 0;
  let revealing = false;
  let timer: number | undefined;
  let lastFired = false;
  let items: { label: string; text: string }[] = [];

  host.innerHTML = `
    <p class="cine__label" data-sub-label></p>
    <p class="sub" data-sub-text aria-live="polite"></p>
    <div class="sub__nav" data-sub-nav hidden>
      <span class="sub__pos" data-sub-pos></span>
      <button type="button" class="plaque plaque--small" data-sub-next>Дальше ›</button>
    </div>`;
  const labelEl = host.querySelector<HTMLElement>('[data-sub-label]')!;
  const textEl = host.querySelector<HTMLElement>('[data-sub-text]')!;
  const navEl = host.querySelector<HTMLElement>('[data-sub-nav]')!;
  const posEl = host.querySelector<HTMLElement>('[data-sub-pos]')!;
  const nextBtn = host.querySelector<HTMLButtonElement>('[data-sub-next]')!;

  // ---- auto-advance: a subtitle is held for reading time, then the next one comes ----
  let dwellLeft = 0;
  let dwellTimer: number | undefined;
  let hovered = false;
  let focused = false;

  const isPaused = () => hovered || focused || document.hidden;

  function syncPause(): void {
    if (isPaused()) host.dataset.subPaused = '1';
    else delete host.dataset.subPaused;
  }

  function stopDwell(): void {
    if (dwellTimer !== undefined) window.clearInterval(dwellTimer);
    dwellTimer = undefined;
  }

  function startDwell(text: string): void {
    stopDwell();
    if (index >= items.length - 1) return; // the last subtitle stays: the options come next
    dwellLeft = Math.max(READ_MIN_MS, READ_MS_PER_CHAR * text.length);
    host.dataset.subDwell = String(dwellLeft);
    dwellTimer = window.setInterval(() => {
      if (destroyed || revealing || isPaused()) return;
      dwellLeft -= TICK_MS;
      if (dwellLeft <= 0) advance();
    }, TICK_MS);
  }

  function finishReveal(): void {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    textEl.querySelectorAll('.w').forEach((w) => w.classList.add('on'));
    revealing = false;
    const isLast = index === items.length - 1;
    nextBtn.hidden = isLast;
    if (isLast) {
      stopDwell();
      host.dataset.subDone = '1';
      if (!lastFired) {
        lastFired = true;
        opts.onLast();
      }
    } else {
      startDwell(items[index]!.text);
    }
  }

  function show(i: number): void {
    index = i;
    const item = items[i]!;
    stopDwell();
    host.dataset.subIndex = String(i + 1);
    host.dataset.subCount = String(items.length);
    delete host.dataset.subDone;
    delete host.dataset.subDwell;
    labelEl.textContent = item.label;
    navEl.hidden = items.length < 2;
    posEl.textContent = `${i + 1}/${items.length}`;
    nextBtn.hidden = i >= items.length - 1; // on the last subtitle the options take over
    const words = bindRussianTypography(item.text).split(' ');
    textEl.innerHTML = words
      .map((w) => `<span class="w">${escapeHtml(w)}</span>`)
      .join(' ');
    revealing = true;
    if (opts.reducedMotion) {
      finishReveal();
      return;
    }
    const spans = Array.from(textEl.querySelectorAll('.w'));
    let n = 0;
    timer = window.setInterval(() => {
      spans[n]?.classList.add('on');
      n += 1;
      if (n >= spans.length) finishReveal();
    }, WORD_MS);
  }

  function advance(): void {
    if (destroyed || items.length === 0) return;
    if (revealing) {
      finishReveal();
      return;
    }
    if (index < items.length - 1) show(index + 1);
  }

  function back(): void {
    if (destroyed || items.length === 0) return;
    if (index > 0) show(index - 1);
  }

  const onClick = (ev: Event) => {
    const t = ev.target;
    if (t instanceof Element && t.closest('button, a')) return;
    advance();
  };
  const onKey = (ev: KeyboardEvent) => {
    if (ev.defaultPrevented || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    const t = ev.target;
    const interactive = t instanceof Element && t.closest('button, a, input, select, textarea, summary');
    if (ev.key === ' ' && !interactive) {
      ev.preventDefault();
      advance();
    } else if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      advance();
    } else if (ev.key === 'ArrowLeft') {
      back();
    }
  };
  const onEnter = () => {
    hovered = true;
    syncPause();
  };
  const onLeave = () => {
    hovered = false;
    syncPause();
  };
  // programmatic focus after a mouse click must not freeze the story: only keyboard focus pauses
  const onFocusIn = (ev: FocusEvent) => {
    const t = ev.target;
    focused = t instanceof Element && t.matches(':focus-visible');
    syncPause();
  };
  const onFocusOut = () => {
    focused = false;
    syncPause();
  };
  const onVisibility = () => syncPause();
  // «Дальше ›» always goes to the next subtitle, even while the current one is still being revealed
  nextBtn.addEventListener('click', () => {
    if (!destroyed && index < items.length - 1) show(index + 1);
  });
  host.addEventListener('click', onClick);
  host.addEventListener('pointerenter', onEnter);
  host.addEventListener('pointerleave', onLeave);
  host.addEventListener('focusin', onFocusIn);
  host.addEventListener('focusout', onFocusOut);
  document.addEventListener('visibilitychange', onVisibility);
  document.addEventListener('keydown', onKey);

  // Chunking measures real text widths, so wait for the subtitle font first.
  const ready: Promise<unknown> =
    typeof document.fonts?.load === 'function'
      ? Promise.race([
          document.fonts.load('24px Literata', 'Бармен').catch(() => undefined),
          new Promise((r) => window.setTimeout(r, 800)),
        ])
      : Promise.resolve();
  void ready.then(() => {
    if (destroyed) return;
    const { fits, done } = makeFits(host);
    items = beats.flatMap((b) =>
      chunkSubtitles(b.text, fits).map((text) => ({ label: b.label, text })),
    );
    done();
    if (items.length === 0) {
      opts.onLast();
      return;
    }
    host.dataset.subReady = '1';
    show(0);
  });

  return {
    destroy() {
      destroyed = true;
      if (timer !== undefined) window.clearInterval(timer);
      stopDwell();
      host.removeEventListener('click', onClick);
      host.removeEventListener('pointerenter', onEnter);
      host.removeEventListener('pointerleave', onLeave);
      host.removeEventListener('focusin', onFocusIn);
      host.removeEventListener('focusout', onFocusOut);
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('keydown', onKey);
    },
  };
}

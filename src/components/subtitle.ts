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
    <span class="sub__next" data-sub-next aria-hidden="true">▸</span>`;
  const labelEl = host.querySelector<HTMLElement>('[data-sub-label]')!;
  const textEl = host.querySelector<HTMLElement>('[data-sub-text]')!;
  const nextEl = host.querySelector<HTMLElement>('[data-sub-next]')!;

  function finishReveal(): void {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    textEl.querySelectorAll('.w').forEach((w) => w.classList.add('on'));
    revealing = false;
    const isLast = index === items.length - 1;
    nextEl.classList.toggle('is-on', !isLast);
    if (isLast) {
      host.dataset.subDone = '1';
      if (!lastFired) {
        lastFired = true;
        opts.onLast();
      }
    }
  }

  function show(i: number): void {
    index = i;
    const item = items[i]!;
    host.dataset.subIndex = String(i + 1);
    host.dataset.subCount = String(items.length);
    delete host.dataset.subDone;
    labelEl.textContent = item.label;
    nextEl.classList.remove('is-on');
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
  host.addEventListener('click', onClick);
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
      host.removeEventListener('click', onClick);
      document.removeEventListener('keydown', onKey);
    },
  };
}

import { chunkSubtitles } from '../lib/subtitle-split';
import { bindRussianTypography } from '../lib/typography';

export interface Beat {
  readonly label: string;
  readonly text: string;
}

export interface SubtitlePlayer {
  destroy(): void;
}

/** One word is being revealed: the bartender's «mumble» follows it (see sound.ts / audio-engine.ts). */
export interface SpeakInfo {
  readonly word: string;
  /** 0-based position of the word in the phrase and the phrase length in words. */
  readonly index: number;
  readonly count: number;
  /** Punctuation that closes the whole phrase: sets the melody. */
  readonly ending: '?' | '.' | '!' | '';
}

/** ~18 words a second: fast enough to read, slow enough for the mumble to stay a mumble. */
export const WORD_MS = 55;
/**
 * A phrase is split only if it does not fit in this many lines. Every text of the scenario fits
 * (story ≤140 characters is 3 lines on a desktop, 5–6 on a 320 px phone), so a story is always
 * shown whole: at the answer stage the guest sees all of it, not its last piece.
 */
const MAX_LINES = 8;

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function endingOf(text: string): SpeakInfo['ending'] {
  const m = /([?!.…])["»”)]*\s*$/u.exec(text.trim());
  if (!m) return '';
  if (m[1] === '?') return '?';
  if (m[1] === '!') return '!';
  return '.';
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
 * Cinema subtitles: word-by-word reveal. There is no auto-advance: the guest taps the subtitle,
 * the «→» under it, or presses Space / →. The last phrase stays on screen until the guest answers;
 * `onLast` fires once it is fully shown (the answer options appear then).
 */
export function playSubtitles(
  host: HTMLElement,
  beats: readonly Beat[],
  opts: { reducedMotion: boolean; onLast: () => void; onSpeak?: (info: SpeakInfo) => void },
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
    <button type="button" class="sub__next" data-sub-next aria-label="Дальше" hidden><span aria-hidden="true">→</span></button>`;
  const labelEl = host.querySelector<HTMLElement>('[data-sub-label]')!;
  const textEl = host.querySelector<HTMLElement>('[data-sub-text]')!;
  const nextBtn = host.querySelector<HTMLButtonElement>('[data-sub-next]')!;

  function finishReveal(): void {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    textEl.querySelectorAll('.w').forEach((w) => w.classList.add('on'));
    revealing = false;
    const isLast = index === items.length - 1;
    nextBtn.hidden = isLast;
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
    labelEl.hidden = item.label === '';
    nextBtn.hidden = true; // shown when the phrase is fully revealed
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
    const ending = endingOf(item.text);
    let n = 0;
    timer = window.setInterval(() => {
      spans[n]?.classList.add('on');
      opts.onSpeak?.({ word: words[n] ?? '', index: n, count: words.length, ending });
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
  // «→» always goes to the next phrase, even while the current one is still being revealed
  nextBtn.addEventListener('click', () => {
    if (!destroyed && index < items.length - 1) show(index + 1);
  });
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

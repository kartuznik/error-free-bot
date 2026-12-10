import {
  applyStageVisual,
  isMobileViewport,
  playEntranceTransition,
  prefersReducedMotion,
  stageShellHtml,
} from '../components/bar-stage';
import { capsuleHtml } from '../components/capsule';
import { playSubtitles, type Beat, type SubtitlePlayer } from '../components/subtitle';
import { showStatusToast } from '../components/toast';
import { SCENARIO, getOrder, type OrderId } from '../data/scenario';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  allSolved,
  createSession,
  firstTryScore,
  markServed,
  pickOption,
  type SessionState,
} from '../lib/quiz';
import {
  buildReceiptElement,
  downloadBlob,
  printReceipt,
  renderReceiptPng,
} from '../lib/receipt-render';
import {
  RECEIPT_CAUSES,
  REPO_URL,
  SITE_URL,
  type ReceiptData,
} from '../lib/receipt-types';
import {
  armResumeOnGesture,
  clink,
  speak,
  disableSound,
  enableSound,
  onSoundChange,
  setScene,
  soundIsOn,
} from '../lib/sound';
import { sourceById } from '../lib/sources';
import { loadSession, saveSession } from '../lib/storage';
import { applyTypographyToSubtree, bindRussianTypography } from '../lib/typography';
import { renderHowMade } from './how-made';

type Route =
  | { name: 'home' }
  | { name: 'order'; orderId: OrderId }
  | { name: 'final' }
  | { name: 'how' };

const BARTENDER = 'Бармен';
const HINT_LABEL = 'ПОДСКАЗКА';
const ICON_SOUND_ON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.5h3.6L12 5.8v12.4l-4.4-3.7H4z" fill="currentColor"/><path d="M15.2 9a4.2 4.2 0 0 1 0 6M17.6 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
const ICON_SOUND_OFF =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 9.5h3.6L12 5.8v12.4l-4.4-3.7H4z" fill="currentColor"/><path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';

function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'how') return { name: 'how' };
  if (h === 'final') return { name: 'final' };
  const m = /^order\/([1-4])$/.exec(h);
  if (m) return { name: 'order', orderId: Number(m[1]) as OrderId };
  return { name: 'home' };
}

function hashOf(route: Route): string {
  if (route.name === 'order') return `#/order/${route.orderId}`;
  if (route.name === 'final') return '#/final';
  if (route.name === 'how') return '#/how';
  return '#/';
}

function buildReceiptData(state: SessionState): ReceiptData {
  const caught = ([1, 2, 3, 4] as OrderId[]).map((id) => {
    const p = state.progress[id];
    return {
      orderId: id,
      cause: RECEIPT_CAUSES[id - 1]!,
      firstTry: p.firstTry,
      withHint: p.hintOpened,
    };
  });

  return {
    checkNo: String(state.startedAtMs).slice(-4),
    createdAtMs: Date.now(),
    caught,
    firstTryCount: firstTryScore(state),
    repoUrl: REPO_URL,
  };
}

const t = bindRussianTypography;

function plaqueButton(id: string, label: string, extra = ''): string {
  return `<button type="button" class="plaque ${extra}" id="${id}">${t(label)}</button>`;
}

export function mountApp(app: HTMLElement, toastRoot: HTMLElement): void {
  let state = loadSession();
  if (state.schemaVersion !== 3) state = createSession();

  const host = document.createElement('div');
  host.className = 'receipt-host';
  host.id = 'receipt-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);

  let player: SubtitlePlayer | null = null;
  let unsubscribeSound: (() => void) | null = null;
  let freshOrder: OrderId | null = null;
  let focusSubAfterRender = false;
  let renderedMobile = isMobileViewport();
  // «Вошёл» и «ждёт гостя» живут только в памяти страницы: каждая загрузка начинается с фасада.
  let inBar = false;
  let listening = false;

  function persist(): void {
    saveSession(state);
  }

  function go(hash: string): void {
    if (location.hash === hash) render();
    else location.hash = hash;
  }

  function firstUnsolved(): OrderId | null {
    return ([1, 2, 3, 4] as OrderId[]).find((id) => !state.progress[id].solved) ?? null;
  }

  function ensureStage(): { root: HTMLElement; ui: HTMLElement } {
    let root = app.querySelector<HTMLElement>('[data-stage-root]');
    if (!root) {
      app.innerHTML = stageShellHtml();
      root = app.querySelector<HTMLElement>('[data-stage-root]')!;
    }
    return { root, ui: root.querySelector<HTMLElement>('[data-stage-ui]')! };
  }

  function showVisual(root: HTMLElement, visual: Parameters<typeof applyStageVisual>[1]): void {
    const mobile = isMobileViewport();
    if (root.dataset.stage === visual && root.classList.contains('is-mobile') === mobile) return;
    applyStageVisual(root, visual);
  }

  // ----- shared pieces -------------------------------------------------

  function soundToggleHtml(): string {
    return `<button type="button" class="plaque plaque--icon" id="btn-sound" aria-pressed="false" aria-label="Выключить звук">${ICON_SOUND_ON}</button>`;
  }

  function hudHtml(capsule: string): string {
    // sound sits next to «Как это сделано» on every screen (v8)
    return `<div class="hud">
      <div class="hud__l"></div>
      <div class="hud__c">${capsule}</div>
      <div class="hud__r">${soundToggleHtml()}<a class="plaque plaque--how" href="#/how" aria-label="Как это сделано"><span class="how__txt">${t('Как это сделано')}</span><span class="how__q" aria-hidden="true">?</span></a></div>
    </div>`;
  }

  function refreshSoundUi(): void {
    const on = soundIsOn();
    const btn = app.querySelector<HTMLButtonElement>('#btn-sound');
    if (btn) {
      btn.setAttribute('aria-pressed', String(on));
      btn.setAttribute('aria-label', on ? 'Выключить звук' : 'Включить звук');
      btn.innerHTML = on ? ICON_SOUND_ON : ICON_SOUND_OFF;
    }
  }

  function bindSound(): void {
    unsubscribeSound?.();
    unsubscribeSound = onSoundChange(refreshSoundUi);
    app.querySelector('#btn-sound')?.addEventListener('click', () => {
      if (soundIsOn()) disableSound();
      else void enableSound();
    });
    refreshSoundUi();
  }

  /** Sticky underline: the last hovered option keeps the line until another is hovered. */
  function bindOptionHover(ui: HTMLElement): void {
    const opts = ui.querySelectorAll<HTMLElement>('[data-opt]');
    opts.forEach((btn) => {
      btn.addEventListener('pointerenter', () => {
        opts.forEach((o) => o.classList.toggle('is-hot', o === btn));
      });
    });
  }

  function startSubtitles(ui: HTMLElement, beats: Beat[], onLast: () => void): void {
    const subHost = ui.querySelector<HTMLElement>('[data-sub]');
    if (!subHost) return;
    player = playSubtitles(subHost, beats, {
      reducedMotion: prefersReducedMotion(),
      onLast,
      onSpeak: speak,
    });
    if (focusSubAfterRender) {
      focusSubAfterRender = false;
      subHost.focus({ preventScroll: true });
    }
  }

  // ----- render --------------------------------------------------------

  function render(): void {
    player?.destroy();
    player = null;
    renderedMobile = isMobileViewport();

    let route = parseRoute(location.hash);
    if (route.name === 'how') {
      app.innerHTML = `<div class="how-wrap" data-how-root>${renderHowMade()}</div>`;
      applyTypographyToSubtree(app);
      bindHowTheme(app.querySelector('[data-how-root]')!);
      return;
    }

    const { root, ui } = ensureStage();
    root.classList.remove('is-bill-playing');

    if (!inBar) {
      setScene('street', false);
      renderEntrance(root, ui);
      return;
    }
    setScene('bar', false);

    if (route.name === 'home') {
      const next = firstUnsolved();
      route = next ? { name: 'order', orderId: next } : { name: 'final' };
      history.replaceState(null, '', hashOf(route));
    }

    // Just inside the door, and after «Начать смену заново»: the bartender waits silently
    if (listening) {
      renderListening(root, ui, route.name === 'order' ? route.orderId : 4);
      return;
    }

    if (route.name === 'order') renderOrder(root, ui, route.orderId);
    else renderFinal(root, ui);
  }

  function renderEntrance(root: HTMLElement, ui: HTMLElement): void {
    ui.innerHTML = `
      ${hudHtml('')}
      <div class="cine">
        <div class="cine__sub" data-sub tabindex="-1"></div>
        <div class="cine__actions" data-actions data-mode="done">
          <div class="acts acts--done acts--single">
            ${plaqueButton('btn-enter', 'Войти', 'plaque--big')}
          </div>
        </div>
      </div>`;
    showVisual(root, 'entrance');
    bindSound();
    // the facade line has no «БАРМЕН» caption
    startSubtitles(ui, [{ label: '', text: SCENARIO.entranceLine }], () => undefined);

    const enter = app.querySelector<HTMLButtonElement>('#btn-enter');
    enter?.addEventListener('click', () => {
      enter.disabled = true;
      void enableSound(); // first gesture: browsers allow audio from here
      setScene('bar', true); // door creak + the rain moves behind the wall
      playEntranceTransition(root, () => {
        inBar = true;
        listening = true; // the bartender stays quiet until the guest says «Слушаю»
        persist();
        render();
      });
    });
  }

  /** Just inside the door: bartender waits, the story starts on the guest's click. */
  function renderListening(root: HTMLElement, ui: HTMLElement, orderId: OrderId): void {
    const capsule = capsuleHtml({
      current: orderId,
      solved: ([1, 2, 3, 4] as OrderId[]).map((id) => state.progress[id].solved),
      fresh: null,
    });
    ui.innerHTML = `
      ${hudHtml(capsule)}
      <div class="cine">
        <div class="cine__sub" data-sub tabindex="-1"></div>
        <div class="cine__actions" data-actions data-mode="done">
          <div class="acts acts--done acts--single">
            ${plaqueButton('btn-listen', 'Слушаю', 'plaque--big')}
          </div>
        </div>
      </div>`;
    showVisual(root, 'final'); // final_1280 / final_m: the bartender waiting, hands on the bar
    bindSound();
    ui.querySelector<HTMLButtonElement>('#btn-listen')?.addEventListener('click', () => {
      listening = false;
      focusSubAfterRender = true;
      render();
    });
  }

  function orderBeats(orderId: OrderId): Beat[] {
    const order = getOrder(orderId);
    const p = state.progress[orderId];
    if (p.solved) return [{ label: BARTENDER, text: order.correctExplanation }];
    if (p.lastReply) {
      const beats: Beat[] = [{ label: BARTENDER, text: p.lastReply }];
      if (p.hintOpened) beats.push({ label: HINT_LABEL, text: order.hint });
      return beats;
    }
    return [{ label: BARTENDER, text: order.story }];
  }

  function renderOrder(root: HTMLElement, ui: HTMLElement, orderId: OrderId): void {
    const order = getOrder(orderId);
    const p = state.progress[orderId];
    const src = p.solved ? sourceById(order.sourceId) : null;

    const opts = order.options
      .map((opt) => {
        const tried = p.triedWrongIds.includes(opt.id);
        let cls = 'plaque plaque--opt';
        if (p.solved && opt.correct) cls += ' is-right';
        else if (tried) cls += ' is-wrong';
        else if (p.solved) cls += ' is-dim';
        return `<button type="button" class="${cls}" data-opt="${opt.id}" ${p.solved ? 'disabled' : ''}>${t(opt.label)}</button>`;
      })
      .join('');

    const done = p.solved
      ? `<a class="plaque" href="${src!.url}" target="_blank" rel="noopener noreferrer">${t('Посмотреть в коде ↗')}</a>
         ${plaqueButton('btn-next', allSolved(state) ? 'К финалу' : 'Следующий заказ')}`
      : '';

    const capsule = capsuleHtml({
      current: orderId,
      solved: ([1, 2, 3, 4] as OrderId[]).map((id) => state.progress[id].solved),
      fresh: freshOrder,
    });
    freshOrder = null;

    ui.innerHTML = `
      ${hudHtml(capsule)}
      <div class="cine">
        <div class="cine__sub" data-sub tabindex="-1"></div>
        <div class="cine__actions" data-actions data-mode="${p.solved ? 'static' : 'wait'}">
          <div class="acts acts--opts" role="group" aria-label="Варианты ответа">${opts}</div>
          <div class="acts acts--done">${done}</div>
        </div>
      </div>`;

    showVisual(root, p.stage);
    bindSound();
    const actions = ui.querySelector<HTMLElement>('[data-actions]')!;
    startSubtitles(ui, orderBeats(orderId), () => {
      actions.dataset.mode = p.solved ? 'done' : 'opts';
    });
    bindOptionHover(ui);

    ui.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
      btn.addEventListener('click', () => {
        let progress = state.progress[orderId];
        const result = pickOption(order, progress, btn.dataset.opt!);
        if (result.kind === 'ignored') return;
        progress = result.progress;
        state = {
          ...state,
          progress: { ...state.progress, [orderId]: progress },
        };
        if (result.kind === 'correct') {
          state = markServed(state, orderId);
          freshOrder = orderId;
          clink();
        }
        persist();
        focusSubAfterRender = true;
        render();
      });
    });

    ui.querySelector('#btn-next')?.addEventListener('click', () => {
      const next = firstUnsolved();
      go(next ? hashOf({ name: 'order', orderId: next }) : '#/final');
    });
  }

  function renderFinal(root: HTMLElement, ui: HTMLElement): void {
    const capsule = capsuleHtml({
      current: 4,
      solved: ([1, 2, 3, 4] as OrderId[]).map((id) => state.progress[id].solved),
      fresh: null,
    });
    const played = state.billPlayed;

    ui.innerHTML = `
      ${hudHtml(capsule)}
      <div class="cine">
        ${played ? '<div class="receipt-dock" id="live-receipt"></div>' : ''}
        <div class="cine__sub" data-sub tabindex="-1"></div>
        <div class="cine__actions" data-actions data-mode="${played ? 'done' : 'wait'}">
          <div class="acts acts--done ${played ? 'acts--receipt' : ''}">
            ${
              played
                ? `${plaqueButton('btn-share', 'Поделиться чеком')}
                   ${plaqueButton('btn-efim', 'Написать Ефиму')}`
                : plaqueButton('btn-bill', SCENARIO.billButton, 'plaque--big')
            }
          </div>
        </div>
      </div>`;

    showVisual(root, 'final'); // wiping a glass before and after the bill: the bartender never freezes
    bindSound();

    if (!played) {
      const actions = ui.querySelector<HTMLElement>('[data-actions]')!;
      startSubtitles(ui, [{ label: BARTENDER, text: SCENARIO.finalLine }], () => {
        actions.dataset.mode = 'done';
      });
      ui.querySelector<HTMLButtonElement>('#btn-bill')?.addEventListener('click', (ev) => {
        (ev.currentTarget as HTMLButtonElement).disabled = true; // one click, one bill
        root.classList.add('is-bill-playing');
        // keep the wiping-glass layer underneath; the bill clip plays on its own layer (no end-frame poster)
        applyStageVisual(root, 'final', {
          playBillClip: true,
          onBillEnded: () => {
            state = { ...state, billPlayed: true };
            persist();
            render();
          },
        });
      });
      return;
    }

    mountLiveReceipt();
    ui.querySelector('#btn-share')?.addEventListener('click', async () => {
      const data = buildReceiptData(state);
      const result = await renderReceiptPng(data, host);
      downloadBlob(result.blob, result.filename);
      showStatusToast(
        toastRoot,
        `Чек · ${result.widthPx}px · ${(result.bytes / 1024).toFixed(0)} КБ`,
      );
    });
    ui.querySelector('#btn-efim')?.addEventListener('click', async () => {
      const text = `Ботобар · ${firstTryScore(state)} из 4\n${SITE_URL}`;
      const copied = await copyTextToClipboard(text);
      if (copied.ok) showStatusToast(toastRoot, 'Текст скопирован');
      window.open('https://t.me/kartuznik', '_blank', 'noopener,noreferrer');
    });
  }

  function mountLiveReceipt(): void {
    const dock = app.querySelector('#live-receipt');
    if (!dock) return;
    const data = buildReceiptData(state);
    const el = document.createElement('div');
    el.className = 'receipt-live-wrap';
    const receipt = buildReceiptElement(data);
    el.append(receipt);
    dock.replaceChildren(el);
    if (prefersReducedMotion()) {
      printReceipt(receipt, { instant: true });
      receipt.classList.add('is-risen');
    } else {
      receipt.classList.add('is-rising');
      printReceipt(receipt, { instant: false });
      window.setTimeout(() => receipt.classList.add('is-risen'), 50);
    }
  }

  function bindHowTheme(root: HTMLElement): void {
    const KEY = 'botobar:how-theme';
    const apply = (mode: string) => {
      root.dataset.theme = mode;
      try {
        window.localStorage.setItem(KEY, mode);
      } catch {
        /* ignore */
      }
      root.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.themePick === mode));
      });
    };
    let mode = 'system';
    try {
      mode = window.localStorage.getItem(KEY) || 'system';
    } catch {
      mode = 'system';
    }
    if (!['light', 'dark', 'system'].includes(mode)) mode = 'system';
    apply(mode);
    root.querySelectorAll<HTMLButtonElement>('[data-theme-pick]').forEach((b) => {
      b.addEventListener('click', () => apply(b.dataset.themePick || 'system'));
    });
  }

  window.addEventListener('hashchange', render);
  let resizeTimer: number | undefined;
  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      // Layout switches at 600 px: re-split subtitles for the new width.
      if (isMobileViewport() !== renderedMobile && !app.querySelector('.is-dark')) render();
    }, 200);
  });
  armResumeOnGesture();
  if (!location.hash) location.hash = '#/';
  persist();
  render();
}

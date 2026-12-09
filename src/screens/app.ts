import {
  applyStageVisual,
  playEntranceTransition,
  stageShellHtml,
} from '../components/bar-stage';
import { showStatusToast } from '../components/toast';
import { SCENARIO, getOrder, type OrderId } from '../data/scenario';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  allSolved,
  createSession,
  firstTryScore,
  markServed,
  pickOption,
  servedCount,
  type SessionState,
} from '../lib/quiz';
import {
  buildReceiptElement,
  downloadBlob,
  renderReceiptPng,
} from '../lib/receipt-render';
import {
  RECEIPT_CAUSES,
  REPO_URL,
  SITE_URL,
  type ReceiptData,
} from '../lib/receipt-types';
import { sourceById } from '../lib/sources';
import { loadSession, resetSession, saveSession } from '../lib/storage';
import { applyTypographyToSubtree, bindRussianTypography } from '../lib/typography';
import { renderHowMade } from './how-made';

type Route =
  | { name: 'home' }
  | { name: 'order'; orderId: OrderId }
  | { name: 'final' }
  | { name: 'how' };

function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'how') return { name: 'how' };
  if (h === 'final') return { name: 'final' };
  const m = /^order\/([1-4])$/.exec(h);
  if (m) return { name: 'order', orderId: Number(m[1]) as OrderId };
  return { name: 'home' };
}

function setRoute(route: Route): void {
  if (route.name === 'order') {
    location.hash = `#/order/${route.orderId}`;
    return;
  }
  const map = { home: '#/', final: '#/final', how: '#/how' } as const;
  location.hash = map[route.name];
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

function headerHow(): string {
  return `<a class="how-btn" href="#/how">${bindRussianTypography('Как это сделано')}</a>`;
}

export function mountApp(app: HTMLElement, toastRoot: HTMLElement): void {
  let state = loadSession();
  if (state.schemaVersion !== 3) state = createSession();

  const host = document.createElement('div');
  host.className = 'receipt-host';
  host.id = 'receipt-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);

  const storyExpanded = new Set<OrderId>();

  function persist(): void {
    saveSession(state);
  }

  function render(): void {
    const route = parseRoute(location.hash);
    if (route.name === 'how') {
      app.innerHTML = `<div class="how-wrap">${renderHowMade()}</div>`;
      applyTypographyToSubtree(app);
      return;
    }

    app.innerHTML = stageShellHtml();
    const root = app.querySelector<HTMLElement>('[data-stage-root]')!;
    const ui = app.querySelector<HTMLElement>('[data-stage-ui]')!;

    if (!state.entered) {
      ui.innerHTML = renderEntrance();
      applyStageVisual(root, 'entrance');
      bindEntrance(root);
      applyTypographyToSubtree(ui);
      return;
    }

    if (route.name === 'home') {
      ui.innerHTML = renderHome();
      applyStageVisual(root, 'story');
      bindChrome();
    } else if (route.name === 'order') {
      ui.innerHTML = renderOrder(route.orderId);
      applyStageVisual(root, state.progress[route.orderId].stage);
      bindOrder(route.orderId, root);
      bindChrome();
    } else {
      ui.innerHTML = renderFinal();
      applyStageVisual(root, state.billPlayed ? 'bill' : 'final');
      bindFinal(root);
      bindChrome();
    }

    applyTypographyToSubtree(ui);
  }

  function bindChrome(): void {
    app.querySelector('#btn-reset')?.addEventListener('click', () => {
      state = resetSession();
      setRoute({ name: 'home' });
      render();
    });
  }

  function renderEntrance(): string {
    return `
      <header class="top">
        <div class="brand">Ботобар</div>
        ${headerHow()}
      </header>
      <div class="col col--entrance">
        <p class="who">${bindRussianTypography('Бармен · Ефим')}</p>
        <p class="story">${bindRussianTypography('Бармен расскажет 4 истории. Угадаешь, что сломалось?')}</p>
        <button type="button" class="btn big" id="btn-enter">${bindRussianTypography('Войти')}</button>
      </div>`;
  }

  function bindEntrance(root: HTMLElement): void {
    app.querySelector('#btn-enter')?.addEventListener('click', () => {
      playEntranceTransition(root, () => {
        state = { ...state, entered: true };
        persist();
        render();
      });
    });
  }

  function renderHome(): string {
    const dots = [1, 2, 3, 4]
      .map(
        (id) =>
          `<i class="${state.progress[id as OrderId].solved ? 'on' : ''}" aria-hidden="true"></i>`,
      )
      .join('');
    const cards = SCENARIO.orders
      .map((o) => {
        const done = state.progress[o.id].solved;
        return `<button type="button" class="order-pill" data-go-order="${o.id}" ${done ? 'disabled' : ''}>
          <span class="order-pill__n">Заказ ${o.id}</span>
          <span class="order-pill__t">${bindRussianTypography(o.title)}</span>
          ${done ? `<span class="badge">${bindRussianTypography('готово')}</span>` : ''}
        </button>`;
      })
      .join('');

    return `
      <header class="top">
        <div class="brand">Ботобар</div>
        <div class="prog"><span>${servedCount(state)} / 4</span><span class="dots">${dots}</span></div>
        ${headerHow()}
      </header>
      <div class="col">
        <p class="who">${bindRussianTypography('Бармен · Ефим')}</p>
        <p class="story">${bindRussianTypography('AI-бармен смешивает бота за 10 секунд. Вопрос — кто проверит состав? Я расскажу, что увидел гость. Ты угадаешь причину.')}</p>
        <p class="small">${bindRussianTypography('Бармен на экране — сценарий. Живого чата нет.')}</p>
        <div class="order-list">${cards}</div>
        ${allSolved(state) ? `<button type="button" class="btn" id="btn-to-final">${bindRussianTypography('К чеку')}</button>` : ''}
        <button type="button" class="btn ghost" id="btn-reset">${bindRussianTypography('Начать смену заново')}</button>
      </div>`;
  }

  function renderOrder(orderId: OrderId): string {
    const order = getOrder(orderId);
    const p = state.progress[orderId];
    const src = p.solved ? sourceById(order.sourceId) : null;
    const expanded = storyExpanded.has(orderId);
    // Desktop ≥1024: full story. Narrower: clamp to 3 lines + «читать дальше».
    const narrow = window.matchMedia('(max-width: 1023px)').matches;
    const clampStory = narrow && !expanded;
    const clamp = clampStory ? ' is-clamped' : '';

    const opts = order.options
      .map((opt) => {
        const tried = p.triedWrongIds.includes(opt.id);
        let cls = 'opt';
        if (p.solved && opt.correct) cls += ' right';
        else if (tried) cls += ' wrong';
        else if (p.solved) cls += ' dim';
        return `<button type="button" class="${cls}" data-opt="${opt.id}" ${p.solved ? 'disabled' : ''}>
          <span>${bindRussianTypography(opt.label)}</span>
        </button>`;
      })
      .join('');

    const bubbleParts: string[] = [];
    if (!p.solved && p.lastReply) {
      bubbleParts.push(
        `<p class="bubble__reply">${bindRussianTypography(p.lastReply)}</p>`,
      );
    }
    if (!p.solved && p.hintOpened) {
      bubbleParts.push(
        `<p class="bubble__hint"><span class="bubble__hint-label">${bindRussianTypography('Подсказка')}</span>${bindRussianTypography(order.hint)}</p>`,
      );
    }
    if (p.solved) {
      bubbleParts.push(
        `<p class="bubble__reply">${bindRussianTypography(order.correctExplanation)}</p>`,
      );
      bubbleParts.push(
        `<a class="btn ghost" href="${src!.url}" target="_blank" rel="noopener noreferrer">${bindRussianTypography('Посмотреть в коде ↗')}</a>`,
      );
      bubbleParts.push(
        `<button type="button" class="btn" id="btn-next">${bindRussianTypography(allSolved(state) ? 'К финалу' : 'Следующий заказ')}</button>`,
      );
    }

    return `
      <header class="top">
        <a class="brand" href="#/">Ботобар</a>
        <div class="prog"><span>${bindRussianTypography(`Заказ ${orderId}`)}</span></div>
        ${headerHow()}
      </header>
      <div class="col">
        <p class="who">${bindRussianTypography('Бармен · Ефим')}</p>
        <p class="story${clamp}" id="story">${bindRussianTypography(order.story)}</p>
        ${
          clampStory
            ? `<button type="button" class="more-link" id="btn-more">${bindRussianTypography('читать дальше')}</button>`
            : ''
        }
        <div class="opts" role="list">${opts}</div>
        ${
          bubbleParts.length
            ? `<div class="bubble" id="bartender-reply" tabindex="-1">${bubbleParts.join('')}</div>`
            : ''
        }
      </div>`;
  }

  function bindOrder(orderId: OrderId, root: HTMLElement): void {
    const order = getOrder(orderId);

    app.querySelector('#btn-more')?.addEventListener('click', () => {
      storyExpanded.add(orderId);
      render();
    });

    app.querySelectorAll<HTMLButtonElement>('[data-opt]').forEach((btn) => {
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
        }
        persist();
        applyStageVisual(root, progress.stage);
        render();
        queueMicrotask(() => {
          const reply = app.querySelector<HTMLElement>('#bartender-reply');
          reply?.focus({ preventScroll: true });
          reply?.scrollIntoView({ block: 'nearest' });
        });
      });
    });

    app.querySelector('#btn-next')?.addEventListener('click', () => {
      if (allSolved(state)) setRoute({ name: 'final' });
      else {
        const next = ([1, 2, 3, 4] as OrderId[]).find((id) => !state.progress[id].solved);
        if (next) setRoute({ name: 'order', orderId: next });
        else setRoute({ name: 'home' });
      }
    });
  }

  function renderFinal(): string {
    const score = firstTryScore(state);
    return `
      <header class="top">
        <a class="brand" href="#/">Ботобар</a>
        <div class="prog"><span>${bindRussianTypography(`${score} из 4`)}</span></div>
        ${headerHow()}
      </header>
      <div class="col">
        <p class="who">${bindRussianTypography('Бармен · Ефим')}</p>
        <p class="story">${bindRussianTypography(SCENARIO.finalLine)}</p>
        ${
          state.billPlayed
            ? `<div class="receipt-dock" id="live-receipt"></div>
               <div class="cta-row">
                 <button type="button" class="btn" id="btn-png">${bindRussianTypography('Сохранить чек (PNG)')}</button>
                 <button type="button" class="btn ghost" id="btn-efim">${bindRussianTypography('Написать Ефиму')}</button>
                 <button type="button" class="btn ghost" id="btn-reset">${bindRussianTypography('Начать смену заново')}</button>
               </div>`
            : `<button type="button" class="btn big" id="btn-bill">${bindRussianTypography(SCENARIO.billButton)}</button>`
        }
      </div>`;
  }

  function bindFinal(root: HTMLElement): void {
    app.querySelector('#btn-bill')?.addEventListener('click', () => {
      applyStageVisual(root, 'bill', {
        playBillClip: true,
        onBillEnded: () => {
          state = { ...state, billPlayed: true };
          persist();
          render();
          queueMicrotask(() => mountLiveReceipt());
        },
      });
    });

    if (state.billPlayed) {
      queueMicrotask(() => mountLiveReceipt());
      app.querySelector('#btn-png')?.addEventListener('click', async () => {
        const data = buildReceiptData(state);
        const result = await renderReceiptPng(data, host);
        downloadBlob(result.blob, result.filename);
        showStatusToast(
          toastRoot,
          `Чек · ${result.widthPx}px · ${(result.bytes / 1024).toFixed(0)} КБ`,
        );
      });
      app.querySelector('#btn-efim')?.addEventListener('click', async () => {
        const text = `Ботобар · ${firstTryScore(state)} из 4\n${SITE_URL}`;
        const copied = await copyTextToClipboard(text);
        if (copied.ok) showStatusToast(toastRoot, 'Текст скопирован');
        window.open('https://t.me/kartuznik', '_blank', 'noopener,noreferrer');
      });
    }
  }

  function mountLiveReceipt(): void {
    const dock = app.querySelector('#live-receipt');
    if (!dock) return;
    const data = buildReceiptData(state);
    const el = document.createElement('div');
    el.className = 'receipt-live-wrap';
    el.append(buildReceiptElement(data));
    dock.replaceChildren(el);
  }

  app.addEventListener('click', (ev) => {
    const t = ev.target;
    if (!(t instanceof Element)) return;
    const go = t.closest<HTMLElement>('[data-go-order]');
    if (go?.dataset.goOrder) {
      setRoute({ name: 'order', orderId: Number(go.dataset.goOrder) as OrderId });
    }
    if (t.closest('#btn-to-final')) setRoute({ name: 'final' });
  });

  window.addEventListener('hashchange', render);
  if (!location.hash) location.hash = '#/';
  persist();
  render();
}

import { ORDERS, REASON_CARDS, getOrder, type OrderId } from '../data/orders';
import { showStatusToast } from '../components/toast';
import { copyTextToClipboard } from '../lib/clipboard';
import {
  allServed,
  canServe,
  createSession,
  extraAttempts,
  isServeBlocked,
  markServed,
  replaceSelected,
  scoreWithoutHint,
  selectIngredient,
  servedCount,
  type SessionState,
} from '../lib/mix';
import {
  downloadBlob,
  renderReceiptPng,
  renderWithCanvas,
} from '../lib/receipt-render';
import {
  REASONS,
  RECONSTRUCTION_NOTE,
  SITE_URL,
  REPO_URL,
  TELEGRAM,
  type ReceiptData,
} from '../lib/receipt-types';
import { loadSession, resetSession, saveSession } from '../lib/storage';
import { applyTypographyToSubtree, bindRussianTypography } from '../lib/typography';
import { renderHowMade } from './how-made';

export type Route =
  | { name: 'start' }
  | { name: 'orders' }
  | { name: 'recipe'; orderId: OrderId }
  | { name: 'closing' }
  | { name: 'how' };

const EASTER_LINE =
  'бармен — скрипт, живой версии нужен сервер и ключ';

function prefersStill(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function servedPauseMs(): number {
  return prefersStill() ? 0 : 180;
}

function parseRoute(hash: string): Route {
  const h = hash.replace(/^#\/?/, '');
  if (h === 'orders') return { name: 'orders' };
  if (h === 'closing') return { name: 'closing' };
  if (h === 'how') return { name: 'how' };
  const m = /^recipe\/([1-4])$/.exec(h);
  if (m) return { name: 'recipe', orderId: Number(m[1]) as OrderId };
  return { name: 'start' };
}

function setRoute(route: Route): void {
  const map: Record<string, string> = {
    start: '#/',
    orders: '#/orders',
    closing: '#/closing',
    how: '#/how',
  };
  if (route.name === 'recipe') {
    location.hash = `#/recipe/${route.orderId}`;
    return;
  }
  location.hash = map[route.name] ?? '#/';
}

function topbar(extra = ''): string {
  return `<header class="topbar">
    <a href="#/" data-nav="home">Ботобар</a>
    <nav class="topbar__nav">
      ${extra}
      <a href="#/how">Как это сделано</a>
    </nav>
  </header>`;
}

function easterCard(open: boolean): string {
  return `<button type="button" class="easter ${open ? 'is-open' : ''}" id="easter-btn" aria-expanded="${open ? 'true' : 'false'}">
    <span class="easter__title">${bindRussianTypography('Позвать живого AI-бармена — в разработке')}</span>
    <span class="easter__body" ${open ? '' : 'hidden'}>${bindRussianTypography(EASTER_LINE)}</span>
  </button>`;
}

function buildReceiptData(state: SessionState): ReceiptData {
  const orderTitlesInVisitorOrder = state.orderOrder.map((id) => getOrder(id).title);
  const caught = state.orderOrder.map((id) => {
    const order = getOrder(id);
    const spoiled = order.ingredients.find((i) => i.spoiled)!;
    const p = state.progress[id];
    return {
      orderId: id,
      orderTitle: order.title,
      ingredientName: spoiled.name,
      attempt: p.caughtAttempt ?? 1,
      withHint: p.withHint,
      caseShort: order.caseCard.broke.slice(0, 120),
      sourceLabel: order.caseCard.sourceLabel,
      reconstructionNote: order.caseCard.reconstructionNote,
    };
  });
  const checklist = state.orderOrder
    .filter((id) => state.progress[id].checklistChecked)
    .map((id) => getOrder(id).caseCard.checklistItem);

  return {
    checkNo: String(state.startedAtMs).slice(-4),
    createdAtMs: Date.now(),
    orderTitlesInVisitorOrder,
    caught,
    caughtWithoutHint: scoreWithoutHint(state),
    extraAttempts: extraAttempts(state),
    reasons: [...REASONS],
    checklist,
    siteUrl: SITE_URL,
    repoUrl: REPO_URL,
    telegram: TELEGRAM,
  };
}

export function mountApp(app: HTMLElement, toastRoot: HTMLElement): void {
  document.body.classList.add('paper-noise');
  let state = loadSession();
  let easterOpen = false;
  let checklistDraft = false;

  const host = document.createElement('div');
  host.className = 'receipt-host';
  host.id = 'receipt-host';
  host.setAttribute('aria-hidden', 'true');
  document.body.append(host);

  function persist(): void {
    saveSession(state);
  }

  function render(): void {
    const route = parseRoute(location.hash);
    if (route.name === 'closing' && !allServed(state)) {
      setRoute({ name: 'orders' });
      return;
    }
    if (route.name === 'how') {
      app.innerHTML = renderHowMade();
      applyTypographyToSubtree(app);
      bindNav();
      return;
    }
    if (route.name === 'start') {
      app.innerHTML = renderStart();
    } else if (route.name === 'orders') {
      app.innerHTML = renderOrders();
    } else if (route.name === 'recipe') {
      checklistDraft = state.progress[route.orderId].checklistChecked;
      app.innerHTML = renderRecipe(route.orderId);
    } else {
      app.innerHTML = renderClosing();
    }
    applyTypographyToSubtree(app);
    bindNav();
    bindScreen(route);
  }

  function bindNav(): void {
    app.querySelectorAll<HTMLElement>('[data-nav]').forEach((el) => {
      el.addEventListener('click', (ev) => {
        const t = ev.currentTarget as HTMLElement;
        if (t.getAttribute('data-nav') === 'home') {
          ev.preventDefault();
          setRoute({ name: 'start' });
        }
      });
    });
  }

  function bindScreen(route: Route): void {
    const easter = app.querySelector<HTMLButtonElement>('#easter-btn');
    if (easter) {
      easter.addEventListener('click', () => {
        easterOpen = !easterOpen;
        render();
        app.querySelector<HTMLElement>('#easter-btn')?.focus();
      });
    }

    if (route.name === 'start') {
      app.querySelector('#btn-open')?.addEventListener('click', () => setRoute({ name: 'orders' }));
    }

    if (route.name === 'orders') {
      app.querySelectorAll<HTMLButtonElement>('[data-order]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const id = Number(btn.dataset.order) as OrderId;
          if (state.progress[id].served) return;
          setRoute({ name: 'recipe', orderId: id });
        });
      });
      app.querySelector('#btn-reset')?.addEventListener('click', () => {
        state = resetSession();
        easterOpen = false;
        setRoute({ name: 'start' });
      });
      if (allServed(state)) {
        app.querySelector('#btn-closing')?.addEventListener('click', () =>
          setRoute({ name: 'closing' }),
        );
      }
    }

    if (route.name === 'recipe') {
      bindRecipe(route.orderId);
    }

    if (route.name === 'closing') {
      bindClosing();
    }
  }

  function bindRecipe(orderId: OrderId): void {
    const order = getOrder(orderId);
    let progress = state.progress[orderId];

    app.querySelectorAll<HTMLButtonElement>('[data-ing]').forEach((btn) => {
      btn.addEventListener('click', () => {
        progress = selectIngredient(progress, btn.dataset.ing!);
        state = {
          ...state,
          progress: { ...state.progress, [orderId]: progress },
        };
        persist();
        render();
      });
    });

    app.querySelector('#btn-replace')?.addEventListener('click', () => {
      const result = replaceSelected(order, progress);
      progress = result.progress;
      state = {
        ...state,
        progress: { ...state.progress, [orderId]: progress },
      };
      persist();
      render();
      if (result.outcome === 'correct') {
        const caseEl = app.querySelector<HTMLElement>('#case-card');
        caseEl?.focus();
        caseEl?.scrollIntoView({ behavior: prefersStill() ? 'auto' : 'smooth', block: 'nearest' });
      }
    });

    app.querySelector<HTMLInputElement>('#checklist')?.addEventListener('change', (ev) => {
      checklistDraft = (ev.target as HTMLInputElement).checked;
    });

    app.querySelector('#btn-serve')?.addEventListener('click', async () => {
      if (!canServe(progress)) return;
      state = {
        ...state,
        progress: { ...state.progress, [orderId]: progress },
      };
      state = markServed(state, orderId, checklistDraft);
      persist();
      render();
      await new Promise((r) => setTimeout(r, servedPauseMs()));
      if (allServed(state)) setRoute({ name: 'closing' });
      else setRoute({ name: 'orders' });
    });
  }

  function bindClosing(): void {
    app.querySelector('#btn-png')?.addEventListener('click', async () => {
      try {
        const data = buildReceiptData(state);
        const result = await renderReceiptPng(data, host);
        downloadBlob(result.blob, result.filename);
        showStatusToast(toastRoot, `Чек сохранён · ${(result.bytes / 1024).toFixed(0)} КБ`);
      } catch (err) {
        console.error(err);
        showStatusToast(toastRoot, 'Не удалось сохранить PNG');
      }
    });

    app.querySelector('#btn-share')?.addEventListener('click', async () => {
      const data = buildReceiptData(state);
      let result;
      try {
        result = await renderReceiptPng(data, host);
      } catch {
        const blob = await renderWithCanvas(data);
        result = { blob, filename: 'botobar-check.png', bytes: blob.size, renderer: 'canvas' as const };
      }
      const file = new File([result.blob], result.filename, { type: 'image/png' });
      const nav = navigator as Navigator & {
        share?: (data: ShareData) => Promise<void>;
        canShare?: (data: ShareData) => boolean;
      };
      if (nav.share && (!nav.canShare || nav.canShare({ files: [file] }))) {
        try {
          await nav.share({ files: [file], title: 'Ботобар · чек' });
          return;
        } catch {
          // fall through to download
        }
      }
      downloadBlob(result.blob, result.filename);
      showStatusToast(toastRoot, 'Скачать PNG (share недоступен)');
    });

    app.querySelector('#btn-efim')?.addEventListener('click', async () => {
      const score = `поймано без подсказки ${scoreWithoutHint(state)} из 4`;
      const text = `Ботобар · ${score}\n${SITE_URL}`;
      const copied = await copyTextToClipboard(text);
      if (copied.ok) showStatusToast(toastRoot, 'Текст скопирован');
      window.open('https://t.me/kartuznik', '_blank', 'noopener,noreferrer');
    });

    app.querySelector('#btn-reset-end')?.addEventListener('click', () => {
      state = resetSession();
      setRoute({ name: 'start' });
    });
  }

  function renderStart(): string {
    return `<div class="shell">
      ${topbar()}
      <p class="hero-kicker">[00] Барная карта</p>
      <h1 class="hero-title">${bindRussianTypography('AI-бармен смешивает бота за 10 секунд.')}</h1>
      <p class="hero-sub">${bindRussianTypography('Вопрос — кто проверит состав?')}</p>
      <p class="meta-line">${bindRussianTypography('Бармен — скрипт; случаи — реконструкция реальных. 4 заказа.')}</p>
      <div class="cta-row">
        <button type="button" class="btn" id="btn-open">${bindRussianTypography('Открыть бар')}</button>
        <span class="meta-line">${bindRussianTypography(`${servedCount(state)} из 4 подано`)}</span>
      </div>
      ${easterCard(easterOpen)}
    </div>`;
  }

  function renderOrders(): string {
    const cards = ORDERS.map((o) => {
      const p = state.progress[o.id];
      const stamp = p.served
        ? '<span class="stamp stamp--sm">ПОДАНО</span>'
        : '';
      return `<button type="button" class="order-card ${p.served ? 'is-done' : ''}" data-order="${o.id}" ${p.served ? 'disabled' : ''}>
        <span class="order-card__id">Заказ ${o.id}</span>
        <span class="order-card__title">${bindRussianTypography(o.title)}</span>
        <span class="order-card__blurb">${bindRussianTypography(o.menuBlurb)}</span>
        ${stamp}
      </button>`;
    }).join('');

    return `<div class="shell">
      ${topbar(`<span>${servedCount(state)} / 4</span>`)}
      <h1 class="page-title">${bindRussianTypography('Заказы гостей')}</h1>
      <p class="lede">${bindRussianTypography('Порядок свободный. Пока в миксе есть испорченный ингредиент — подать нельзя.')}</p>
      <div class="order-grid">${cards}</div>
      <div class="cta-row">
        ${allServed(state) ? `<button type="button" class="btn" id="btn-closing">${bindRussianTypography('Закрытие смены')}</button>` : ''}
        <button type="button" class="btn btn--ghost" id="btn-reset">${bindRussianTypography('Начать смену заново')}</button>
      </div>
    </div>`;
  }

  function renderRecipe(orderId: OrderId): string {
    const order = getOrder(orderId);
    const p = state.progress[orderId];
    const blocked = isServeBlocked(p);

    const ings = order.ingredients.map((ing) => {
      const selected = p.selectedIngredientId === ing.id;
      const replaced = p.spoiledReplaced && ing.spoiled;
      const name = replaced ? ing.freshReplacement : ing.name;
      return `<button type="button" class="ing ${selected ? 'is-selected' : ''} ${replaced ? 'is-spoiled' : ''}" data-ing="${ing.id}" ${p.spoiledReplaced ? 'disabled' : ''}>
        <span class="ing__name">${bindRussianTypography(name)}</span>
        <span class="ing__blurb">${bindRussianTypography(replaced ? 'заменён на свежий' : ing.blurb)}</span>
        ${replaced ? '<span class="stamp stamp--sm">ИСПОРЧЕНО</span>' : ''}
      </button>`;
    }).join('');

    const caseHtml = p.spoiledReplaced
      ? `<section class="case" id="case-card" tabindex="-1">
          <p class="hero-kicker">${bindRussianTypography('Случай найден')}</p>
          <h2>${bindRussianTypography(order.caseCard.broke)}</h2>
          ${order.caseCard.reconstructionNote ? `<p class="recon">${bindRussianTypography(order.caseCard.reconstructionNote)}</p>` : ''}
          ${order.id === 3 && !order.caseCard.reconstructionNote ? `<p class="recon">${bindRussianTypography(RECONSTRUCTION_NOTE)}</p>` : ''}
          <ol class="case__list">
            <li><strong>${bindRussianTypography('Что увидел бы гость.')}</strong> ${bindRussianTypography(order.caseCard.guestWouldSee)}</li>
            <li><strong>${bindRussianTypography('Кто и как поймал.')}</strong> ${bindRussianTypography(order.caseCard.whoCaught)}</li>
            <li><strong>${bindRussianTypography('Правило / проверка.')}</strong> ${bindRussianTypography(order.caseCard.rule)}</li>
          </ol>
          ${order.caseCard.rolesNote ? `<p class="roles">${bindRussianTypography(order.caseCard.rolesNote)}</p>` : ''}
          <p><a href="${order.caseCard.sourceUrl}" target="_blank" rel="noopener noreferrer">${bindRussianTypography(order.caseCard.sourceLabel)}</a></p>
          <label class="check">
            <input type="checkbox" id="checklist" ${checklistDraft ? 'checked' : ''} />
            <span>${bindRussianTypography('добавить в мой чек-лист')}: ${bindRussianTypography(order.caseCard.checklistItem)}</span>
          </label>
          <details class="tech">
            <summary>Для техлида</summary>
            ${order.caseCard.techLeadHtml}
          </details>
          ${reasonUnlock(order.reasonId, orderId)}
        </section>`
      : '';

    return `<div class="shell recipe-shell">
      ${topbar(`<a href="#/orders">← Заказы</a>`)}
      <div class="recipe-layout">
        <div>
          <p class="hero-kicker">${bindRussianTypography(`Рецепт-карта · заказ ${order.id}`)}</p>
          <h1 class="page-title">${bindRussianTypography(order.title)}</h1>
          <p class="guest-order"><strong>${bindRussianTypography('Заказ гостя.')}</strong> ${bindRussianTypography(order.guestOrder)}</p>
          <div class="mix" role="list">${ings}</div>
          <p class="fresh-msg" ${p.lastFreshMessage ? '' : 'hidden'}>${bindRussianTypography(p.lastFreshMessage ?? '')}</p>
          ${p.hintOpened ? `<p class="hint">${bindRussianTypography('Подсказка бармена:')} ${bindRussianTypography(order.bartenderHint)}</p>` : ''}
          <div class="cta-row sticky-serve">
            <button type="button" class="btn btn--ghost" id="btn-replace" ${p.spoiledReplaced || !p.selectedIngredientId ? 'disabled' : ''}>${bindRussianTypography('Заменить')}</button>
            <button type="button" class="btn" id="btn-serve" ${blocked ? 'disabled' : ''}>${bindRussianTypography('Подать гостю')}</button>
            ${blocked ? `<span class="stamp stamp--sm">BLOCKED</span><span class="meta-line">${bindRussianTypography('в миксе есть испорченный ингредиент')}</span>` : ''}
          </div>
        </div>
        ${caseHtml}
      </div>
    </div>`;
  }

  function reasonUnlock(reasonId: 1 | 2 | 3, orderId: OrderId): string {
    const card = REASON_CARDS.find((r) => r.id === reasonId)!;
    if (reasonId === 3) {
      const figures =
        'figures' in card
          ? card.figures.join('; ')
          : orderId === 3
            ? 'окно свежести 2 дня'
            : '1 тест закрепляет 2 адреса';
      // Always show both figures on reason 3 card for guard
      const both = 'окно свежести 2 дня';
      const both2 = '1 тест закрепляет 2 адреса';
      return `<aside class="reason-card" data-reason="${reasonId}">
        <p class="hero-kicker">${bindRussianTypography(`Причина №${reasonId}`)}</p>
        <h3>${bindRussianTypography(card.title)}</h3>
        <p class="reason-card__fig">${bindRussianTypography(both)}</p>
        <p class="reason-card__fig">${bindRussianTypography(both2)}</p>
        <p class="visually-hidden">${bindRussianTypography(figures)}</p>
      </aside>`;
    }
    const fig = 'figure' in card ? card.figure : '';
    return `<aside class="reason-card" data-reason="${reasonId}">
      <p class="hero-kicker">${bindRussianTypography(`Причина №${reasonId}`)}</p>
      <h3>${bindRussianTypography(card.title)}</h3>
      <p class="reason-card__fig">${bindRussianTypography(fig)}</p>
    </aside>`;
  }

  function renderClosing(): string {
    const score = scoreWithoutHint(state);
    const reasons = REASON_CARDS.map((r) => {
      if (r.id === 3) {
        return `<article class="reason-card" data-reason="3">
          <p class="hero-kicker">Причина №3</p>
          <h3>${bindRussianTypography(r.title)}</h3>
          <p class="reason-card__fig">${bindRussianTypography('окно свежести 2 дня')}</p>
          <p class="reason-card__fig">${bindRussianTypography('1 тест закрепляет 2 адреса')}</p>
        </article>`;
      }
      return `<article class="reason-card" data-reason="${r.id}">
        <p class="hero-kicker">Причина №${r.id}</p>
        <h3>${bindRussianTypography(r.title)}</h3>
        <p class="reason-card__fig">${bindRussianTypography(r.figure)}</p>
      </article>`;
    }).join('');

    const checklist = state.orderOrder
      .filter((id) => state.progress[id].checklistChecked)
      .map((id) => `<li>${bindRussianTypography(getOrder(id).caseCard.checklistItem)}</li>`)
      .join('');

    return `<div class="shell">
      ${topbar()}
      <p class="hero-kicker">${bindRussianTypography('Закрытие смены')}</p>
      <h1 class="page-title">${bindRussianTypography(`Поймано без подсказки ${score} из 4`)}</h1>
      <p class="lede">${bindRussianTypography(`Лишних попыток: ${extraAttempts(state)}. Бармен — скрипт.`)}</p>
      <div class="reason-grid">${reasons}</div>
      <section class="trial-panel">
        <h2>${bindRussianTypography('Как я проверю вашу задачу')}</h2>
        <ul>${checklist || `<li>${bindRussianTypography('Пункты не отмечены')}</li>`}</ul>
      </section>
      <div class="cta-row">
        <button type="button" class="btn" id="btn-png">${bindRussianTypography('Сохранить чек (PNG)')}</button>
        <button type="button" class="btn btn--ghost" id="btn-share">${bindRussianTypography('Поделиться чеком')}</button>
        <button type="button" class="btn btn--ghost" id="btn-efim">${bindRussianTypography('Написать Ефиму')}</button>
        <button type="button" class="btn btn--ghost" id="btn-reset-end">${bindRussianTypography('Начать смену заново')}</button>
      </div>
      ${easterCard(easterOpen)}
      <p class="recon" style="margin-top:24px">${bindRussianTypography(RECONSTRUCTION_NOTE)}</p>
    </div>`;
  }

  window.addEventListener('hashchange', render);
  if (!location.hash) location.hash = '#/';
  // Ensure initial session object exists even on first paint
  if (!state.schemaVersion) state = createSession();
  persist();
  render();
}

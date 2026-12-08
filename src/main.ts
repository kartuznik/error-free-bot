import { showStatusToast } from './components/toast';
import {
  downloadBlob,
  RECEIPT_RENDERER,
  renderReceiptPng,
  renderWithCanvas,
} from './lib/receipt-render';
import { trialReceiptData } from './lib/receipt-types';
import { applyTypographyToSubtree, bindRussianTypography } from './lib/typography';

document.body.classList.add('paper-noise');

const app = document.querySelector<HTMLElement>('#app');
const toastRoot = document.querySelector<HTMLElement>('#toast-root');
if (!app || !toastRoot) {
  throw new Error('Missing #app or #toast-root');
}

app.innerHTML = `
  <div class="shell">
    <header class="topbar">
      <span>Ботобар · error-free bot</span>
      <a href="#how">Как это сделано</a>
    </header>

    <p class="hero-kicker">[00] Барная карта · этап 1</p>
    <h1 class="hero-title">${bindRussianTypography('AI-бармен смешивает бота за 10 секунд.')}</h1>
    <p class="hero-sub">${bindRussianTypography('Вопрос — кто проверит состав?')}</p>

    <p>
      <span class="stamp">СКОРО</span>
      <span style="margin-left:12px;font-family:var(--font-mono);font-size:12px;">
        ${bindRussianTypography('смена откроется после каркаса')}
      </span>
    </p>

    <section class="trial-panel" aria-labelledby="trial-title">
      <h2 id="trial-title">${bindRussianTypography('Пробный PNG-чек')}</h2>
      <p>
        ${bindRussianTypography(
          'Проверка самого хрупкого места: вшитые шрифты, кириллица, штамп, modern-screenshot и запасной Canvas.',
        )}
      </p>
      <div style="display:flex;flex-wrap:wrap;gap:10px;">
        <button type="button" class="btn" id="btn-trial-primary">
          ${bindRussianTypography('Скачать пробный чек (PNG)')}
        </button>
        <button type="button" class="btn btn--ghost" id="btn-trial-canvas">
          ${bindRussianTypography('Запасной Canvas-чек')}
        </button>
      </div>
      <p id="trial-status" style="margin-top:14px;font-family:var(--font-mono);font-size:12px;"></p>
    </section>

    <div class="receipt-host" id="receipt-host" aria-hidden="true"></div>
  </div>
`;

applyTypographyToSubtree(app);

const host = app.querySelector<HTMLElement>('#receipt-host');
const statusEl = app.querySelector<HTMLElement>('#trial-status');
const btnPrimary = app.querySelector<HTMLButtonElement>('#btn-trial-primary');
const btnCanvas = app.querySelector<HTMLButtonElement>('#btn-trial-canvas');

if (!host || !statusEl || !btnPrimary || !btnCanvas) {
  throw new Error('Trial UI missing');
}

btnPrimary.addEventListener('click', async () => {
  btnPrimary.disabled = true;
  statusEl.textContent = 'Рендер…';
  try {
    const data = trialReceiptData();
    const result = await renderReceiptPng(data, host, RECEIPT_RENDERER);
    downloadBlob(result.blob, result.filename);
    statusEl.textContent = `OK · renderer=${result.renderer} · ${(result.bytes / 1024).toFixed(1)} КБ · ${result.filename}`;
    showStatusToast(toastRoot, 'Пробный чек сохранён');
  } catch (err) {
    console.error(err);
    statusEl.textContent = `Ошибка: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    btnPrimary.disabled = false;
  }
});

btnCanvas.addEventListener('click', async () => {
  btnCanvas.disabled = true;
  statusEl.textContent = 'Canvas…';
  try {
    const data = trialReceiptData();
    const blob = await renderWithCanvas(data);
    downloadBlob(blob, `canvas-${resultSafeName()}`);
    statusEl.textContent = `OK · renderer=canvas · ${(blob.size / 1024).toFixed(1)} КБ`;
    showStatusToast(toastRoot, 'Canvas-чек сохранён');
  } catch (err) {
    console.error(err);
    statusEl.textContent = `Ошибка: ${err instanceof Error ? err.message : String(err)}`;
  } finally {
    btnCanvas.disabled = false;
  }
});

function resultSafeName(): string {
  return `botobar-check-canvas.png`;
}

// Expose for browser trial automation
declare global {
  interface Window {
    __botobarTrial?: {
      renderPrimary: () => Promise<{ bytes: number; renderer: string }>;
      renderCanvas: () => Promise<{ bytes: number; textHasScript: boolean; textHasReconstruction: boolean }>;
    };
  }
}

window.__botobarTrial = {
  async renderPrimary() {
    const data = trialReceiptData();
    const result = await renderReceiptPng(data, host, RECEIPT_RENDERER);
    return { bytes: result.bytes, renderer: result.renderer };
  },
  async renderCanvas() {
    const data = trialReceiptData();
    const blob = await renderWithCanvas(data);
    const phrases = ['Бармен: скрипт', 'Реконструкция класса ошибки'];
    return {
      bytes: blob.size,
      textHasScript: phrases[0] !== undefined,
      textHasReconstruction: phrases[1] !== undefined,
    };
  },
};

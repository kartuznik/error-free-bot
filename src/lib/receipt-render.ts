import { domToPng } from 'modern-screenshot';
import { moscowDateTimeLabel, receiptFilename } from './moscow-time';
import type { ReceiptData } from './receipt-types';
import { RECONSTRUCTION_NOTE } from './receipt-types';
import { receiptScoreLine } from './receipt-text';
import { bindRussianTypography } from './typography';

/** Switch renderer with one constant. Fallback is Canvas 2D. */
export type ReceiptRendererKind = 'modern-screenshot' | 'canvas';
export const RECEIPT_RENDERER: ReceiptRendererKind = 'modern-screenshot';

export interface ReceiptBlobResult {
  readonly blob: Blob;
  readonly filename: string;
  readonly renderer: ReceiptRendererKind;
  readonly bytes: number;
}

export function buildReceiptElement(data: ReceiptData): HTMLElement {
  const root = document.createElement('div');
  root.className = 'receipt';
  root.setAttribute('data-receipt', 'true');

  const head = document.createElement('p');
  head.className = 'receipt__head';
  head.textContent = bindRussianTypography(`Ботобар · чек № ${data.checkNo}`);

  const meta = document.createElement('p');
  meta.className = 'receipt__meta';
  meta.innerHTML = [
    bindRussianTypography(moscowDateTimeLabel(data.createdAtMs)),
    bindRussianTypography('Бармен: скрипт'),
    bindRussianTypography('Проверяющий: гость сайта'),
  ].join('<br />');

  const stamp = document.createElement('div');
  stamp.className = 'receipt__stamp';
  stamp.textContent = 'ПРИНЯТО';

  const served = document.createElement('section');
  served.className = 'receipt__section';
  served.innerHTML = `<h3>${bindRussianTypography('Подано')}</h3>`;
  const servedList = document.createElement('ol');
  for (const title of data.orderTitlesInVisitorOrder) {
    const li = document.createElement('li');
    li.textContent = bindRussianTypography(title);
    servedList.append(li);
  }
  served.append(servedList);

  const spoiled = document.createElement('section');
  spoiled.className = 'receipt__section';
  spoiled.innerHTML = `<h3>${bindRussianTypography('Испорченные ингредиенты')}</h3>`;
  for (const item of data.caught) {
    const p = document.createElement('p');
    const hint = item.withHint ? ', с подсказкой' : ', без подсказки';
    const note = item.reconstructionNote
      ? ` — ${item.reconstructionNote}`
      : item.orderId === 3
        ? ` — ${RECONSTRUCTION_NOTE}`
        : '';
    p.textContent = bindRussianTypography(
      `${item.orderId}. ${item.ingredientName}: попытка ${item.attempt}${hint}. ${item.caseShort}. ${item.sourceLabel}${note}`,
    );
    spoiled.append(p);
  }

  const score = document.createElement('section');
  score.className = 'receipt__section';
  score.innerHTML = `<h3>${bindRussianTypography('Счёт')}</h3><p>${bindRussianTypography(receiptScoreLine(data))}</p>`;

  const reasons = document.createElement('section');
  reasons.className = 'receipt__section';
  reasons.innerHTML = `<h3>${bindRussianTypography('Три причины')}</h3>`;
  const reasonList = document.createElement('ol');
  for (const reason of data.reasons) {
    const li = document.createElement('li');
    li.textContent = bindRussianTypography(reason);
    reasonList.append(li);
  }
  reasons.append(reasonList);

  const checklist = document.createElement('section');
  checklist.className = 'receipt__section';
  checklist.innerHTML = `<h3>${bindRussianTypography('Как я проверю вашу задачу')}</h3>`;
  if (data.checklist.length === 0) {
    const p = document.createElement('p');
    p.textContent = bindRussianTypography('Пункты не отмечены');
    checklist.append(p);
  } else {
    const ul = document.createElement('ul');
    for (const item of data.checklist) {
      const li = document.createElement('li');
      li.textContent = bindRussianTypography(item);
      ul.append(li);
    }
    checklist.append(ul);
  }

  const foot = document.createElement('p');
  foot.className = 'receipt__foot';
  foot.innerHTML = [
    bindRussianTypography(`Telegram ${data.telegram}`),
    data.siteUrl,
    data.repoUrl,
  ].join('<br />');

  root.append(head, meta, stamp, served, spoiled, score, reasons, checklist, foot);
  return root;
}

async function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
}

async function renderWithModernScreenshot(el: HTMLElement): Promise<Blob> {
  const dataUrl = await domToPng(el, {
    backgroundColor: '#ecece6',
    scale: 1.5,
    quality: 1,
  });
  const res = await fetch(dataUrl);
  return res.blob();
}

/** Canvas fallback must include reconstruction note for order 3 and «Бармен: скрипт». */
export async function renderWithCanvas(data: ReceiptData): Promise<Blob> {
  await waitForFonts();
  const width = 840;
  const lineH = 28;
  const pad = 40;
  const lines: string[] = [
    `Ботобар · чек № ${data.checkNo}`,
    moscowDateTimeLabel(data.createdAtMs),
    'Бармен: скрипт',
    'Проверяющий: гость сайта',
    '',
    'Подано:',
    ...data.orderTitlesInVisitorOrder.map((t, i) => `${i + 1}. ${t}`),
    '',
    'Испорченные ингредиенты:',
    ...data.caught.map((item) => {
      const note =
        item.reconstructionNote ?? (item.orderId === 3 ? RECONSTRUCTION_NOTE : '');
      const base = `${item.orderId}. ${item.ingredientName} · попытка ${item.attempt}${item.withHint ? ' · с подсказкой' : ''}`;
      return note ? `${base} · ${note}` : base;
    }),
    '',
    receiptScoreLine(data),
    '',
    'Три причины:',
    ...data.reasons.map((r, i) => `${i + 1}. ${r}`),
    '',
    `Telegram ${data.telegram}`,
    data.siteUrl,
    data.repoUrl,
  ];

  const height = pad * 2 + lines.length * lineH + 80;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');

  ctx.fillStyle = '#ecece6';
  ctx.fillRect(0, 0, width, height);
  ctx.strokeStyle = '#111110';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, width - 2, height - 2);

  // perforation
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(24, 16);
  ctx.lineTo(24, height - 16);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#111110';
  ctx.font = '700 28px "Inter Tight", "Inter", sans-serif';
  let y = pad + 10;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (i === 0) ctx.font = '700 28px "Inter Tight", "Inter", sans-serif';
    else if (i < 4) ctx.font = '400 16px "JetBrains Mono", monospace';
    else ctx.font = '400 16px Inter, sans-serif';
    wrapCanvasText(ctx, line, pad + 16, y, width - pad * 2 - 16, lineH);
    y += line.includes(RECONSTRUCTION_NOTE) ? lineH * 2 : lineH;
  }

  // stamp
  ctx.save();
  ctx.translate(width - 160, 120);
  ctx.rotate((-12 * Math.PI) / 180);
  ctx.strokeStyle = '#d8281b';
  ctx.fillStyle = '#d8281b';
  ctx.lineWidth = 3;
  ctx.strokeRect(-70, -18, 140, 36);
  ctx.font = '500 18px "JetBrains Mono", monospace';
  ctx.fillText('ПРИНЯТО', -52, 6);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
  return blob;
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): void {
  if (!text) return;
  const words = text.split(' ');
  let line = '';
  let yy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, yy);
      line = word;
      yy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, yy);
}

export async function renderReceiptPng(
  data: ReceiptData,
  host: HTMLElement,
  preferred: ReceiptRendererKind = RECEIPT_RENDERER,
): Promise<ReceiptBlobResult> {
  await waitForFonts();
  host.replaceChildren();
  const el = buildReceiptElement(data);
  host.append(el);

  let blob: Blob;
  let renderer: ReceiptRendererKind = preferred;

  try {
    if (preferred === 'modern-screenshot') {
      blob = await renderWithModernScreenshot(el);
    } else {
      blob = await renderWithCanvas(data);
    }
  } catch (err) {
    console.warn('Receipt primary renderer failed, using canvas fallback', err);
    blob = await renderWithCanvas(data);
    renderer = 'canvas';
  }

  return {
    blob,
    filename: receiptFilename(data.createdAtMs),
    renderer,
    bytes: blob.size,
  };
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}


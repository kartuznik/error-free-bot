import { domToPng } from 'modern-screenshot';
import { moscowDateTimeLabel, receiptFilename } from './moscow-time';
import type { ReceiptData } from './receipt-types';
import { RECONSTRUCTION_NOTE } from './receipt-types';
import { receiptScoreLine } from './receipt-text';
import { bindRussianTypography } from './typography';

/** Switch renderer with one constant. Fallback is Canvas 2D. */
export type ReceiptRendererKind = 'modern-screenshot' | 'canvas';
export const RECEIPT_RENDERER: ReceiptRendererKind = 'modern-screenshot';

/** Keep pixel width; compress via palette quantization (UPNG), not by shrinking layout. */
export const RECEIPT_RENDER_SCALE = 1.5;
export const RECEIPT_MAX_BYTES = 150 * 1024;

export interface ReceiptBlobResult {
  readonly blob: Blob;
  readonly filename: string;
  readonly renderer: ReceiptRendererKind;
  readonly bytes: number;
  readonly widthPx: number;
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
  spoiled.innerHTML = `<h3>${bindRussianTypography('Поймано')}</h3>`;
  for (const item of data.caught) {
    const p = document.createElement('p');
    const tryLabel = item.firstTry ? 'с первого раза' : 'не с первого раза';
    const note = item.reconstructionNote
      ? ` — ${item.reconstructionNote}`
      : item.orderId === 3
        ? ` — ${RECONSTRUCTION_NOTE}`
        : '';
    p.textContent = bindRussianTypography(
      `${item.orderId}. ${item.answerLabel} (${tryLabel}). ${item.caseShort}. ${item.sourceLabel}${note}`,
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

  const foot = document.createElement('p');
  foot.className = 'receipt__foot';
  foot.innerHTML = [
    bindRussianTypography(`Telegram ${data.telegram}`),
    data.siteUrl,
    data.repoUrl,
  ].join('<br />');

  root.append(head, meta, stamp, served, spoiled, score, reasons, foot);
  return root;
}

async function waitForFonts(): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }
}

/** Keep for unit tests / fallback pre-pass; real size win is palette encode below. */
export function posterizeImageData(image: ImageData, bits = 4): void {
  const shift = 8 - bits;
  const mask = 0xff << shift;
  const data = image.data;
  for (let i = 0; i < data.length; i += 4) {
    data[i] = (data[i]! & mask) | (data[i]! >> bits);
    data[i + 1] = (data[i + 1]! & mask) | (data[i + 1]! >> bits);
    data[i + 2] = (data[i + 2]! & mask) | (data[i + 2]! >> bits);
  }
}

/**
 * Compress PNG without shrinking pixel width: quantize to a palette via UPNG.
 * Tries fewer colors until ≤ RECEIPT_MAX_BYTES (floor 32).
 */
export async function compressPngBlob(
  blob: Blob,
  colors = 128,
): Promise<{ blob: Blob; widthPx: number }> {
  // Lazy: UPNG+pako only when saving PNG — not on first screen.
  const UPNG = (await import('upng-js')).default;
  const url = URL.createObjectURL(blob);
  try {
    const img = await loadImage(url);
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Canvas 2D unavailable');
    ctx.drawImage(img, 0, 0);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const rgba = image.data.buffer.slice(
      image.data.byteOffset,
      image.data.byteOffset + image.data.byteLength,
    );

    let cnum = colors;
    let encoded = UPNG.encode([rgba], canvas.width, canvas.height, cnum);
    while (encoded.byteLength > RECEIPT_MAX_BYTES && cnum > 32) {
      cnum = Math.max(32, Math.floor(cnum / 2));
      encoded = UPNG.encode([rgba], canvas.width, canvas.height, cnum);
    }
    if (encoded.byteLength > RECEIPT_MAX_BYTES) {
      throw new Error(
        `Receipt PNG ${encoded.byteLength} bytes exceeds ${RECEIPT_MAX_BYTES} after palette (${cnum} colors, ${canvas.width}px)`,
      );
    }
    return {
      blob: new Blob([encoded], { type: 'image/png' }),
      widthPx: canvas.width,
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('image load failed'));
    img.src = src;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
}

async function renderWithModernScreenshot(el: HTMLElement): Promise<Blob> {
  const dataUrl = await domToPng(el, {
    backgroundColor: '#ecece6',
    scale: RECEIPT_RENDER_SCALE,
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
    'Поймано:',
    ...data.caught.map((item) => {
      const note =
        item.reconstructionNote ?? (item.orderId === 3 ? RECONSTRUCTION_NOTE : '');
      const base = `${item.orderId}. ${item.answerLabel} · ${item.firstTry ? 'с первого раза' : 'не с первого'}`;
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
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.moveTo(24, 16);
  ctx.lineTo(24, height - 16);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#111110';
  let y = pad + 10;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (i === 0) ctx.font = '700 28px "Inter Tight", "Inter", sans-serif';
    else if (i < 4) ctx.font = '400 16px "JetBrains Mono", monospace';
    else ctx.font = '400 16px Inter, sans-serif';
    wrapCanvasText(ctx, line, pad + 16, y, width - pad * 2 - 16, lineH);
    y += line.includes(RECONSTRUCTION_NOTE) ? lineH * 2 : lineH;
  }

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

  const raw = await canvasToBlob(canvas);
  const compressed = await compressPngBlob(raw);
  return compressed.blob;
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

  let raw: Blob;
  let renderer: ReceiptRendererKind = preferred;

  try {
    if (preferred === 'modern-screenshot') {
      raw = await renderWithModernScreenshot(el);
    } else {
      raw = await renderWithCanvas(data);
      const compressedEarly = await compressPngBlob(raw);
      return {
        blob: compressedEarly.blob,
        filename: receiptFilename(data.createdAtMs),
        renderer: 'canvas',
        bytes: compressedEarly.blob.size,
        widthPx: compressedEarly.widthPx,
      };
    }
  } catch (err) {
    console.warn('Receipt primary renderer failed, using canvas fallback', err);
    raw = await renderWithCanvas(data);
    renderer = 'canvas';
  }

  const compressed = await compressPngBlob(raw);

  return {
    blob: compressed.blob,
    filename: receiptFilename(data.createdAtMs),
    renderer,
    bytes: compressed.blob.size,
    widthPx: compressed.widthPx,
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

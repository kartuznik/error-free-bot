import { domToPng } from 'modern-screenshot';
import { moscowDateTimeLabel, receiptFilename } from './moscow-time';
import type { ReceiptData } from './receipt-types';
import { formatCaughtLine, receiptScoreLine } from './receipt-text';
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
  root.className = 'receipt receipt--short';
  root.setAttribute('data-receipt', 'true');

  const head = document.createElement('p');
  head.className = 'receipt__head';
  head.textContent = bindRussianTypography(`Ботобар · чек № ${data.checkNo}`);

  const meta = document.createElement('p');
  meta.className = 'receipt__meta';
  meta.textContent = bindRussianTypography(moscowDateTimeLabel(data.createdAtMs));

  const list = document.createElement('div');
  list.className = 'receipt__lines';
  for (const item of data.caught) {
    const p = document.createElement('p');
    p.textContent = bindRussianTypography(formatCaughtLine(item));
    list.append(p);
  }

  const score = document.createElement('p');
  score.className = 'receipt__score';
  score.textContent = bindRussianTypography(receiptScoreLine(data));

  const bartender = document.createElement('p');
  bartender.className = 'receipt__meta';
  bartender.textContent = bindRussianTypography('Бармен: Ефим');

  const foot = document.createElement('p');
  foot.className = 'receipt__foot';
  const a = document.createElement('a');
  a.href = data.repoUrl;
  // <wbr> after slashes lets a narrow phone break the URL at "/" instead of mid-word
  data.repoUrl.split(/(?<=\/)/).forEach((part, i) => {
    if (i > 0) a.append(document.createElement('wbr'));
    a.append(part);
  });
  a.rel = 'noopener noreferrer';
  a.target = '_blank';
  foot.append(a);

  root.append(head, meta, list, score, bartender, foot);
  for (const line of [head, meta, ...Array.from(list.children), score, bartender, foot]) {
    line.setAttribute('data-line', '');
  }
  return root;
}

export const PRINT_LINE_MS = 380;

/**
 * Prints the receipt line by line, like a till: every line is laid out from the start (the paper
 * does not jump) but invisible until its turn. Returns a function that finishes the print at once.
 */
export function printReceipt(root: HTMLElement, opts: { instant: boolean }): () => void {
  const lines = Array.from(root.querySelectorAll<HTMLElement>('[data-line]'));
  root.dataset.lines = String(lines.length);
  root.dataset.printed = '0';
  delete root.dataset.printDone;
  let n = 0;
  let timer: number | undefined;
  const reveal = (k: number) => {
    for (let i = n; i < k; i += 1) lines[i]?.classList.add('is-printed');
    n = k;
    root.dataset.printed = String(n);
    if (n >= lines.length) root.dataset.printDone = '1';
  };
  const finish = () => {
    if (timer !== undefined) window.clearInterval(timer);
    timer = undefined;
    reveal(lines.length);
  };
  if (opts.instant) {
    finish();
    return finish;
  }
  root.classList.add('is-printing');
  timer = window.setInterval(() => {
    reveal(n + 1);
    if (n >= lines.length && timer !== undefined) {
      window.clearInterval(timer);
      timer = undefined;
    }
  }, PRINT_LINE_MS);
  reveal(1);
  return finish;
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

/** Canvas fallback — short receipt copy. */
export async function renderWithCanvas(data: ReceiptData): Promise<Blob> {
  await waitForFonts();
  const width = 640;
  const lineH = 26;
  const pad = 32;
  const lines: string[] = [
    `Ботобар · чек № ${data.checkNo}`,
    moscowDateTimeLabel(data.createdAtMs),
    ...data.caught.map(formatCaughtLine),
    receiptScoreLine(data),
    'Бармен: Ефим',
    data.repoUrl,
  ];

  const height = pad * 2 + lines.length * lineH + 24;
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

  ctx.fillStyle = '#111110';
  let y = pad + 10;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (i === 0) ctx.font = '600 22px Manrope, system-ui, sans-serif';
    else if (i === 1 || i >= lines.length - 2) ctx.font = '400 14px Literata, Georgia, serif';
    else ctx.font = '400 15px Literata, Georgia, serif';
    ctx.fillText(line, pad, y);
    y += lineH;
  }

  const raw = await canvasToBlob(canvas);
  const compressed = await compressPngBlob(raw);
  return compressed.blob;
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

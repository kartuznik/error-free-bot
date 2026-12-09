import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contrastRatio,
  PIXEL_DIFF_THRESHOLD,
  seedStage,
  type StageName,
} from './helpers';

const STAGES: StageName[] = [
  'entrance',
  'story',
  'no',
  'hint',
  'yes',
  'final',
  'bill',
];

const VIEWPORTS = [
  { name: '1280x800', width: 1280, height: 800 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '390x844', width: 390, height: 844 },
  { name: '320x640', width: 320, height: 640 },
] as const;

const OUT = join(process.cwd(), 'test-results', 'visual');
const BASE = 'http://localhost:4173/error-free-bot/';

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test.describe('screenshots all screens × viewports', () => {
  for (const vp of VIEWPORTS) {
    for (const stage of STAGES) {
      test(`${vp.name} · ${stage}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const hash = await seedStage(page, stage);
        await page.goto(`${BASE}${hash}`);
        await page.waitForSelector('[data-stage-root]');
        await page.screenshot({
          path: join(OUT, `${vp.name}-${stage}.png`),
          fullPage: false,
        });
      });
    }
  }
});

test.describe('v4 structural checks', () => {
  test('entrance screen exists with Войти', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await page.goto(`${BASE}${hash}`);
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
    await expect(page.locator('[data-stage-root]')).toHaveAttribute(
      'data-stage',
      'entrance',
    );
  });

  test('single frame: poster and video rects match ±1px on wide screens', async ({
    page,
  }) => {
    const report: Record<string, unknown> = {};
    for (const width of [1280, 1440, 1920] as const) {
      await page.setViewportSize({ width, height: Math.round((width * 9) / 16) });
      const hash = await seedStage(page, 'story');
      await page.goto(`${BASE}${hash}`);
      await page.waitForSelector('.stage__layer.is-on img[data-poster]');
      await page.waitForTimeout(500);
      const boxes = await page.evaluate(() => {
        const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
        const img = layer.querySelector('img[data-poster]') as HTMLElement;
        const vid = layer.querySelector('video[data-loop]') as HTMLElement;
        const ir = img.getBoundingClientRect();
        const vr = vid.getBoundingClientRect();
        const frames = document.querySelectorAll('.stage__frame');
        return {
          frames: frames.length,
          img: { x: ir.x, y: ir.y, w: ir.width, h: ir.height },
          vid: { x: vr.x, y: vr.y, w: vr.width, h: vr.height },
        };
      });
      expect(boxes.frames).toBe(1);
      expect(Math.abs(boxes.img.x - boxes.vid.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.img.y - boxes.vid.y)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.img.w - boxes.vid.w)).toBeLessThanOrEqual(1);
      expect(Math.abs(boxes.img.h - boxes.vid.h)).toBeLessThanOrEqual(1);
      report[`rects_${width}`] = boxes;
    }
    writeFileSync(join(OUT, 'frame-rects.json'), JSON.stringify(report, null, 2));
  });

  test('pixel-diff poster vs video below threshold', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const hash = await seedStage(page, 'story');
    await page.goto(`${BASE}${hash}`);
    await page.waitForSelector('.stage__layer.is-on video[data-loop]');
    await page.waitForTimeout(800);

    const result = await page.evaluate(async () => {
      const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
      const img = layer.querySelector('img[data-poster]') as HTMLImageElement;
      const vid = layer.querySelector('video[data-loop]') as HTMLVideoElement;
      if (!img.complete) await new Promise((r) => (img.onload = () => r(null)));
      if (vid.readyState < 2) {
        await new Promise((r) => vid.addEventListener('loadeddata', () => r(null), { once: true }));
      }
      const w = Math.min(160, Math.floor(img.clientWidth / 4) || 160);
      const h = Math.min(90, Math.floor(img.clientHeight / 4) || 90);
      const c1 = document.createElement('canvas');
      const c2 = document.createElement('canvas');
      c1.width = c2.width = w;
      c1.height = c2.height = h;
      const x1 = c1.getContext('2d')!;
      const x2 = c2.getContext('2d')!;
      x1.drawImage(img, 0, 0, w, h);
      x2.drawImage(vid, 0, 0, w, h);
      const a = x1.getImageData(0, 0, w, h).data;
      const b = x2.getImageData(0, 0, w, h).data;
      let sum = 0;
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
        n += 3;
      }
      return { meanAbs: sum / n, samples: n / 3, w, h };
    });

    const payload = {
      threshold: PIXEL_DIFF_THRESHOLD,
      meanAbsDiff: Number(result.meanAbs.toFixed(3)),
      pass: result.meanAbs <= PIXEL_DIFF_THRESHOLD,
      sample: result,
    };
    writeFileSync(join(OUT, 'pixel-diff.json'), JSON.stringify(payload, null, 2));
    // eslint-disable-next-line no-console
    console.log('PIXEL_DIFF', JSON.stringify(payload));
    expect(result.meanAbs).toBeLessThanOrEqual(PIXEL_DIFF_THRESHOLD);
  });

  test('bill clip is not looped', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'final');
    await page.goto(`${BASE}${hash}`);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForTimeout(300);
    const looped = await page.evaluate(() => {
      const v = document.querySelector('video[data-bill]') as HTMLVideoElement | null;
      return v ? v.loop : null;
    });
    expect(looped).toBe(false);
  });

  test('panel bottom reachable; no clip; story lines; contrast', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = await seedStage(page, 'hint');
    await page.goto(`${BASE}${hash}`);
    await page.waitForSelector('.col');

    const panel = await page.evaluate(() => {
      const col = document.querySelector('.col') as HTMLElement;
      const story = document.querySelector('#story') as HTMLElement;
      const last = col.lastElementChild as HTMLElement | null;
      const before = col.scrollTop;
      last?.scrollIntoView({ block: 'end', behavior: 'instant' as ScrollBehavior });
      const after = col.scrollTop;
      const lastRect = last?.getBoundingClientRect();
      const colRect = col.getBoundingClientRect();
      const lastVisible =
        !!lastRect &&
        lastRect.bottom <= colRect.bottom + 2 &&
        lastRect.top >= colRect.top - 2;
      const canScrollToEnd =
        col.scrollHeight <= col.clientHeight + 1 ||
        after + col.clientHeight >= col.scrollHeight - 2;
      return {
        storyText: (story?.textContent || '').trim().slice(0, 40),
        storyHeight: story?.getBoundingClientRect().height ?? 0,
        clamped: story?.classList.contains('is-clamped') ?? false,
        reply: (document.querySelector('.bubble__reply')?.textContent || '').trim().slice(0, 48),
        colScrollHeight: col.scrollHeight,
        colClientHeight: col.clientHeight,
        scrolledFrom: before,
        scrolledTo: after,
        lastVisibleOrReachable: lastVisible || canScrollToEnd,
        canScrollToEnd,
      };
    });

    expect(panel.storyHeight).toBeGreaterThan(20);
    expect(panel.storyText.length).toBeGreaterThan(10);
    expect(panel.reply).not.toBe('wrong');
    expect(panel.reply.length).toBeGreaterThan(10);
    expect(panel.lastVisibleOrReachable).toBe(true);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.reload();
    await page.waitForSelector('.col');
    const metrics320 = await page.evaluate(() => {
      const doc = document.documentElement;
      return {
        scrollWidth: doc.scrollWidth,
        clientWidth: doc.clientWidth,
      };
    });

    const contrast = await page.evaluate(() => {
      const story = document.querySelector('.col .story') as HTMLElement | null;
      const col = document.querySelector('.col') as HTMLElement | null;
      if (!story || !col) return { fg: '', bg: '', fontSize: '' };
      const cs = getComputedStyle(story);
      const cb = getComputedStyle(col);
      return { fg: cs.color, bg: cb.backgroundColor, fontSize: cs.fontSize };
    });

    const ratio = contrastRatio(contrast.fg, contrast.bg);
    const report = {
      ...panel,
      scrollWidth320: metrics320.scrollWidth,
      clientWidth320: metrics320.clientWidth,
      noHorizontalScroll320: metrics320.scrollWidth <= metrics320.clientWidth + 1,
      panelFontSize: contrast.fontSize,
      contrastRatio: Number(ratio.toFixed(2)),
      contrastPass45: ratio >= 4.5,
      pixelDiffThreshold: PIXEL_DIFF_THRESHOLD,
    };
    writeFileSync(join(OUT, 'metrics.json'), JSON.stringify(report, null, 2));
    // eslint-disable-next-line no-console
    console.log('METRICS', JSON.stringify(report));
    expect(report.noHorizontalScroll320).toBe(true);
    expect(report.contrastPass45).toBe(true);
    expect(parseFloat(contrast.fontSize)).toBeGreaterThanOrEqual(14);
  });

  test('desktop ≥1024 has full story without читать дальше', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'story');
    await page.goto(`${BASE}${hash}`);
    await page.waitForSelector('#story');
    const info = await page.evaluate(() => {
      const story = document.querySelector('#story') as HTMLElement;
      return {
        clamped: story.classList.contains('is-clamped'),
        more: !!document.querySelector('#btn-more'),
        height: story.getBoundingClientRect().height,
        textLen: (story.textContent || '').trim().length,
      };
    });
    expect(info.clamped).toBe(false);
    expect(info.more).toBe(false);
    expect(info.height).toBeGreaterThan(60);
    expect(info.textLen).toBeGreaterThan(80);
  });
});


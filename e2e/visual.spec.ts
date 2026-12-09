import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  finishSubtitles,
  PIXEL_DIFF_THRESHOLD,
  seedStage,
  visit,
  visitBar,
  type StageName,
} from './helpers';

const STAGES: StageName[] = ['entrance', 'story', 'hint', 'yes', 'bill'];

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '320x640', width: 320, height: 640 },
] as const;

const OUT = join(process.cwd(), 'test-results', 'visual');
const BASE = 'http://localhost:4173/error-free-bot/';

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test.describe('screenshots: 4 viewports × entrance/story/hint/yes/bill', () => {
  for (const vp of VIEWPORTS) {
    for (const stage of STAGES) {
      test(`${vp.name} · ${stage}`, async ({ page }) => {
        await page.setViewportSize({ width: vp.width, height: vp.height });
        const hash = await seedStage(page, stage);
        if (stage === 'entrance') await visit(page, hash);
        else await visitBar(page, hash);
        await page.waitForSelector('[data-stage-root]');
        if (stage !== 'bill') await finishSubtitles(page);
        else await page.waitForSelector('[data-receipt]');
        await page.evaluate(() => document.fonts.ready);
        await page.waitForTimeout(500); // scene crossfade
        await page.screenshot({
          path: join(OUT, `${vp.name}-${stage}.png`),
          fullPage: false,
        });
      });
    }
  }
});

test.describe('scene structure (kept from v4)', () => {
  test('single frame: poster and video rects match ±1px on wide screens', async ({ page }) => {
    const report: Record<string, unknown> = {};
    for (const width of [1280, 1440, 1920] as const) {
      await page.setViewportSize({ width, height: Math.round((width * 9) / 16) });
      const hash = await seedStage(page, 'story');
      await visitBar(page, hash);
      await page.waitForSelector('.stage__layer.is-on img[data-poster]');
      await page.waitForTimeout(500);
      const boxes = await page.evaluate(() => {
        const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
        const img = layer.querySelector('img[data-poster]') as HTMLElement;
        const vid = layer.querySelector('video[data-loop]') as HTMLElement;
        const ir = img.getBoundingClientRect();
        const vr = vid.getBoundingClientRect();
        return {
          frames: document.querySelectorAll('.stage__frame').length,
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
    await visitBar(page, hash);
    await page.waitForFunction(
      () => {
        const stage = document.querySelector<HTMLElement>('.stage');
        const v = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement | null;
        return stage?.dataset.stage === 'story' && !!v && v.readyState >= 2;
      },
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(800);
    const result = await page.evaluate(() => {
      const vid0 = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement;
      const layer = vid0.closest('.stage__layer') as HTMLElement;
      const img = layer.querySelector('img[data-poster]') as HTMLImageElement;
      const vid = layer.querySelector('video[data-loop]') as HTMLVideoElement;
      if (!img.complete || img.naturalWidth === 0 || vid.readyState < 2) {
        throw new Error('poster/video not ready');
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
    await visitBar(page, hash);
    await finishSubtitles(page);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForTimeout(300);
    const looped = await page.evaluate(() => {
      const v = document.querySelector('video[data-bill]') as HTMLVideoElement | null;
      return v ? v.loop : null;
    });
    expect(looped).toBe(false);
  });
});

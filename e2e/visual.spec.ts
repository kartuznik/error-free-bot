import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  contrastRatio,
  seedStage,
  type StageName,
} from './helpers';

const STAGES: StageName[] = ['story', 'no', 'hint', 'yes', 'final', 'bill'];
const OUT = join(process.cwd(), 'test-results', 'visual');

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

test.describe('visual states + metrics', () => {
  for (const stage of STAGES) {
    test(`desktop 1280×800 · ${stage}`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      const hash = await seedStage(page, stage);
      await page.goto(`http://localhost:4173/error-free-bot/${hash}`);
      await page.waitForSelector('[data-stage-root]');
      await page.screenshot({
        path: join(OUT, `1280-${stage}.png`),
        fullPage: false,
      });
    });

    test(`mobile 390×844 · ${stage}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      const hash = await seedStage(page, stage);
      await page.goto(`http://localhost:4173/error-free-bot/${hash}`);
      await page.waitForSelector('[data-stage-root]');
      await page.screenshot({
        path: join(OUT, `390-${stage}.png`),
        fullPage: false,
      });
    });
  }

  test('scrollHeight on 390×844 and scrollWidth on 320 + panel contrast', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = await seedStage(page, 'story');
    await page.goto(`http://localhost:4173/error-free-bot/${hash}`);
    await page.waitForSelector('.col');

    const metrics390 = await page.evaluate(() => {
      const doc = document.documentElement;
      const body = document.body;
      const stage = document.querySelector('.stage') as HTMLElement | null;
      return {
        scrollHeight: Math.max(doc.scrollHeight, body.scrollHeight, stage?.scrollHeight ?? 0),
        clientHeight: doc.clientHeight,
        stageClientHeight: stage?.clientHeight ?? 0,
      };
    });

    await page.setViewportSize({ width: 320, height: 844 });
    await page.reload();
    await page.waitForSelector('.col');
    const metrics320 = await page.evaluate(() => {
      const doc = document.documentElement;
      const body = document.body;
      return {
        scrollWidth: Math.max(doc.scrollWidth, body.scrollWidth),
        clientWidth: doc.clientWidth,
      };
    });

    const contrast = await page.evaluate(() => {
      const story = document.querySelector('.col .story') as HTMLElement | null;
      const col = document.querySelector('.col') as HTMLElement | null;
      if (!story || !col) return { fg: '', bg: '', ratio: 0 };
      const cs = getComputedStyle(story);
      const cb = getComputedStyle(col);
      return { fg: cs.color, bg: cb.backgroundColor, fontSize: cs.fontSize };
    });

    const ratio = contrastRatio(contrast.fg, contrast.bg);
    const report = {
      scrollHeight390: metrics390.scrollHeight,
      clientHeight390: metrics390.clientHeight,
      noVerticalScroll390: metrics390.scrollHeight <= metrics390.clientHeight + 1,
      scrollWidth320: metrics320.scrollWidth,
      clientWidth320: metrics320.clientWidth,
      noHorizontalScroll320: metrics320.scrollWidth <= metrics320.clientWidth + 1,
      panelColor: contrast.fg,
      panelBackground: contrast.bg,
      panelFontSize: contrast.fontSize,
      contrastRatio: Number(ratio.toFixed(2)),
      contrastPass45: ratio >= 4.5,
    };

    writeFileSync(join(OUT, 'metrics.json'), JSON.stringify(report, null, 2), 'utf8');
    // eslint-disable-next-line no-console
    console.log('METRICS', JSON.stringify(report));

    expect(report.noVerticalScroll390).toBe(true);
    expect(report.noHorizontalScroll320).toBe(true);
    expect(report.contrastPass45).toBe(true);
  });

  for (const width of [1280, 1440, 1920] as const) {
    test(`bg no-repeat cover at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const hash = await seedStage(page, 'story');
      await page.goto(`http://localhost:4173/error-free-bot/${hash}`);
      await page.waitForSelector('.stage__bg');
      const bg = await page.evaluate(() => {
        const el = document.querySelector('.stage__bg') as HTMLElement;
        const cs = getComputedStyle(el);
        return {
          repeat: cs.backgroundRepeat,
          size: cs.backgroundSize,
          position: cs.backgroundPosition,
          image: cs.backgroundImage.slice(0, 80),
        };
      });
      // eslint-disable-next-line no-console
      console.log(`BG_${width}`, JSON.stringify(bg));
      expect(bg.repeat).toMatch(/no-repeat/);
      expect(bg.size).toMatch(/cover/);
      await page.screenshot({
        path: join(OUT, `bg-${width}-story.png`),
        fullPage: false,
      });
    });
  }
});

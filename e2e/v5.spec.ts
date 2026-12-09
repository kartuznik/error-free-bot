import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCENARIO, correctOption } from '../src/data/scenario';
import {
  audioProbeInit,
  enterBar,
  finishSubtitles,
  parseRgb,
  seedOrder,
  seedStage,
  visit,
  visitBar,
  type StageName,
} from './helpers';

const BASE = 'http://localhost:4173/error-free-bot/';
const OUT = join(process.cwd(), 'test-results', 'visual');

test.beforeAll(() => {
  mkdirSync(OUT, { recursive: true });
});

async function open(page: Page, stage: StageName, vp = { width: 1280, height: 800 }) {
  await page.setViewportSize(vp);
  const hash = await seedStage(page, stage);
  if (stage === 'entrance') await visit(page, hash);
  else await visitBar(page, hash);
  await page.waitForSelector('[data-stage-root]');
  if (stage !== 'bill') await finishSubtitles(page);
  else await page.waitForSelector('[data-receipt]');
}

interface TextSize {
  readonly text: string;
  readonly size: number;
  readonly cls: string;
}

async function textSizes(page: Page): Promise<TextSize[]> {
  return page.evaluate(() => {
    const out: { text: string; size: number; cls: string }[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n: Node | null = walker.nextNode();
    while (n) {
      const text = (n.nodeValue || '').trim();
      const el = n.parentElement;
      if (text && el && !el.closest('script, style, #receipt-host, .sub--probe, [hidden]')) {
        const cs = getComputedStyle(el);
        if (cs.display !== 'none') {
          out.push({ text: text.slice(0, 32), size: parseFloat(cs.fontSize), cls: String(el.className || el.tagName) });
        }
      }
      n = walker.nextNode();
    }
    return out;
  });
}

test.describe('v5 · 1 субтитры вместо облака', () => {
  test('no cloud/bubble/panel elements on any screen', async ({ page }) => {
    for (const stage of ['entrance', 'story', 'hint', 'yes', 'bill'] as StageName[]) {
      await open(page, stage);
      const n = await page.evaluate(
        () =>
          document.querySelectorAll(
            '.bubble, [class*="bubble"], #bartender-reply, .col, .cloud, [class*="cloud"], .who, .more-link, .order-pill',
          ).length,
      );
      expect(n, `cloud/panel elements on ${stage}`).toBe(0);
    }
  });

  test('subtitle: Literata ≥20px (24 desktop, 20 mobile), centered in lower third, brass label', async ({
    page,
  }) => {
    const report: Record<string, unknown> = {};
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      await open(page, 'story', vp);
      const m = await page.evaluate(() => {
        const sub = document.querySelector('.sub:not(.sub--probe)') as HTMLElement;
        const label = document.querySelector('.cine__label') as HTMLElement;
        const frame = document.querySelector('.stage__frame') as HTMLElement;
        const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
        const cs = getComputedStyle(sub);
        const ls = getComputedStyle(label);
        const sr = sub.getBoundingClientRect();
        const fr = frame.getBoundingClientRect();
        const sc = layer.getBoundingClientRect();
        return {
          fontFamily: cs.fontFamily,
          fontSize: parseFloat(cs.fontSize),
          labelSize: parseFloat(ls.fontSize),
          labelTransform: ls.textTransform,
          labelSpacingEm: parseFloat(ls.letterSpacing) / parseFloat(ls.fontSize),
          labelColor: ls.color,
          labelText: label.textContent,
          centerX: sr.left + sr.width / 2,
          frameCenterX: fr.left + fr.width / 2,
          subCenterY: sr.top + sr.height / 2,
          frameTop: fr.top,
          frameHeight: fr.height,
          sceneTop: sc.top,
          sceneHeight: sc.height,
          bg: getComputedStyle(label.parentElement!).backgroundColor,
          hasLiterata: Array.from(document.fonts).some(
            (f) => f.family.includes('Literata') && f.status === 'loaded',
          ),
        };
      });
      expect(m.fontFamily).toContain('Literata');
      expect(m.hasLiterata).toBe(true);
      const mobile = vp.width <= 600;
      expect(m.fontSize).toBe(mobile ? 20 : 24);
      expect(m.labelSize).toBeGreaterThanOrEqual(14);
      expect(m.labelTransform).toBe('uppercase');
      expect(m.labelSpacingEm).toBeCloseTo(0.2, 2);
      expect(m.labelText?.toUpperCase()).toBe('БАРМЕН');
      expect(Math.abs(m.centerX - m.frameCenterX)).toBeLessThanOrEqual(4);
      if (!mobile) {
        // lower third of the frame
        expect(m.subCenterY).toBeGreaterThan(m.frameTop + m.frameHeight * (2 / 3) - 20);
      } else {
        // below the square scene
        expect(m.subCenterY).toBeGreaterThan(m.sceneTop + m.sceneHeight);
      }
      expect(m.bg).toBe('rgba(0, 0, 0, 0)'); // no backing plate on the subtitle block
      report[`${vp.width}x${vp.height}`] = m;
    }
    writeFileSync(join(OUT, 'subtitle-metrics.json'), JSON.stringify(report, null, 2));
  });

  test('every subtitle ≤3 lines; chunk counts per order and viewport', async ({ page }) => {
    const rows: Record<string, unknown>[] = [];
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      for (const orderId of [1, 2, 3, 4] as const) {
        for (const mode of ['story', 'yes'] as const) {
          await page.setViewportSize(vp);
          const hash = await seedOrder(page, orderId, mode);
          await visitBar(page, hash);
          await page.waitForSelector('[data-sub][data-sub-ready]');
          const count = Number(
            await page.evaluate(() => document.querySelector<HTMLElement>('[data-sub]')!.dataset.subCount),
          );
          let maxLines = 0;
          for (let i = 0; i < count; i += 1) {
            await page.keyboard.press('Space'); // finish reveal
            const lines = await page.evaluate(() => {
              const tops = new Set(
                Array.from(document.querySelectorAll('.sub:not(.sub--probe) .w')).map((w) =>
                  Math.round(w.getBoundingClientRect().top),
                ),
              );
              return tops.size;
            });
            maxLines = Math.max(maxLines, lines);
            if (i < count - 1) await page.keyboard.press('Space'); // next
          }
          rows.push({ vp: `${vp.width}x${vp.height}`, order: orderId, mode, chunks: count, maxLines });
          expect(maxLines, `${vp.width} order ${orderId} ${mode}`).toBeLessThanOrEqual(3);
          if (vp.width >= 1024) expect(count).toBeLessThanOrEqual(3);
        }
      }
    }
    writeFileSync(join(OUT, 'subtitle-chunks.json'), JSON.stringify(rows, null, 2));
    // eslint-disable-next-line no-console
    console.log('SUBTITLE_CHUNKS', JSON.stringify(rows));
  });

  test('next on click, Space and →; options only after the last subtitle; word-by-word', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const count = Number(
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-sub]')!.dataset.subCount),
    );
    expect(count).toBeGreaterThanOrEqual(2);

    // word by word: right after the first chunk starts, not every word is visible yet
    const early = await page.evaluate(() => {
      const ws = Array.from(document.querySelectorAll('.sub:not(.sub--probe) .w'));
      return { on: ws.filter((w) => w.classList.contains('on')).length, total: ws.length };
    });
    expect(early.total).toBeGreaterThan(5);
    expect(early.on).toBeLessThan(early.total);

    // options hidden while the story is being told
    await expect(page.locator('[data-opt]').first()).toBeHidden();

    const idx = () =>
      page.evaluate(() => Number(document.querySelector<HTMLElement>('[data-sub]')!.dataset.subIndex));
    expect(await idx()).toBe(1);
    await page.keyboard.press('Space'); // finishes reveal
    await page.keyboard.press('Space'); // next
    expect(await idx()).toBe(2);
    if (count > 2) {
      await page.keyboard.press('Space');
      await page.keyboard.press('ArrowRight');
      expect(await idx()).toBe(3);
    }
    // click on the subtitle also advances (when reveal is finished)
    await finishSubtitles(page);
    await expect(page.locator('[data-opt]').first()).toBeVisible();
    await expect(page.locator('[data-opt]')).toHaveCount(4);
  });

  test('reduced motion: subtitle shows at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 2, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const r = await page.evaluate(() => {
      const ws = Array.from(document.querySelectorAll('.sub:not(.sub--probe) .w'));
      return { on: ws.filter((w) => w.classList.contains('on')).length, total: ws.length };
    });
    expect(r.on).toBe(r.total);
    expect(r.total).toBeGreaterThan(5);
  });

  test('wrong reply, then ПОДСКАЗКА subtitle, then explanation + code link', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await finishSubtitles(page);
    const order = SCENARIO.orders[0]!;
    const wrong = order.options.filter((o) => !o.correct);

    await page.locator(`[data-opt="${wrong[0]!.id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await expect(page.locator('.sub:not(.sub--probe)')).toContainText(wrong[0]!.wrongReply.slice(0, 20));
    expect(await page.locator('.cine__label').textContent()).toMatch(/бармен/i);
    await finishSubtitles(page);
    await expect(page.locator(`[data-opt="${wrong[0]!.id}"]`)).toHaveClass(/is-wrong/);

    await page.locator(`[data-opt="${wrong[1]!.id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await finishSubtitles(page);
    // the hint subtitle was the last beat
    await expect(page.locator('.cine__label')).toHaveText('ПОДСКАЗКА');
    await expect(page.locator('.sub:not(.sub--probe)')).toContainText(order.hint.slice(0, 20));

    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await finishSubtitles(page);
    await expect(page.getByRole('link', { name: /Посмотреть в коде/ })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Следующий заказ' })).toBeVisible();
  });
});

test.describe('v5 · 2 таблички', () => {
  test('oiled oak, not plastic: matte, Literata burned letters, rim, hover warms, press sinks, nothing jumps', async ({
    page,
  }) => {
    await open(page, 'story');
    const info = await page.evaluate(() => {
      const el = document.querySelector('[data-opt]') as HTMLElement;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        fontFamily: cs.fontFamily,
        fontSize: parseFloat(cs.fontSize),
        fontWeight: cs.fontWeight,
        color: cs.color,
        textShadow: cs.textShadow,
        image: cs.backgroundImage,
        blend: cs.backgroundBlendMode,
        radius: parseFloat(cs.borderTopLeftRadius),
        border: cs.borderTopColor,
        boxShadow: cs.boxShadow,
        height: r.height,
        cyr600: Array.from(document.fonts).some(
          (f) => f.family.includes('Literata') && f.weight === '600' && f.status === 'loaded' && /U\+0?400/i.test(f.unicodeRange),
        ),
      };
    });
    expect(info.fontFamily).toContain('Literata');
    expect(info.fontSize).toBe(16);
    expect(info.fontWeight).toBe('600');
    expect(info.cyr600, 'Literata 600 (cyrillic) loaded').toBe(true);
    expect(info.image).toContain('wood.jpg');
    expect(info.image, 'no gloss gradient').not.toContain('gradient');
    expect(info.blend).toBe('screen');
    expect(info.radius).toBeGreaterThanOrEqual(3);
    expect(info.radius).toBeLessThanOrEqual(4);
    expect(info.height).toBeGreaterThanOrEqual(44);

    // letters: dark brown, never white
    const [r, g, b] = parseRgb(info.color);
    expect(r).toBeLessThan(60);
    expect(g).toBeLessThan(40);
    expect(b).toBeLessThan(25);
    expect(r).toBeGreaterThanOrEqual(g);
    expect(g).toBeGreaterThanOrEqual(b);
    // a thin light rim under the letters: offset 0 / 1px / blur 0, light warm colour
    expect(info.textShadow).toMatch(/0px 1px 0px/);
    const [sr, sg, sb] = parseRgb(info.textShadow);
    expect(sr).toBeGreaterThan(200);
    expect(sg).toBeGreaterThan(160);
    expect(sb).toBeGreaterThan(110);
    // dark edge, inner shadow, no light inner highlight: every inset shadow is dark
    expect(Math.max(...parseRgb(info.border)), 'dark edge').toBeLessThan(45);
    expect(info.boxShadow).toContain('inset');
    const shadows = Array.from(info.boxShadow.matchAll(/rgba?\((\d+), (\d+), (\d+)[^)]*\)([^r]*)/g));
    const insets = shadows.filter((m) => m[4]!.includes('inset'));
    expect(insets.length, 'inner shadow present').toBeGreaterThanOrEqual(1);
    for (const m of insets) {
      expect(Math.max(Number(m[1]), Number(m[2]), Number(m[3])), 'inner shadows are dark: no light highlight').toBeLessThan(60);
    }
    const opt = page.locator('[data-opt]').first();
    const probe = () =>
      opt.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { filter: cs.filter, ty: new DOMMatrix(cs.transform).m42, shadow: cs.boxShadow };
      });
    const rest = await probe();
    await opt.hover();
    await page.waitForTimeout(260);
    const hov = await probe();
    expect(hov.filter).toContain('brightness(1.06)');
    expect(hov.ty, 'hover does not move the plaque').toBe(0);
    await page.mouse.down();
    await page.waitForTimeout(260);
    const pressed = await probe();
    expect(pressed.ty, 'press does not move the plaque either').toBe(0);
    expect(pressed.shadow).not.toBe(rest.shadow);
    const inset3 = /rgba\(20, 8, 0, 0\.6\) 0px 3px 8px 0px inset/;
    expect(pressed.shadow, 'pressed: deeper inner shadow').toMatch(inset3);
    await page.mouse.move(0, 0);
    await page.mouse.up();

    // wrong choice: darkened and sunk, still no movement
    const order = SCENARIO.orders[0]!;
    const wrong = order.options.find((o) => !o.correct)!;
    await page.locator(`[data-opt="${wrong.id}"]`).click();
    await finishSubtitles(page);
    const sunk = await page.locator(`[data-opt="${wrong.id}"]`).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { filter: cs.filter, ty: new DOMMatrix(cs.transform).m42, shadow: cs.boxShadow };
    });
    expect(sunk.filter).toContain('brightness(0.62)');
    expect(sunk.ty).toBe(0);
    expect(sunk.shadow).toContain('inset');

    // right choice: brass glow
    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const glow = await page
      .locator(`[data-opt="${correctOption(order).id}"]`)
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(glow).toMatch(/rgba\(224, 185, 108, 0\.6\)/);
  });

  test('every plaque shows its own piece of the wood texture', async ({ page }) => {
    for (const stage of ['entrance', 'story', 'yes', 'bill'] as StageName[]) {
      await open(page, stage);
      const offsets = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>('.plaque'))
          .filter((el) => !el.hidden)
          .map((el) => getComputedStyle(el).backgroundPosition),
      );
      expect(offsets.length, stage).toBeGreaterThanOrEqual(2);
      expect(new Set(offsets).size, `${stage}: ${offsets.join(' | ')}`).toBe(offsets.length);
      expect(offsets.every((o) => o !== '0px 0px'), stage).toBe(true);
    }
  });

  test('letters on the oak keep ≥4.5:1 contrast (texture sampled, 1st percentile)', async ({
    page,
  }) => {
    await open(page, 'story');
    const res = await page.evaluate(async () => {
      const el = document.querySelector('[data-opt]') as HTMLElement;
      const cs = getComputedStyle(el);
      const rgb = (s: string) => (s.match(/\d+(\.\d+)?/g) ?? []).slice(0, 3).map(Number) as [number, number, number];
      const base = rgb(cs.backgroundColor);
      const letters = rgb(cs.color);
      const url = cs.backgroundImage.match(/url\("?([^")]+)"?\)/)![1]!;
      const blob = await (await fetch(url)).blob();
      const bmp = await createImageBitmap(blob);
      const c = document.createElement('canvas');
      c.width = bmp.width;
      c.height = bmp.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(bmp, 0, 0);
      const d = ctx.getImageData(0, 0, c.width, c.height).data;
      const lin = (v: number) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      const lum = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const screen = (a: number, b: number) => 255 - ((255 - a) * (255 - b)) / 255;
      const ls: number[] = [];
      for (let i = 0; i < d.length; i += 16) {
        ls.push(lum(screen(base[0], d[i]!), screen(base[1], d[i + 1]!), screen(base[2], d[i + 2]!)));
      }
      ls.sort((x, y) => x - y);
      const p1 = ls[Math.floor(ls.length * 0.01)]!;
      const p50 = ls[Math.floor(ls.length * 0.5)]!;
      const Ll = lum(...letters);
      return {
        blend: cs.backgroundBlendMode,
        p1: (p1 + 0.05) / (Ll + 0.05),
        p50: (p50 + 0.05) / (Ll + 0.05),
        base,
        letters,
      };
    });
    writeFileSync(join(OUT, 'plaque-contrast.json'), JSON.stringify(res, null, 2));
    expect(res.blend).toBe('screen');
    expect(res.p1).toBeGreaterThanOrEqual(4.5);
    expect(res.p50).toBeGreaterThanOrEqual(4.5);
  });
  test('every plaque is at least 44px and uses the same wood style', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      for (const stage of ['entrance', 'story', 'yes', 'bill'] as StageName[]) {
        await open(page, stage, vp);
        const small = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('.plaque'))
            .filter((el) => getComputedStyle(el).visibility !== 'hidden' && !el.hidden)
            .map((el) => {
              const r = el.getBoundingClientRect();
              return {
                name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
                w: Math.round(r.width),
                h: Math.round(r.height),
                wood: getComputedStyle(el).backgroundImage.includes('wood.jpg'),
              };
            })
            .filter((p) => p.w < 44 || p.h < 44 || !p.wood),
        );
        expect(small, `${vp.width} ${stage}`).toEqual([]);
        // and nothing paints over them: the plaque is what you hit at its centre
        const covered = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('.plaque'))
            .filter((el) => getComputedStyle(el).visibility !== 'hidden' && !el.hidden)
            .map((el) => {
              const r = el.getBoundingClientRect();
              const x = r.left + r.width / 2;
              const y = r.top + r.height / 2;
              const inView = x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
              const top = document.elementFromPoint(x, y);
              return { name: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24), inView, ok: !!top && el.contains(top) };
            })
            .filter((p) => p.inView && !p.ok),
        );
        expect(covered, `${vp.width} ${stage}: plaques covered by other layers`).toEqual([]);
      }
    }
  });
});

test.describe('v5 · 3 капсула прогресса', () => {
  test('shows «Заказ N из 4», 4 dots, no old order label or score in header', async ({ page }) => {
    for (const orderId of [1, 3, 4] as const) {
      await page.setViewportSize({ width: 1280, height: 800 });
      const hash = await seedOrder(page, orderId, 'story');
      await visitBar(page, hash);
      await page.waitForSelector('[data-capsule]');
      const cap = await page.evaluate(() => {
        const c = document.querySelector('[data-capsule]') as HTMLElement;
        const cs = getComputedStyle(c);
        return {
          text: (c.querySelector('[data-capsule-cap]')!.textContent || '').replace(/\u00a0/g, ' '),
          dots: c.querySelectorAll('.dot').length,
          lines: c.querySelectorAll('.capsule__line').length,
          done: c.querySelectorAll('.dot.is-done').length,
          bg: cs.backgroundColor,
          radius: parseFloat(cs.borderTopLeftRadius),
          centerX: c.getBoundingClientRect().left + c.getBoundingClientRect().width / 2,
          frameCenterX: (() => {
            const f = document.querySelector('.stage__frame')!.getBoundingClientRect();
            return f.left + f.width / 2;
          })(),
        };
      });
      expect(cap.text).toBe(`Заказ ${orderId} из 4`);
      expect(cap.dots).toBe(4);
      expect(cap.lines).toBe(3);
      expect(cap.done).toBe(orderId - 1);
      expect(cap.radius).toBeGreaterThanOrEqual(16);
      expect(cap.bg).toMatch(/^rgb\((0|5), ?(0|3), ?(0|2)\)$/);
      expect(Math.abs(cap.centerX - cap.frameCenterX)).toBeLessThanOrEqual(2);
      const body = (await page.locator('body').innerText()).replace(/\u00a0/g, ' ');
      expect(body).not.toMatch(/^Заказ \d$/m);
      expect(await page.locator('.prog, .brand, .top').count()).toBe(0);
    }
  });

  test('solving an order draws the check in 300ms', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await finishSubtitles(page);
    const order = SCENARIO.orders[0]!;
    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('.dot.is-fresh');
    const anim = await page.evaluate(() => {
      const path = document.querySelector('.dot.is-fresh .check') as SVGPathElement;
      const cs = getComputedStyle(path);
      return { duration: cs.animationDuration, name: cs.animationName, bg: getComputedStyle(path.closest('.dot')!).backgroundColor };
    });
    expect(anim.duration).toBe('0.3s');
    expect(anim.name).toBe('check-draw');
    expect(anim.bg).toBe('rgb(201, 161, 90)');
  });
});

test.describe('v5 · 4–5 поток и мобильная раскладка', () => {
  test('full run: entrance → 4 orders (capsule N из 4) → bill → receipt', async ({ page }) => {
    test.setTimeout(70_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.getByRole('button', { name: 'Войти' }).click();
    await page.getByRole('button', { name: 'Слушаю' }).click();
    await page.waitForSelector('[data-capsule]', { timeout: 8000 });

    for (const order of SCENARIO.orders) {
      // hashchange re-render is asynchronous: wait for this order's screen before reading it
      await expect(page.locator('[data-capsule-cap]')).toHaveText(
        new RegExp(`^Заказ\\s${order.id}\\sиз\\s4$`),
      );
      await finishSubtitles(page);
      const cap = (await page.locator('[data-capsule-cap]').textContent())!.replace(/\u00a0/g, ' ');
      expect(cap).toBe(`Заказ ${order.id} из 4`);
      await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
      await page.waitForSelector('[data-sub][data-sub-ready]');
      await finishSubtitles(page);
      await page.getByRole('button', { name: /Следующий заказ|К финалу/ }).click();
    }
    await expect(page.getByRole('button', { name: 'Подать счёт' })).toBeAttached();
    await finishSubtitles(page);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForSelector('[data-receipt]', { timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Сохранить чек (PNG)' })).toBeVisible();
    const cap = (await page.locator('[data-capsule-cap]').textContent())!.replace(/\u00a0/g, ' ');
    expect(cap).toBe('Заказ 4 из 4');
  });

  test('mobile: square scene on top, nothing clipped, bottom plaque reachable, nothing over the scene', async ({
    page,
  }) => {
    const rows: Record<string, unknown>[] = [];
    for (const vp of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      for (const stage of ['story', 'hint', 'yes', 'bill'] as StageName[]) {
        await open(page, stage, vp);
        const m = await page.evaluate(() => {
          const scene = document.querySelector('.stage__layer.is-on') as HTMLElement;
          const sr = scene.getBoundingClientRect();
          const cap = document.querySelector('[data-capsule]') as HTMLElement | null;
          const hud = document.querySelector('.hud') as HTMLElement;
          const cine = document.querySelector('.cine') as HTMLElement;
          const cr = cine.getBoundingClientRect();
          const plaques = Array.from(document.querySelectorAll<HTMLElement>('.plaque')).filter(
            (el) => getComputedStyle(el).visibility !== 'hidden',
          );
          // any UI box intersecting the square scene?
          const ui = [hud, cine, ...plaques]
            .filter((el) => el !== cine && el !== hud)
            .concat(cap ? [cap] : [])
            .map((el) => el.getBoundingClientRect())
            .filter((r) => r.bottom > sr.top + 1 && r.top < sr.bottom - 1 && r.right > sr.left && r.left < sr.right);
          const last = plaques[plaques.length - 1]!;
          const before = cine.scrollTop;
          last.scrollIntoView({ block: 'end', behavior: 'instant' as ScrollBehavior });
          const lr = last.getBoundingClientRect();
          const cr2 = cine.getBoundingClientRect();
          const doc = document.documentElement;
          return {
            sceneW: sr.width,
            sceneH: sr.height,
            sceneTop: sr.top,
            sceneBottom: sr.bottom,
            expected: Math.min(innerWidth, innerHeight * 0.5),
            overlapsScene: ui.length,
            cineTop: cr.top,
            scrollable: cine.scrollHeight > cine.clientHeight + 1,
            scrolled: cine.scrollTop - before,
            lastReachable: lr.bottom <= cr2.bottom + 2 && lr.top >= cr2.top - 2,
            hScroll: doc.scrollWidth > doc.clientWidth + 1,
            lastName: (last.textContent || '').trim().slice(0, 24),
          };
        });
        rows.push({ vp: `${vp.width}x${vp.height}`, stage, ...m });
        const tag = `${vp.width} ${stage}`;
        expect(Math.abs(m.sceneW - m.sceneH), tag).toBeLessThanOrEqual(1);
        expect(Math.abs(m.sceneW - m.expected), tag).toBeLessThanOrEqual(2);
        expect(m.overlapsScene, `${tag}: UI over the bartender`).toBe(0);
        expect(m.cineTop, tag).toBeGreaterThanOrEqual(m.sceneBottom - 1);
        expect(m.lastReachable, `${tag}: last plaque ${m.lastName}`).toBe(true);
        expect(m.hScroll, tag).toBe(false);
      }
    }
    writeFileSync(join(OUT, 'mobile-metrics.json'), JSON.stringify(rows, null, 2));
    // eslint-disable-next-line no-console
    console.log('MOBILE_METRICS', JSON.stringify(rows));
  });

  test('desktop: UI does not cover the bartender face', async ({ page }) => {
    // Face band of story_1280.jpg ≈ x 52–70 %, y 6–45 % of the frame (the top 6 % is only the hair
    // tuft; the capsule is specified top-centre and may touch it).
    await open(page, 'story', { width: 1920, height: 1080 });
    const hit = await page.evaluate(() => {
      const f = document.querySelector('.stage__frame')!.getBoundingClientRect();
      const face = {
        l: f.left + f.width * 0.52,
        r: f.left + f.width * 0.7,
        t: f.top + f.height * 0.06,
        b: f.top + f.height * 0.45,
      };
      const boxes = Array.from(
        document.querySelectorAll<HTMLElement>('.capsule, .plaque, .cine__sub'),
      )
        .filter((el) => getComputedStyle(el).visibility !== 'hidden')
        .map((el) => ({ name: el.className, r: el.getBoundingClientRect() }))
        .filter(
          ({ r }) => r.right > face.l && r.left < face.r && r.bottom > face.t && r.top < face.b,
        );
      return boxes.map((b) => b.name);
    });
    expect(hit).toEqual([]);
  });
});

test.describe('v5 · 7 нет текста меньше 14px', () => {
  test('all rendered text ≥14px on every screen and /how', async ({ page }) => {
    const report: Record<string, number> = {};
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 320, height: 640 },
    ]) {
      for (const stage of ['entrance', 'story', 'hint', 'yes', 'bill'] as StageName[]) {
        await open(page, stage, vp);
        const sizes = await textSizes(page);
        const small = sizes.filter((s) => s.size < 14);
        expect(small, `${vp.width} ${stage}`).toEqual([]);
        report[`${vp.width}-${stage}`] = Math.min(...sizes.map((s) => s.size));
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${BASE}#/how`);
    await page.waitForSelector('#how-made');
    const how = await textSizes(page);
    expect(how.filter((s) => s.size < 14)).toEqual([]);
    report.how = Math.min(...how.map((s) => s.size));
    writeFileSync(join(OUT, 'min-font.json'), JSON.stringify(report, null, 2));
  });
});

test.describe('v5 · 6 звук', () => {
  test('no AudioContext, no <audio>, no audio requests before a gesture', async ({ page }) => {
    const audioRequests: string[] = [];
    page.on('request', (r) => {
      if (/\/audio\//.test(r.url())) audioRequests.push(r.url());
    });
    await page.addInitScript(audioProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await page.waitForTimeout(1200);
    const a = await page.evaluate(() => {
      const w = window as unknown as { __audio: { contexts: number; audioPlays: number; starts: unknown[] } };
      return {
        contexts: w.__audio.contexts,
        audioPlays: w.__audio.audioPlays,
        starts: w.__audio.starts.length,
        audioEls: document.querySelectorAll('audio').length,
        sound: document.documentElement.dataset.sound ?? null,
      };
    });
    expect(a).toEqual({ contexts: 0, audioPlays: 0, starts: 0, audioEls: 0, sound: 'off' });
    expect(audioRequests).toEqual([]);
    await expect(page.locator('#btn-sound-big')).toBeVisible();
    await expect(page.locator('#btn-sound-big')).toHaveText('🔊 Включить звук');
    await expect(page.locator('#btn-sound')).toBeVisible();
  });

  test('sound on: street mix, then «Войти» starts the door + 1.2s crossfade into the bar', async ({
    page,
  }) => {
    const audioRequests: string[] = [];
    page.on('request', (r) => {
      if (/\/audio\//.test(r.url())) audioRequests.push(r.url().split('/').pop()!);
    });
    await page.addInitScript(audioProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');

    await page.locator('#btn-sound-big').click();
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'street', null, {
      timeout: 15_000,
    });
    await page.waitForTimeout(400);
    expect(audioRequests.length).toBe(4);
    const street = await page.evaluate(() => {
      const w = window as unknown as {
        __audio: { contexts: number; ctx: AudioContext; filters: BiquadFilterNode[]; gains: GainNode[] };
      };
      return {
        contexts: w.__audio.contexts,
        state: w.__audio.ctx.state,
        // engine order: filters = [rain, bar]; gains = [master, rain, bar, …]
        rainLp: w.__audio.filters[0]!.frequency.value,
        barLp: w.__audio.filters[1]!.frequency.value,
        rainGain: w.__audio.gains[1]!.gain.value,
        barGain: w.__audio.gains[2]!.gain.value,
      };
    });
    expect(street.rainGain, 'rain is audible on the facade').toBeGreaterThan(0);
    expect(street.barGain, 'the bar is there, but muffled').toBeGreaterThan(0);
    expect(street.contexts).toBe(1);
    expect(street.state).toBe('running');
    expect(street.barLp).toBe(500);
    expect(street.rainLp).toBe(20000);
    expect(street.rainGain).toBeCloseTo(0.9, 2);
    await expect(page.locator('#btn-sound-big')).toBeHidden();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: 'Войти' }).click();
    // the screen goes dark right away (no zoom), the door creaks in the same moment
    await expect(page.locator('.stage')).toHaveClass(/is-dark/, { timeout: 500 });
    expect(await page.evaluate(() => document.documentElement.dataset.sound)).toBe('bar');
    const doorStarts = await page.evaluate(
      () =>
        (window as unknown as { __audio: { starts: unknown[][] } }).__audio.starts.filter(
          (a) => a.length === 2,
        ).length,
    );
    expect(doorStarts).toBe(1);

    await page.waitForTimeout(1700);
    const bar = await page.evaluate(() => {
      const w = window as unknown as {
        __audio: { filters: BiquadFilterNode[]; gains: GainNode[] };
      };
      return {
        rainLp: w.__audio.filters[0]!.frequency.value,
        barLp: w.__audio.filters[1]!.frequency.value,
        rainGain: w.__audio.gains[1]!.gain.value,
        barGain: w.__audio.gains[2]!.gain.value,
      };
    });
    writeFileSync(join(OUT, 'audio-mix.json'), JSON.stringify({ street, bar }, null, 2));
    expect(bar.rainLp).toBeCloseTo(600, 0);
    expect(bar.barLp).toBeCloseTo(20000, -2);
    expect(20 * Math.log10(bar.rainGain / street.rainGain)).toBeCloseTo(-18, 0);
    expect(bar.barGain).toBeLessThan(street.barGain + 0.3);
  });

  test('clink on a correct answer; mute toggle always visible and remembered', async ({ page }) => {
    await page.addInitScript(audioProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await finishSubtitles(page);

    const toggle = page.locator('#btn-sound');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await toggle.click();
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, {
      timeout: 15_000,
    });
    expect(await page.evaluate(() => localStorage.getItem('botobar:sound'))).toBe('on');

    const glass = () =>
      page.evaluate(
        () =>
          (window as unknown as { __audio: { starts: unknown[][] } }).__audio.starts.filter(
            (a) => a.length === 3,
          ).length,
      );
    const before = await glass();
    const order = SCENARIO.orders[0]!;
    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    expect(await glass()).toBe(before + 1);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('botobar:sound'))).toBe('off');
    expect(await page.evaluate(() => document.documentElement.dataset.sound)).toBe('off');

    // remembered: with «on» stored, a reload still creates nothing until the first gesture
    await page.evaluate(() => localStorage.setItem('botobar:sound', 'on'));
    await page.reload();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    expect(await page.evaluate(() => (window as unknown as { __audio: { contexts: number } }).__audio.contexts)).toBe(0);
    await page.locator('.cine__sub').click();
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'street', null, {
      timeout: 15_000,
    });
    expect(await page.evaluate(() => (window as unknown as { __audio: { contexts: number } }).__audio.contexts)).toBe(1);
  });
});

const VIEWPORTS = [
  { name: '1920x1080', width: 1920, height: 1080 },
  { name: '1280x800', width: 1280, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '320x640', width: 320, height: 640 },
];

test.describe('v5.1 · вход затемнением, «Слушаю», «Подать счёт»', () => {
  test('«Войти»: no zoom, screen darkens in 600 ms, then the bartender waits silently', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');

    await page.getByRole('button', { name: 'Войти' }).click();
    const samples = await page.evaluate(
      () =>
        new Promise<{ t: number; tf: string; op: number; dark: boolean; stage: string; listen: boolean }[]>(
          (resolve) => {
            const out: { t: number; tf: string; op: number; dark: boolean; stage: string; listen: boolean }[] = [];
            const t0 = performance.now();
            const tick = () => {
              const stage = document.querySelector<HTMLElement>('.stage')!;
              out.push({
                t: Math.round(performance.now() - t0),
                tf: getComputedStyle(document.querySelector('.stage__frame')!).transform,
                op: Number(getComputedStyle(document.querySelector('.stage__dark')!).opacity),
                dark: stage.classList.contains('is-dark'),
                stage: stage.dataset.stage ?? '',
                listen: !!document.querySelector('#btn-listen'),
              });
              if (performance.now() - t0 < 1600) requestAnimationFrame(tick);
              else resolve(out);
            };
            tick();
          },
        ),
    );
    writeFileSync(join(OUT, 'entrance-fade.json'), JSON.stringify(samples, null, 1));

    expect(samples.every((s) => s.tf === 'none'), 'the frame never scales').toBe(true);
    const fullDark = samples.find((s) => s.op >= 0.99);
    expect(fullDark, 'the screen reaches full black').toBeTruthy();
    expect(fullDark!.t).toBeGreaterThan(450);
    expect(fullDark!.t).toBeLessThan(900);
    const swapped = samples.find((s) => s.listen);
    expect(swapped!.t).toBeGreaterThan(520); // the scene is swapped under the dark, not before it
    expect(swapped!.t).toBeLessThan(900);
    const last = samples[samples.length - 1]!;
    expect(last.dark).toBe(false);
    expect(last.op).toBe(0);

    // the bartender is quiet: waiting picture, no subtitle, only «Слушаю»
    await expect(page.getByRole('button', { name: 'Слушаю' })).toBeVisible();
    await page.waitForTimeout(1200);
    expect(await page.locator('.stage').getAttribute('data-stage')).toBe('final');
    expect(await page.locator('[data-sub] .w').count()).toBe(0);
    expect(await page.locator('[data-sub][data-sub-ready]').count()).toBe(0);
    expect(await page.locator('[data-opt]').count()).toBe(0);

    // the story starts only after the guest's click
    await page.getByRole('button', { name: 'Слушаю' }).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await expect(page.locator('#btn-listen')).toHaveCount(0);
    await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'story');
    expect(await page.locator('[data-sub] .w').count()).toBeGreaterThan(0);
    await finishSubtitles(page);
    await expect(page.locator('[data-opt]')).toHaveCount(4);
  });

  test('reduced motion: no darkening, straight to «Слушаю»', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.getByRole('button', { name: 'Слушаю' })).toBeVisible({ timeout: 400 });
    expect(await page.locator('.stage.is-dark').count()).toBe(0);
  });

  test('«Слушаю» screen: 4 viewports, plaque visible, ≥44 px, not covered, no side scroll', async ({
    page,
  }) => {
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const hash = await seedStage(page, 'entrance');
      await visit(page, hash);
      await page.waitForSelector('[data-sub][data-sub-ready]');
      await page.getByRole('button', { name: 'Войти' }).click();
      await page.waitForSelector('#btn-listen');
      await page.waitForTimeout(1000);
      const m = await page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('#btn-listen')!;
        const r = b.getBoundingClientRect();
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return {
          w: r.width,
          h: r.height,
          inView: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth,
          ok: !!top && b.contains(top),
          sideScroll: document.documentElement.scrollWidth > innerWidth,
          stage: document.querySelector<HTMLElement>('.stage')!.dataset.stage,
        };
      });
      expect(m.stage, vp.name).toBe('final');
      expect(m.h, vp.name).toBeGreaterThanOrEqual(44);
      expect(m.w, vp.name).toBeGreaterThanOrEqual(44);
      expect(m.inView, `${vp.name} plaque fully in view`).toBe(true);
      expect(m.ok, `${vp.name} plaque not covered`).toBe(true);
      expect(m.sideScroll, vp.name).toBe(false);
      await page.screenshot({ path: join(OUT, `${vp.name}-listen.png`) });
    }
  });

  for (const vp of [
    { width: 1280, height: 800 },
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`«Подать счёт»: a real click on the built site plays the clip and reaches the receipt · ${vp.width}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(vp);
      const hash = await seedStage(page, 'final');
      await visitBar(page, hash);
      await finishSubtitles(page);

      const bill = page.getByRole('button', { name: 'Подать счёт' });
      await expect(bill).toBeVisible();
      await bill.scrollIntoViewIfNeeded();
      const box = (await bill.boundingBox())!;
      const x = box.x + box.width / 2;
      const y = box.y + box.height / 2;
      const hit = await page.evaluate(([px, py]) => document.elementFromPoint(px!, py!)?.id, [x, y]);
      expect(hit, 'the plaque is what sits under the pointer').toBe('btn-bill');

      const t0 = Date.now();
      await page.mouse.click(x, y);
      await page.waitForFunction(
        () => {
          const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
          return !!v && !v.hidden && v.currentTime > 0.3 && !v.paused;
        },
        null,
        { timeout: 8000 },
      );
      const playingAt = Date.now() - t0;
      await page.waitForSelector('[data-receipt]', { timeout: 20_000 });
      const receiptAt = Date.now() - t0;
      expect(await page.evaluate(() => JSON.parse(localStorage.getItem('botobar:session:v3')!).billPlayed)).toBe(true);
      await expect(page.getByRole('button', { name: 'Подать счёт' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Сохранить чек (PNG)' })).toBeVisible();
      writeFileSync(
        join(OUT, `bill-click-${vp.width}.json`),
        JSON.stringify({ viewport: vp, playingAfterMs: playingAt, receiptAfterMs: receiptAt }, null, 2),
      );
    });
  }

  const CLIP = /\/bar\/bill_(1280|m)\.(webm|mp4)/;

  test('«Подать счёт»: clip blocked by the network → still reaches the receipt quickly', async ({ page }) => {
    test.setTimeout(40_000);
    await page.route(CLIP, (route) => route.abort());
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'final');
    await visitBar(page, hash);
    await finishSubtitles(page);
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForSelector('[data-receipt]', { timeout: 15_000 });
    expect(Date.now() - t0).toBeLessThan(8000);
  });

  test('«Подать счёт»: clip that never loads → watchdog still reaches the receipt', async ({ page }) => {
    test.setTimeout(60_000);
    await page.route(CLIP, () => {
      /* never answered: the request just hangs */
    });
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'final');
    await visitBar(page, hash);
    await finishSubtitles(page);
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForSelector('[data-receipt]', { timeout: 25_000 });
    expect(Date.now() - t0).toBeLessThan(16_000);
  });
});

test.describe('v6 · вход всегда', () => {
  test('clean browser: the facade is the first screen', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await visit(page, '#/');
    await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'entrance');
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
    await expect(page.locator('[data-opt]')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.dataset.sound)).toBe('off');
  });

  test('filled localStorage (progress, bill, old «entered: true», deep links): the facade is still first, progress is kept', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const cases: { name: string; seed: () => Promise<string> }[] = [
      { name: 'all solved, bill not played (seed has entered: true)', seed: () => seedStage(page, 'final') },
      { name: 'bill played', seed: () => seedStage(page, 'bill') },
      { name: 'order 3 open, deep link', seed: () => seedOrder(page, 3, 'story') },
      { name: 'order 1 mid-story', seed: () => seedStage(page, 'hint') },
    ];
    for (const c of cases) {
      const hash = await c.seed();
      await visit(page, hash);
      await expect(page.locator('.stage'), c.name).toHaveAttribute('data-stage', 'entrance');
      await expect(page.getByRole('button', { name: 'Войти' }), c.name).toBeVisible();
      expect(await page.locator('[data-opt]').count(), c.name).toBe(0);
      expect(await page.evaluate(() => document.documentElement.dataset.sound), c.name).toBe('off');
    }

    // progress is kept: the deep link to order 3 still lands on order 3 after the door
    await seedOrder(page, 3, 'story');
    await visit(page, '#/order/3');
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await page.locator('#btn-enter').click();
    await page.getByRole('button', { name: 'Слушаю' }).click();
    await expect(page.locator('[data-capsule-cap]')).toHaveText(/^Заказ\s3\sиз\s4$/);
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('botobar:session:v3')!));
    expect(stored.entered, '«вошёл» is never stored').toBe(false);
    expect(stored.progress['1'].solved && stored.progress['2'].solved).toBe(true);
  });

  test('«Начать смену заново» → the bartender waits again («Слушаю»)', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'bill');
    await visitBar(page, hash);
    await page.waitForSelector('[data-receipt]');
    await page.getByRole('button', { name: 'Начать смену заново' }).click();
    await expect(page.getByRole('button', { name: 'Слушаю' })).toBeVisible();
    expect(await page.locator('[data-sub] .w').count()).toBe(0);
    await expect(page.locator('[data-capsule-cap]')).toHaveText(/^Заказ\s1\sиз\s4$/);
    await page.getByRole('button', { name: 'Слушаю' }).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await expect(page.locator('[data-opt]').first()).toBeHidden();
  });
});

test.describe('v6 · живое ожидание', () => {
  async function activeLoop(page: Page) {
    return page.evaluate(() => {
      const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
      const v = layer.querySelector('video[data-loop]') as HTMLVideoElement;
      const img = layer.querySelector('img[data-poster]') as HTMLImageElement;
      const vr = v.getBoundingClientRect();
      const ir = img.getBoundingClientRect();
      return {
        src: v.currentSrc,
        t: v.currentTime,
        paused: v.paused,
        loop: v.loop,
        poster: img.currentSrc,
        dx: Math.abs(vr.x - ir.x),
        dy: Math.abs(vr.y - ir.y),
        dw: Math.abs(vr.width - ir.width),
        dh: Math.abs(vr.height - ir.height),
      };
    });
  }

  for (const vp of [
    { width: 1280, height: 800, file: 'final_1280' },
    { width: 390, height: 844, file: 'final_m' },
  ]) {
    test(`after «Войти» the bartender wipes a glass (${vp.file}), poster and video are one frame`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const hash = await seedStage(page, 'entrance');
      await visit(page, hash);
      await enterBar(page, false);
      await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'final');
      await page.waitForFunction(() => {
        const v = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement | null;
        return !!v && v.currentTime > 0.4 && !v.paused;
      }, null, { timeout: 8000 });
      const a = await activeLoop(page);
      expect(a.src).toContain(`${vp.file}.`);
      expect(a.poster).toContain(`${vp.file}.jpg`);
      expect(a.loop).toBe(true);
      expect(Math.max(a.dx, a.dy, a.dw, a.dh), 'poster and video rects match').toBeLessThanOrEqual(1);
      // keeps moving
      const t0 = a.t;
      await page.waitForTimeout(700);
      expect((await activeLoop(page)).t).toBeGreaterThan(t0);
      // and still silent: no subtitle, only «Слушаю»
      expect(await page.locator('[data-sub] .w').count()).toBe(0);
    });
  }

  test('poster and loop frame match (pixel diff) for final', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await enterBar(page, false);
    await page.waitForSelector('.stage__layer.is-on video[data-loop]');
    await page.waitForTimeout(900);
    const result = await page.evaluate(async () => {
      const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
      const img = layer.querySelector('img[data-poster]') as HTMLImageElement;
      const vid = layer.querySelector('video[data-loop]') as HTMLVideoElement;
      if (!img.complete) await new Promise((r) => (img.onload = () => r(null)));
      vid.pause();
      vid.currentTime = 0;
      await new Promise((r) => vid.addEventListener('seeked', () => r(null), { once: true }));
      const w = 160;
      const h = 90;
      const grab = (src: CanvasImageSource) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d')!;
        x.drawImage(src, 0, 0, w, h);
        return x.getImageData(0, 0, w, h).data;
      };
      const a = grab(img);
      const b = grab(vid);
      let sum = 0;
      for (let i = 0; i < a.length; i += 4) {
        sum += Math.abs(a[i]! - b[i]!) + Math.abs(a[i + 1]! - b[i + 1]!) + Math.abs(a[i + 2]! - b[i + 2]!);
      }
      return sum / ((a.length / 4) * 3);
    });
    writeFileSync(join(OUT, 'pixel-diff-final.json'), JSON.stringify({ threshold: 18, meanAbsDiff: result }, null, 2));
    expect(result).toBeLessThanOrEqual(18);
  });

  test('after the bill the loop keeps playing next to the receipt; the bartender does not freeze', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'final');
    await visitBar(page, hash);
    await finishSubtitles(page);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForSelector('[data-receipt]', { timeout: 20_000 });
    await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'final');
    await page.waitForFunction(() => {
      const v = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement | null;
      return !!v && v.currentTime > 0.4 && !v.paused;
    }, null, { timeout: 8000 });
    const a = await activeLoop(page);
    expect(a.src).toContain('final_1280.');
    expect(Math.max(a.dx, a.dy, a.dw, a.dh)).toBeLessThanOrEqual(1);
    await page.waitForTimeout(700);
    expect((await activeLoop(page)).t).toBeGreaterThan(a.t);
    await expect(page.getByRole('button', { name: 'Сохранить чек (PNG)' })).toBeVisible();
  });

  test('reduced motion: waiting shows the poster only', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await enterBar(page, false);
    await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'final');
    const shown = await page.evaluate(() => {
      const layer = document.querySelector('.stage__layer.is-on') as HTMLElement;
      const v = layer.querySelector('video[data-loop]') as HTMLVideoElement;
      return { display: getComputedStyle(v).display, sources: v.querySelectorAll('source').length };
    });
    expect(shown).toEqual({ display: 'none', sources: 0 });
  });
});

test.describe('v6 · субтитры сами', () => {
  /** Waits for the reveal to end (data-sub-dwell set), then for the index to change; returns ms and dwell. */
  async function measureAutoAdvance(page: Page) {
    return page.evaluate(
      () =>
        new Promise<{ dwell: number; len: number; elapsed: number; from: string; to: string }>((resolve, reject) => {
          const host = document.querySelector<HTMLElement>('[data-sub]')!;
          const fail = window.setTimeout(() => reject(new Error('no auto-advance in 20 s')), 20_000);
          const waitDwell = () => {
            if (host.dataset.subDwell) return start();
            window.setTimeout(waitDwell, 20);
          };
          const start = () => {
            const dwell = Number(host.dataset.subDwell);
            const from = host.dataset.subIndex!;
            const len = (host.querySelector('.sub')!.textContent ?? '').length;
            const t0 = performance.now();
            const poll = () => {
              if (host.dataset.subIndex !== from) {
                window.clearTimeout(fail);
                resolve({ dwell, len, elapsed: performance.now() - t0, from, to: host.dataset.subIndex! });
              } else window.setTimeout(poll, 20);
            };
            poll();
          };
          waitDwell();
        }),
    );
  }

  for (const reduced of [false, true]) {
    test(`a subtitle holds for reading time (55 ms/char, min 2.2 s) and changes itself${reduced ? ' · reduced motion' : ''}`, async ({
      page,
    }) => {
      test.setTimeout(45_000);
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 800 });
      const hash = await seedOrder(page, 1, 'story');
      await visitBar(page, hash);
      await page.waitForSelector('[data-sub][data-sub-ready]');
      const m = await measureAutoAdvance(page);
      const expected = Math.max(2200, 55 * m.len);
      expect(Math.abs(m.dwell - expected), `dwell ${m.dwell} vs ${expected} (len ${m.len})`).toBeLessThanOrEqual(55 * 6);
      expect(m.elapsed).toBeGreaterThanOrEqual(m.dwell - 150);
      expect(m.elapsed).toBeLessThanOrEqual(m.dwell + 600);
      expect([m.from, m.to]).toEqual(['1', '2']);
      writeFileSync(join(OUT, `subtitle-dwell${reduced ? '-reduced' : ''}.json`), JSON.stringify(m, null, 2));
    });
  }

  test('with no input at all the story runs to the last subtitle and the options appear', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await expect(page.locator('[data-opt]').first()).toBeHidden();
    await expect(page.locator('[data-opt]').first()).toBeVisible({ timeout: 40_000 });
    await expect(page.locator('[data-sub]')).toHaveAttribute('data-sub-done', '1');
  });

  test('hover pauses the auto-advance, leaving resumes it', async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await page.locator('[data-sub] .sub').hover();
    await expect(page.locator('[data-sub]')).toHaveAttribute('data-sub-paused', '1');
    await page.waitForTimeout(3600); // longer than the minimum 2.2 s
    expect(await page.locator('[data-sub]').getAttribute('data-sub-index')).toBe('1');
    await page.mouse.move(5, 5);
    await expect(page.locator('[data-sub]')).not.toHaveAttribute('data-sub-paused', '1');
    await expect(page.locator('[data-sub]')).toHaveAttribute('data-sub-index', '2', { timeout: 10_000 });
  });

  test('keyboard focus on the subtitle pauses it too', async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      if (await page.evaluate(() => document.activeElement?.hasAttribute('data-sub-next') ?? false)) break;
    }
    expect(await page.evaluate(() => document.activeElement?.hasAttribute('data-sub-next'))).toBe(true);
    await expect(page.locator('[data-sub]')).toHaveAttribute('data-sub-paused', '1');
    await page.waitForTimeout(3600);
    expect(await page.locator('[data-sub]').getAttribute('data-sub-index')).toBe('1');
  });

  test('«Дальше ›» and the «N/M» counter; no ▸; one subtitle has no controls', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const count = Number(await page.locator('[data-sub]').getAttribute('data-sub-count'));
    expect(count).toBeGreaterThanOrEqual(2);
    await expect(page.locator('[data-sub-pos]')).toHaveText(`1/${count}`);
    const next = page.getByRole('button', { name: 'Дальше ›' });
    await expect(next).toBeVisible();
    // «Дальше ›» is a plaque, ≥44 px, and sits to the right of the subtitle text on wide screens
    const geo = await page.evaluate(() => {
      const b = document.querySelector<HTMLElement>('[data-sub-next]')!.getBoundingClientRect();
      const t = document.querySelector<HTMLElement>('.sub:not(.sub--probe)')!.getBoundingClientRect();
      return { h: b.height, w: b.width, bLeft: b.left, tRight: t.right };
    });
    expect(geo.h).toBeGreaterThanOrEqual(44);
    expect(geo.bLeft).toBeGreaterThanOrEqual(geo.tRight - 1);
    await next.click();
    await expect(page.locator('[data-sub]')).toHaveAttribute('data-sub-index', '2');
    await expect(page.locator('[data-sub-pos]')).toHaveText(`2/${count}`);
    await finishSubtitles(page);
    await expect(page.getByRole('button', { name: 'Дальше ›' })).toBeHidden();
    await expect(page.locator('[data-sub-pos]')).toHaveText(`${count}/${count}`);
    expect(await page.locator('.cine__sub').innerText()).not.toContain('▸');
    expect(await page.locator('[data-sub-next]').count()).toBe(1);

    // order 3 fits one subtitle on desktop: no controls at all
    const hash3 = await seedOrder(page, 3, 'story');
    await visitBar(page, hash3);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    expect(await page.locator('[data-sub]').getAttribute('data-sub-count')).toBe('1');
    await expect(page.locator('[data-sub-nav]')).toBeHidden();
  });

  test('mobile: counter and «Дальше ›» sit under the text, inside the screen', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const geo = await page.evaluate(() => {
      const b = document.querySelector<HTMLElement>('[data-sub-next]')!.getBoundingClientRect();
      const t = document.querySelector<HTMLElement>('.sub:not(.sub--probe)')!.getBoundingClientRect();
      return { bTop: b.top, tBottom: t.bottom, right: b.right, h: b.height, vw: innerWidth };
    });
    expect(geo.bTop).toBeGreaterThanOrEqual(geo.tBottom - 1);
    expect(geo.right).toBeLessThanOrEqual(geo.vw);
    expect(geo.h).toBeGreaterThanOrEqual(44);
  });
});
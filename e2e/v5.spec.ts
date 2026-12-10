import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCENARIO, correctOption } from '../src/data/scenario';
import {
  audioProbeInit,
  contrastRatio,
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

  test('subtitle: Literata ≥19px (24 desktop, 20 mobile, 19 up to 360 px), centered in lower third, brass label', async ({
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
      expect(m.fontSize).toBe(mobile ? (vp.width <= 360 ? 19 : 20) : 24);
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

  test('every story and answer text is one whole phrase (≤3 lines on desktop, ≤7 on a phone)', async ({ page }) => {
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
          expect(maxLines, `${vp.width} order ${orderId} ${mode}`).toBeLessThanOrEqual(vp.width >= 1024 ? 3 : 7);
          expect(count, `${vp.width} order ${orderId} ${mode}: whole text in one phrase`).toBe(1);
        }
      }
    }
    writeFileSync(join(OUT, 'subtitle-chunks.json'), JSON.stringify(rows, null, 2));
    // eslint-disable-next-line no-console
    console.log('SUBTITLE_CHUNKS', JSON.stringify(rows));
  });

  test('next on tap, Space and →; options only after the last phrase; word-by-word', async ({
    page,
  }) => {
    // after a wrong answer the bartender says the reply and then the hint: two phrases
    await page.setViewportSize({ width: 320, height: 640 });
    const hash = await seedStage(page, 'hint');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const count = Number(
      await page.evaluate(() => document.querySelector<HTMLElement>('[data-sub]')!.dataset.subCount),
    );
    expect(count).toBeGreaterThanOrEqual(2);

    // word by word: right after the first phrase starts, not every word is visible yet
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
    // Space: first finishes the reveal, then goes to the next phrase (one or two presses)
    for (let i = 0; i < 2 && (await idx()) === 1; i += 1) await page.keyboard.press('Space');
    expect(await idx()).toBe(2);
    if (count > 2) {
      await page.keyboard.press('ArrowRight'); // finishes the reveal or goes on
      if ((await idx()) === 2) await page.keyboard.press('ArrowRight');
      expect(await idx()).toBe(3);
    }
    // a tap on the text of a finished phrase also goes on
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

test.describe('v7 · варианты ответа и кнопки: строки бар-меню', () => {
  test('options are numbered menu lines, not wood plaques; hover draws a line and nothing jumps', async ({
    page,
  }) => {
    await open(page, 'story');
    const info = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-opt]')!;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      return {
        font: cs.fontFamily,
        size: parseFloat(cs.fontSize),
        image: cs.backgroundImage,
        bgSize: cs.backgroundSize,
        radius: parseFloat(cs.borderTopLeftRadius),
        marker: getComputedStyle(el, '::before').content,
        h: r.height,
        color: cs.color,
      };
    });
    expect(info.font).toContain('Literata');
    expect(info.size).toBeGreaterThanOrEqual(18);
    expect(info.image).not.toContain('wood');
    expect(info.radius).toBeLessThanOrEqual(2);
    expect(info.marker).toContain('upper-roman');
    expect(info.h).toBeGreaterThanOrEqual(44);
    expect(info.bgSize).toContain('0%');

    const opt = page.locator('[data-opt]').nth(1);
    const before = await opt.boundingBox();
    await opt.hover();
    await page.waitForTimeout(350);
    const after = await opt.boundingBox();
    expect(after).toEqual(before);
    const hovered = await opt.evaluate((el) => getComputedStyle(el).backgroundSize);
    expect(hovered).toContain('100%');
    // letters keep a high contrast on the dark bar
    const ratio = contrastRatio(info.color, 'rgb(8, 5, 3)');
    expect(ratio).toBeGreaterThanOrEqual(7);
  });

  test('every option and button is at least 44px, not covered, the same dark brass style', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      for (const stage of ['entrance', 'story', 'yes', 'bill'] as StageName[]) {
        await open(page, stage, vp);
        const bad = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('.plaque'))
            .filter((el) => getComputedStyle(el).visibility !== 'hidden' && !el.hidden)
            .map((el) => {
              const r = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              return {
                name: (el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 30),
                w: Math.round(r.width),
                h: Math.round(r.height),
                wood: cs.backgroundImage.includes('wood'),
              };
            })
            .filter((p) => p.w < 44 || p.h < 44 || p.wood),
        );
        expect(bad, `${vp.width} ${stage}`).toEqual([]);
        // nothing paints over them: the button is what you hit at its centre
        const covered = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('.plaque'))
            .filter((el) => getComputedStyle(el).visibility !== 'hidden' && !el.hidden)
            .map((el) => {
              const r = el.getBoundingClientRect();
              const x = r.left + r.width / 2;
              const y = r.top + r.height / 2;
              const inView = x >= 0 && x <= innerWidth && y >= 0 && y <= innerHeight;
              const top = document.elementFromPoint(x, y);
              return {
                name: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24),
                inView,
                ok: !!top && el.contains(top),
              };
            })
            .filter((p) => p.inView && !p.ok),
        );
        expect(covered, `${vp.width} ${stage}: buttons covered by other layers`).toEqual([]);
      }
    }
  });
});

test.describe('v7 · прогресс: четыре стопки на полке', () => {
  test('four shot glasses on a shelf + «Заказ N из 4»; solved ones are poured; no old dots', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 320, height: 640 },
    ]) {
      for (const orderId of [1, 3, 4] as const) {
        await page.setViewportSize(vp);
        const hash = await seedOrder(page, orderId, 'story');
        await visitBar(page, hash);
        await page.waitForSelector('[data-capsule]');
        const cap = await page.evaluate(() => {
          const c = document.querySelector('[data-capsule]') as HTMLElement;
          const frame = document.querySelector('.stage__frame')!.getBoundingClientRect();
          const cr = c.getBoundingClientRect();
          const fill = (el: Element) => {
            const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(el).transform);
            return m ? Number(m[1]!.split(',')[3]) : 1;
          };
          return {
            text: (c.querySelector('[data-capsule-cap]')!.textContent || '').replace(/\u00a0/g, ' '),
            glasses: c.querySelectorAll('.shot').length,
            shelf: c.querySelectorAll('.capsule__shelf').length,
            oldDots: document.querySelectorAll('.dot, .capsule__line').length,
            done: c.querySelectorAll('.shot.is-done').length,
            current: Array.from(c.querySelectorAll<HTMLElement>('.shot.is-current')).map((s) => s.dataset.dot),
            fills: Array.from(c.querySelectorAll('.shot__liq')).map(fill),
            centerX: cr.left + cr.width / 2,
            frameCenterX: frame.left + frame.width / 2,
            inView: cr.left >= 0 && cr.right <= innerWidth,
          };
        });
        const tag = `${vp.width} · order ${orderId}`;
        expect(cap.text, tag).toBe(`Заказ ${orderId} из 4`);
        expect(cap.glasses, tag).toBe(4);
        expect(cap.shelf, tag).toBe(1);
        expect(cap.oldDots, tag).toBe(0);
        expect(cap.done, tag).toBe(orderId - 1);
        expect(cap.current, tag).toEqual([String(orderId)]);
        // poured glasses are full, the others empty
        cap.fills.forEach((f, i) => {
          if (i < orderId - 1) expect(f, `${tag} glass ${i + 1} poured`).toBeGreaterThan(0.95);
          else expect(f, `${tag} glass ${i + 1} empty`).toBeLessThan(0.05);
        });
        expect(Math.abs(cap.centerX - cap.frameCenterX), tag).toBeLessThanOrEqual(2);
        expect(cap.inView, tag).toBe(true);
        const body = (await page.locator('body').innerText()).replace(/\u00a0/g, ' ');
        expect(body).not.toMatch(/^Заказ \d$/m);
      }
    }
  });

  test('a solved order pours its glass in 600 ms', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await finishSubtitles(page);
    const order = SCENARIO.orders[0]!;
    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('.shot.is-fresh');
    const anim = await page.evaluate(() => {
      const liq = document.querySelector('.shot.is-fresh .shot__liq')!;
      const cs = getComputedStyle(liq);
      return { duration: cs.animationDuration, name: cs.animationName };
    });
    expect(anim).toEqual({ duration: '0.6s', name: 'shot-pour' });
    await page.waitForTimeout(800);
    const d = await page.evaluate(() => {
      const m = /matrix\(([^)]+)\)/.exec(
        getComputedStyle(document.querySelector('.shot[data-dot="1"] .shot__liq')!).transform,
      );
      return m ? Number(m[1]!.split(',')[3]) : 1;
    });
    expect(d).toBeGreaterThan(0.95);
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
    await expect(page.getByRole('button', { name: 'Поделиться чеком' })).toBeVisible();
    const cap = (await page.locator('[data-capsule-cap]').textContent())!.replace(/\u00a0/g, ' ');
    expect(cap).toBe('Заказ 4 из 4');
  });

  test('mobile: picture on top, text and answers below it, nothing over the bartender, nothing clipped', async ({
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
          const cine = document.querySelector('.cine') as HTMLElement;
          const cr = cine.getBoundingClientRect();
          const plaques = Array.from(document.querySelectorAll<HTMLElement>('.plaque')).filter(
            (el) =>
              getComputedStyle(el).visibility !== 'hidden' &&
              getComputedStyle(el).display !== 'none' &&
              !el.closest('.hud'),
          );
          const inter = (a: DOMRect, b: DOMRect) =>
            a.bottom > b.top + 1 && a.top < b.bottom - 1 && a.right > b.left + 1 && a.left < b.right - 1;
          // any UI box intersecting the picture?
          const ui = plaques.map((el) => el.getBoundingClientRect()).concat(cap ? [cap.getBoundingClientRect()] : []);
          const overScene = ui.filter((r) => inter(r, sr)).length;
          // the options never overlap the subtitle text
          const sub = document.querySelector('.sub:not(.sub--probe)') as HTMLElement | null;
          const subR = sub?.getBoundingClientRect();
          const opts = Array.from(document.querySelectorAll<HTMLElement>('[data-opt]')).filter(
            (el) => getComputedStyle(el).visibility !== 'hidden',
          );
          const overSub = subR && sub!.textContent ? opts.filter((o) => inter(o.getBoundingClientRect(), subR)).length : 0;
          const last = plaques[plaques.length - 1]!;
          last.scrollIntoView({ block: 'end', behavior: 'instant' as ScrollBehavior });
          const lr = last.getBoundingClientRect();
          const cr2 = cine.getBoundingClientRect();
          const doc = document.documentElement;
          return {
            sceneW: sr.width,
            sceneH: sr.height,
            sceneBottom: sr.bottom,
            minScene: Math.min(innerWidth * 0.48, innerHeight * 0.26),
            overScene,
            overSub,
            cineTop: cr.top,
            cineBottom: cr.bottom,
            vh: innerHeight,
            lastReachable: lr.bottom <= cr2.bottom + 2 && lr.top >= cr2.top - 2,
            hScroll: doc.scrollWidth > doc.clientWidth + 1,
            lastName: (last.textContent || '').trim().slice(0, 24),
          };
        });
        rows.push({ vp: `${vp.width}x${vp.height}`, stage, ...m });
        const tag = `${vp.width} ${stage}`;
        expect(m.sceneW, tag).toBeGreaterThanOrEqual(vp.width - 1);
        expect(m.sceneH, tag).toBeGreaterThanOrEqual(m.minScene - 2);
        expect(m.overScene, `${tag}: UI over the bartender`).toBe(0);
        expect(m.overSub, `${tag}: options over the subtitle`).toBe(0);
        expect(m.cineTop, tag).toBeGreaterThanOrEqual(m.sceneBottom - 1);
        expect(m.cineBottom, tag).toBeLessThanOrEqual(m.vh + 1);
        expect(m.lastReachable, `${tag}: last button ${m.lastName}`).toBe(true);
        expect(m.hScroll, tag).toBe(false);
      }
    }
    writeFileSync(join(OUT, 'mobile-metrics.json'), JSON.stringify(rows, null, 2));
    // eslint-disable-next-line no-console
    console.log('MOBILE_METRICS', JSON.stringify(rows));
  });

  test('mobile: all four answers are on screen right under the subtitle (390×844)', async ({ page }) => {
    await open(page, 'story', { width: 390, height: 844 });
    const m = await page.evaluate(() => {
      const sub = document.querySelector('.sub:not(.sub--probe)')!.getBoundingClientRect();
      return {
        subBottom: sub.bottom,
        opts: Array.from(document.querySelectorAll<HTMLElement>('[data-opt]')).map((o) => {
          const r = o.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        }),
        vh: innerHeight,
      };
    });
    expect(m.opts).toHaveLength(4);
    for (const o of m.opts) {
      expect(o.top).toBeGreaterThanOrEqual(m.subBottom - 1);
      expect(o.bottom).toBeLessThanOrEqual(m.vh + 1);
    }
  });

  test('mobile: no empty zone at the bottom on «Слушаю» and on the receipt', async ({ page }) => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      // «Слушаю»
      await page.setViewportSize(vp);
      const hash = await seedStage(page, 'entrance');
      await visit(page, hash);
      await enterBar(page, false);
      await page.waitForSelector('#btn-listen');
      await page.waitForTimeout(900);
      const listen = await page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('#btn-listen')!.getBoundingClientRect();
        const scene = document.querySelector('.stage__layer.is-on')!.getBoundingClientRect();
        return { gap: innerHeight - b.bottom, sceneH: scene.height, vh: innerHeight };
      });
      expect(listen.gap, `${vp.width} «Слушаю»: gap under the button`).toBeLessThanOrEqual(64);
      expect(listen.gap).toBeGreaterThanOrEqual(0);
      // the picture takes everything the button does not need
      expect(listen.sceneH, `${vp.width} «Слушаю»: picture`).toBeGreaterThan(listen.vh * 0.6);

      // receipt
      await page.setViewportSize(vp);
      const hash2 = await seedStage(page, 'bill');
      await visitBar(page, hash2);
      await page.waitForSelector('[data-receipt]');
      await page.waitForFunction(() => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1', null, {
        timeout: 8000,
      });
      const rec = await page.evaluate(() => {
        const cine = document.querySelector('.cine') as HTMLElement;
        const cr = cine.getBoundingClientRect();
        const content = Array.from(cine.querySelectorAll<HTMLElement>('.receipt, .plaque'))
          .filter((el) => getComputedStyle(el).visibility !== 'hidden')
          .map((el) => el.getBoundingClientRect().bottom);
        const scene = document.querySelector('.stage__layer.is-on')!.getBoundingClientRect();
        return {
          gap: cr.bottom - Math.max(...content),
          vh: innerHeight,
          cineBottom: cr.bottom,
          sceneH: scene.height,
          minScene: Math.min(innerWidth * 0.48, innerHeight * 0.26),
        };
      });
      expect(rec.cineBottom, `${vp.width} receipt: text area reaches the bottom`).toBeGreaterThanOrEqual(rec.vh - 1);
      expect(rec.gap, `${vp.width} receipt: nothing but padding under the last button`).toBeLessThanOrEqual(40);
      expect(rec.sceneH, `${vp.width} receipt: the picture stays`).toBeGreaterThanOrEqual(rec.minScene - 2);
    }
  });

  test('desktop: UI does not cover the bartender face', async ({ page }) => {
    // Face band of story_1280.jpg ≈ x 52–70 %, y 6–45 % of the frame. The progress shelf is
    // specified top-centre: it may touch the hair, but must stay above the eyes.
    await open(page, 'story', { width: 1920, height: 1080 });
    const hit = await page.evaluate(() => {
      const f = document.querySelector('.stage__frame')!.getBoundingClientRect();
      const face = {
        l: f.left + f.width * 0.52,
        r: f.left + f.width * 0.7,
        t: f.top + f.height * 0.06,
        b: f.top + f.height * 0.45,
      };
      const boxes = Array.from(document.querySelectorAll<HTMLElement>('.plaque, .cine__sub'))
        .filter((el) => getComputedStyle(el).visibility !== 'hidden')
        .map((el) => ({ name: el.className, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.right > face.l && r.left < face.r && r.bottom > face.t && r.top < face.b);
      const cap = document.querySelector('[data-capsule]')!.getBoundingClientRect();
      return { boxes: boxes.map((b) => b.name), capBottomPct: (cap.bottom - f.top) / f.height };
    });
    expect(hit.boxes).toEqual([]);
    expect(hit.capBottomPct).toBeLessThanOrEqual(0.14);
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
    await expect(page.locator('#btn-sound-big')).toHaveCount(0);
    await expect(page.locator('#btn-sound')).toBeVisible();
    await expect(page.locator('.hud__r #btn-sound')).toHaveCount(1);
  });

  test('sound on: «Войти» starts audio + door + 1.2s crossfade into the bar', async ({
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

    // «Войти» is the first gesture: sound starts and the door opens in one click
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.locator('.stage')).toHaveClass(/is-dark/, { timeout: 800 });
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, {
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
        rainLp: w.__audio.filters[0]!.frequency.value,
        barLp: w.__audio.filters[1]!.frequency.value,
        rainGain: w.__audio.gains[1]!.gain.value,
        barGain: w.__audio.gains[2]!.gain.value,
      };
    });
    // already inside: rain is muffled, bar is open — sample the mix after the crossfade starts
    expect(street.contexts).toBe(1);
    expect(street.state).toBe('running');
    await expect(page.locator('#btn-sound-big')).toHaveCount(0);
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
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
    writeFileSync(join(OUT, 'audio-mix.json'), JSON.stringify({ afterEnter: street, afterFade: bar }, null, 2));
    expect(bar.rainLp).toBeCloseTo(600, 0);
    expect(bar.barLp).toBeCloseTo(20000, -2);
    expect(bar.rainGain, 'rain is muffled inside').toBeLessThan(0.4);
    expect(bar.barGain, 'bar chatter is open').toBeGreaterThan(0.2);
  });

  test('clink on a correct answer; mute toggle always visible and remembered', async ({ page }) => {
    await page.addInitScript(audioProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await finishSubtitles(page);

    const toggle = page.locator('#btn-sound');
    await expect(toggle).toBeVisible();
    // «Войти» already turned sound on
    await expect(toggle).toHaveAttribute('aria-pressed', 'true');
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, {
      timeout: 15_000,
    });
    expect(await page.evaluate(() => localStorage.getItem('botobar:sound'))).not.toBe('off');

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
      await expect(page.getByRole('button', { name: 'Подать счёт' })).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Поделиться чеком' })).toBeVisible();
      expect(await page.evaluate(() => localStorage.getItem('botobar:session:v3'))).toBeNull();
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

  test('old localStorage and deep links: facade first, and a reload forgets the shift', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    // poison storage the way an old build would have left it
    await page.addInitScript(() => {
      localStorage.setItem(
        'botobar:session:v3',
        JSON.stringify({
          schemaVersion: 3,
          entered: true,
          billPlayed: true,
          orderOrder: [1, 2, 3, 4],
          progress: {},
          startedAtMs: Date.now(),
        }),
      );
    });
    await visit(page, '#/order/3');
    await expect(page.locator('.stage')).toHaveAttribute('data-stage', 'entrance');
    await expect(page.getByRole('button', { name: 'Войти' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('botobar:session:v3'))).toBeNull();

    // seed for this tab only: after the door, order 3 is open — a full reload would lose it
    await seedOrder(page, 3, 'story');
    await visit(page, '#/order/3');
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await page.locator('#btn-enter').click();
    await page.getByRole('button', { name: 'Слушаю' }).click();
    await expect(page.locator('[data-capsule-cap]')).toHaveText(/^Заказ\s3\sиз\s4$/);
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
    await expect(page.getByRole('button', { name: 'Поделиться чеком' })).toBeVisible();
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

test.describe('v7 · субтитры: только по касанию', () => {
  for (const vp of [
    { width: 390, height: 844 },
    { width: 320, height: 640 },
  ]) {
    test(`no auto-advance; «→» sits under the text, centered, never wraps · ${vp.width}`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(vp);
      const hash = await seedStage(page, 'hint'); // reply + hint = two phrases
      await visitBar(page, hash);
      await page.waitForSelector('[data-sub][data-sub-ready]');
      const host = page.locator('[data-sub]');
      const count = Number(await host.getAttribute('data-sub-count'));
      expect(count).toBeGreaterThanOrEqual(2);

      // wait for the reveal of phrase 1 to end: «→» appears
      const next = page.locator('[data-sub-next]');
      await expect(next).toBeVisible();
      const geo = await page.evaluate(() => {
        const b = document.querySelector<HTMLElement>('[data-sub-next]')!;
        const sign = b.querySelector('span') ?? b;
        const br = b.getBoundingClientRect();
        const t = document.querySelector<HTMLElement>('.sub:not(.sub--probe)')!.getBoundingClientRect();
        const range = document.createRange();
        // measure the glyph itself — selectNodeContents(button) can yield 2 boxes (button + span)
        range.selectNodeContents(sign);
        return {
          bTop: br.top,
          tBottom: t.bottom,
          bCenter: br.left + br.width / 2,
          tCenter: t.left + t.width / 2,
          right: br.right,
          left: br.left,
          w: br.width,
          h: br.height,
          nowrap: getComputedStyle(b).whiteSpace,
          textLines: range.getClientRects().length,
          text: (sign.textContent || '').trim(),
        };
      });
      expect(geo.text).toBe('→');
      expect(geo.bTop, 'under the text').toBeGreaterThanOrEqual(geo.tBottom - 1);
      expect(Math.abs(geo.bCenter - geo.tCenter), 'centered under the text').toBeLessThanOrEqual(2);
      expect(geo.left).toBeGreaterThanOrEqual(0);
      expect(geo.right).toBeLessThanOrEqual(vp.width);
      expect(geo.w).toBeGreaterThanOrEqual(44);
      expect(geo.h).toBeGreaterThanOrEqual(36);
      expect(geo.nowrap).toBe('nowrap');
      expect(geo.textLines, 'the sign is on one line').toBe(1);

      // nobody touches the screen: the phrase stays (longer than the old reading dwell)
      await page.waitForTimeout(5200);
      await expect(host).toHaveAttribute('data-sub-index', '1');

      // «→» goes on
      await next.click();
      await expect(host).toHaveAttribute('data-sub-index', '2');
      // a tap on the text goes on too, once the phrase is fully shown
      if (count > 2) {
        await expect(next).toBeVisible();
        await page.locator('.sub:not(.sub--probe)').click();
        await expect(host).toHaveAttribute('data-sub-index', '3');
      }

      // the last phrase hangs until the guest answers
      await finishSubtitles(page);
      await expect(host).toHaveAttribute('data-sub-index', String(count));
      await expect(host).toHaveAttribute('data-sub-done', '1');
      const lastText = await page.locator('.sub:not(.sub--probe)').innerText();
      await expect(page.locator('[data-opt]').first()).toBeVisible();
      await page.waitForTimeout(5200);
      await expect(host).toHaveAttribute('data-sub-index', String(count));
      expect(await page.locator('.sub:not(.sub--probe)').innerText()).toBe(lastText);
      await expect(page.locator('[data-opt]').first()).toBeVisible();
      await expect(next).toBeHidden();
    });
  }

  test('desktop: a one-phrase subtitle has no «→»; it hangs until the answer', async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const host = page.locator('[data-sub]');
    expect(await host.getAttribute('data-sub-count')).toBe('1');
    await expect(page.locator('[data-sub-next]')).toBeHidden();
    await expect(page.locator('[data-opt]').first()).toBeVisible({ timeout: 10_000 });
    const text = await page.locator('.sub:not(.sub--probe)').innerText();
    await page.waitForTimeout(5200);
    expect(await page.locator('.sub:not(.sub--probe)').innerText()).toBe(text);
    await expect(host).toHaveAttribute('data-sub-index', '1');
  });

  test('reduced motion: phrase is shown at once, still no auto-advance', async ({ page }) => {
    test.setTimeout(45_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = await seedStage(page, 'hint');
    await visitBar(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const host = page.locator('[data-sub]');
    await expect(page.locator('[data-sub-next]')).toBeVisible();
    await page.waitForTimeout(5200);
    await expect(host).toHaveAttribute('data-sub-index', '1');
  });

  test('the entrance has no «БАРМЕН» caption', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'entrance');
    await visit(page, hash);
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await expect(page.locator('.sub:not(.sub--probe)')).toHaveText(
      new RegExp(SCENARIO.entranceLine.slice(0, 6)),
    );
    await expect(page.locator('.cine__label')).toBeHidden();
    expect(await page.locator('body').innerText()).not.toMatch(/бармен/i);
  });
});

function mumbleProbeInit(): void {
  /* eslint-disable @typescript-eslint/no-explicit-any */
  const w = window as any;
  w.__mumble = [] as number[];
  const proto = (window.BaseAudioContext || window.AudioContext).prototype as any;
  const orig = proto.createOscillator;
  proto.createOscillator = function (this: unknown, ...args: unknown[]) {
    const osc = orig.apply(this, args);
    const set = osc.frequency.setValueAtTime.bind(osc.frequency);
    osc.frequency.setValueAtTime = (v: number, t: number) => {
      if (osc.type === 'sawtooth') w.__mumble.push(v);
      return set(v, t);
    };
    return osc;
  };
}

test.describe('v7 · чек: три статуса и печать построчно', () => {
  async function seedReceipt(page: Page) {
    const mk = (
      orderId: number,
      extra: { tried: string[]; hint: boolean; first: boolean },
    ) => ({
      orderId,
      triedWrongIds: extra.tried,
      hintOpened: extra.hint,
      solved: true,
      firstTry: extra.first,
      lastReply: null,
      stage: 'yes',
    });
    const state = {
      schemaVersion: 3,
      entered: true,
      orderOrder: [1, 2, 3, 4],
      progress: {
        1: mk(1, { tried: [], hint: false, first: true }),
        2: mk(2, { tried: ['o2-a'], hint: false, first: false }),
        3: mk(3, { tried: ['o3-a', 'o3-b'], hint: true, first: false }),
        4: mk(4, { tried: [], hint: false, first: true }),
      },
      startedAtMs: Date.now(),
      billPlayed: true,
    };
    await page.addInitScript((value) => {
      (window as unknown as { __BOTOBAR_SEED__: unknown }).__BOTOBAR_SEED__ = value;
    }, state);
  }

  test('the receipt says «с первого раза» / «со второго раза» / «с подсказкой» per order', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedReceipt(page);
    await visitBar(page, '#/final');
    await page.waitForSelector('[data-receipt]');
    await page.waitForFunction(() => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1', null, {
      timeout: 10_000,
    });
    const lines = (await page.locator('.receipt__order').allInnerTexts()).map((s) => s.replace(/\u00a0|\u00ad/g, ' '));
    expect(lines).toHaveLength(4);
    expect(lines[0]).toMatch(/с первого раза/);
    expect(lines[1]).toMatch(/со второго раза/);
    expect(lines[2]).toMatch(/с подсказкой/);
    expect(lines[3]).toMatch(/с первого раза/);
    expect(lines[1]).not.toMatch(/с первого раза|с подсказкой/);
    expect(lines[2]).not.toMatch(/с первого раза|со второго раза/);
  });

  test('the till prints line by line; the paper does not jump', async ({ page }) => {
    test.setTimeout(45_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    await seedReceipt(page);
    await visitBar(page, '#/final');
    await page.waitForSelector('[data-receipt]');
    const samples = await page.evaluate(
      () =>
        new Promise<{ printed: number[]; total: number; h0: number; h1: number; visible0: number }>((resolve) => {
          const r = document.querySelector<HTMLElement>('[data-receipt]')!;
          const total = Number(r.dataset.lines);
          // offsetHeight = layout box (ignores the rise clip-path/transform); the paper must not reflow
          const h0 = r.offsetHeight;
          const visible0 = r.querySelectorAll('.is-printed').length;
          const printed: number[] = [];
          const tick = () => {
            printed.push(Number(r.dataset.printed));
            if (r.dataset.printDone === '1') {
              resolve({ printed, total, h0, h1: r.offsetHeight, visible0 });
            } else window.setTimeout(tick, 80);
          };
          tick();
        }),
    );
    expect(samples.total).toBeGreaterThanOrEqual(8);
    expect(samples.printed[0]).toBeLessThan(samples.total);
    for (let i = 1; i < samples.printed.length; i += 1) {
      expect(samples.printed[i]!).toBeGreaterThanOrEqual(samples.printed[i - 1]!);
    }
    expect(new Set(samples.printed).size, 'lines appear one after another').toBeGreaterThanOrEqual(4);
    expect(samples.printed.at(-1)).toBe(samples.total);
    expect(Math.abs(samples.h1 - samples.h0), 'paper height stays').toBeLessThanOrEqual(1);
  });

  test('reduced motion: the receipt is printed at once', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 390, height: 844 });
    await seedReceipt(page);
    await visitBar(page, '#/final');
    await page.waitForSelector('[data-receipt]');
    const r = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-receipt]')!;
      return { printed: el.dataset.printed, lines: el.dataset.lines, done: el.dataset.printDone };
    });
    expect(r.printed).toBe(r.lines);
    expect(r.done).toBe('1');
  });

  test('mobile receipt: finished paper + buttons, screenshot', async ({ page }) => {
    for (const vp of [
      { width: 390, height: 844 },
      { width: 320, height: 640 },
    ]) {
      await page.setViewportSize(vp);
      await seedReceipt(page);
      await visitBar(page, '#/final');
      await page.waitForFunction(() => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1', null, {
        timeout: 10_000,
      });
      await page.waitForTimeout(300);
      await page.screenshot({ path: join(OUT, `${vp.width}x${vp.height}-receipt.png`) });
    }
  });
});

test.describe('v8 · счёт: кадры ролика реально меняются', () => {
  test('stage screenshots during the bill clip differ (not just currentTime)', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedStage(page, 'final');
    await visitBar(page, hash);
    await finishSubtitles(page);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForFunction(
      () => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
        return !!v && !v.hidden && v.readyState >= 2 && v.currentTime > 0.05 && !v.paused;
      },
      null,
      { timeout: 8000 },
    );

    const sample = async (tag: string) => {
      const shot = await page.locator('.stage__frame').screenshot({ type: 'png' });
      writeFileSync(join(OUT, `bill-frame-${tag}.png`), shot);
      const pixels = await page.evaluate(() => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]')!;
        const w = 160;
        const h = 90;
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const x = c.getContext('2d')!;
        x.drawImage(v, 0, 0, w, h);
        return Array.from(x.getImageData(0, 0, w, h).data);
      });
      const t = await page.evaluate(() => document.querySelector<HTMLVideoElement>('video[data-bill]')!.currentTime);
      return { shot, pixels, t };
    };

    await page.screenshot({ path: join(OUT, 'bill-mid-1280.png') });
    const a = await sample('a');
    await page.waitForFunction(
      (prev) => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
        return !!v && v.currentTime > prev + 0.45;
      },
      a.t,
      { timeout: 8000 },
    );
    const b = await sample('b');
    await page.waitForFunction(
      (prev) => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
        return !!v && v.currentTime > prev + 0.45;
      },
      b.t,
      { timeout: 8000 },
    );
    const c = await sample('c');

    const meanAbs = (p: number[], q: number[]) => {
      let sum = 0;
      let n = 0;
      for (let i = 0; i < p.length; i += 4) {
        sum += Math.abs(p[i]! - q[i]!) + Math.abs(p[i + 1]! - q[i + 1]!) + Math.abs(p[i + 2]! - q[i + 2]!);
        n += 3;
      }
      return sum / n;
    };
    const ab = meanAbs(a.pixels, b.pixels);
    const bc = meanAbs(b.pixels, c.pixels);
    const ac = meanAbs(a.pixels, c.pixels);
    writeFileSync(
      join(OUT, 'bill-frame-diff.json'),
      JSON.stringify({ ab, bc, ac, times: [a.t, b.t, c.t], shotBytes: [a.shot.length, b.shot.length, c.shot.length] }, null, 2),
    );
    expect(ab, 'frames a→b must differ').toBeGreaterThan(2);
    expect(bc, 'frames b→c must differ').toBeGreaterThan(2);
    expect(ac, 'frames a→c must differ').toBeGreaterThan(2);
    expect(a.shot.equals(b.shot), 'png a≠b').toBe(false);
    expect(b.shot.equals(c.shot), 'png b≠c').toBe(false);

    await page.waitForSelector('[data-receipt]', { timeout: 30_000 });
    await page.waitForFunction(
      () => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1',
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, 'bill-after-receipt-1280.png') });
  });

  test('390: mid-clip and after receipt screenshots', async ({ page }) => {
    test.setTimeout(60_000);
    await page.setViewportSize({ width: 390, height: 844 });
    const hash = await seedStage(page, 'final');
    await visitBar(page, hash);
    await finishSubtitles(page);
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForFunction(
      () => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
        return !!v && !v.hidden && v.currentTime > 0.4;
      },
      null,
      { timeout: 8000 },
    );
    await page.screenshot({ path: join(OUT, 'bill-mid-390.png') });
    await page.waitForSelector('[data-receipt]', { timeout: 30_000 });
    await page.waitForFunction(
      () => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1',
      null,
      { timeout: 15_000 },
    );
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(OUT, 'bill-after-receipt-390.png') });
  });
});

test.describe('v7 · счёт: клип доигрывается целиком', () => {
  for (const reduced of [false, true]) {
    test(`«Подать счёт» plays the clip to the end (currentTime grows)${reduced ? ' · reduced motion + «Пропустить»' : ''}`, async ({
      page,
    }) => {
      test.setTimeout(60_000);
      if (reduced) await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 1280, height: 800 });
      const hash = await seedStage(page, 'final');
      await visitBar(page, hash);
      await finishSubtitles(page);
      const t0 = Date.now();
      await page.getByRole('button', { name: 'Подать счёт' }).click();
      await page.waitForFunction(
        () => {
          const v = document.querySelector<HTMLVideoElement>('video[data-bill]');
          return !!v && !v.hidden && v.currentTime > 0.2 && !v.paused;
        },
        null,
        { timeout: 8000 },
      );
      const a = await page.evaluate(() => document.querySelector<HTMLVideoElement>('video[data-bill]')!.currentTime);
      await page.waitForTimeout(600);
      const b = await page.evaluate(() => {
        const v = document.querySelector<HTMLVideoElement>('video[data-bill]')!;
        return { t: v.currentTime, d: v.duration };
      });
      expect(b.t, 'the clip keeps playing').toBeGreaterThan(a + 0.3);
      expect(b.d).toBeGreaterThan(2);

      if (reduced) {
        const skip = page.locator('[data-bill-skip]');
        await expect(skip).toBeVisible();
        await expect(skip).toHaveText('Пропустить');
        await skip.click();
        await page.waitForSelector('[data-receipt]', { timeout: 5000 });
        expect(Date.now() - t0, 'skip goes straight to the receipt').toBeLessThan(b.d * 1000);
      } else {
        await expect(page.locator('[data-bill-skip]')).toBeHidden();
        await page.waitForSelector('[data-receipt]', { timeout: 30_000 });
        expect(Date.now() - t0, 'not cut short').toBeGreaterThanOrEqual(b.d * 1000 - 1500);
      }
      // then the bartender goes back to wiping a glass next to the receipt
      await page.waitForFunction(() => {
        const v = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement | null;
        return !!v && v.currentTime > 0.3 && !v.paused;
      }, null, { timeout: 10_000 }).catch(() => undefined);
      if (!reduced) {
        const loop = await page.evaluate(() => {
          const v = document.querySelector('.stage__layer.is-on video[data-loop]') as HTMLVideoElement | null;
          return v ? { t: v.currentTime, paused: v.paused } : null;
        });
        expect(loop?.paused).toBe(false);
      }
    });
  }
});

test.describe('v7 · бормотание бармена', () => {
  test('a short syllable per revealed word; quiet voice range; muted by the sound button', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(audioProbeInit);
    await page.addInitScript(mumbleProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    // «Войти» already turned sound on (v8)
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, { timeout: 15_000 });
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await finishSubtitles(page);

    const count = () => page.evaluate(() => (window as unknown as { __mumble: number[] }).__mumble.length);
    const base = await count();

    const order = SCENARIO.orders[0]!;
    const wrong = order.options.filter((o) => !o.correct);
    await page.locator(`[data-opt="${wrong[0]!.id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    // let the phrase reveal by itself: skipping with Space would skip the mumble too
    await page.waitForSelector('[data-sub][data-sub-done]');
    const words = await page.locator('.sub:not(.sub--probe) .w').count();
    const got = (await count()) - base;
    expect(got, 'one syllable per word').toBe(words);
    const hz = await page.evaluate(() => (window as unknown as { __mumble: number[] }).__mumble.slice(-8));
    for (const f of hz) {
      expect(f).toBeGreaterThan(60);
      expect(f).toBeLessThan(400);
    }

    // muted by the same button: new phrases are silent
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    const before = await count();
    await page.locator(`[data-opt="${wrong[1]!.id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    await finishSubtitles(page); // reply + hint: two phrases; muted, so skipping is fine
    expect(await count(), 'muted: no mumble').toBe(before);
  });

  test('no mumble when sound is off after «Войти»', async ({ page }) => {
    test.setTimeout(60_000);
    await page.addInitScript(audioProbeInit);
    await page.addInitScript(mumbleProbeInit);
    await page.setViewportSize({ width: 1280, height: 800 });
    const hash = await seedOrder(page, 1, 'story');
    await visitBar(page, hash);
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, { timeout: 15_000 });
    // finish the story phrase while sound is still on, then mute
    await finishSubtitles(page);
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    const before = await page.evaluate(() => (window as unknown as { __mumble: number[] }).__mumble.length);
    const order = SCENARIO.orders[0]!;
    const wrong = order.options.filter((o) => !o.correct);
    await page.locator(`[data-opt="${wrong[0]!.id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    // let the reply reveal by itself (no Space skip) — muted, so no new syllables
    await page.waitForSelector('[data-sub][data-sub-done]', { timeout: 20_000 });
    const n = await page.evaluate(() => (window as unknown as { __mumble: number[] }).__mumble.length);
    expect(n, 'muted: reply produces no mumble').toBe(before);
  });
});

const PHONES = [
  { width: 320, height: 640 },
  { width: 360, height: 740 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
];

test.describe('v7.1 · доработка: телефон и десктоп', () => {
  test('phones ≤420 px: four answers are four lines, words are not torn, everything fits the screen', async ({
    page,
  }) => {
    for (const vp of PHONES) {
      await open(page, 'story', vp);
      const m = await page.evaluate(() => {
        const opts = Array.from(document.querySelectorAll<HTMLElement>('[data-opt]'));
        const cine = document.querySelector('.cine') as HTMLElement;
        const cr = cine.getBoundingClientRect();
        return {
          rects: opts.map((o) => {
            const r = o.getBoundingClientRect();
            return { left: r.left, top: r.top, bottom: r.bottom, width: r.width };
          }),
          wrap: opts.map((o) => getComputedStyle(o).overflowWrap),
          hyphens: opts.map((o) => getComputedStyle(o).hyphens),
          torn: opts.filter((o) => o.scrollWidth > o.clientWidth + 1).length,
          cineScrolls: cine.scrollHeight > cine.clientHeight + 1,
          cineWidth: cr.width,
          vh: innerHeight,
        };
      });
      const tag = String(vp.width);
      expect(m.rects, tag).toHaveLength(4);
      for (let i = 0; i < 4; i += 1) {
        expect(Math.abs(m.rects[i]!.left - m.rects[0]!.left), `${tag}: one column`).toBeLessThanOrEqual(1);
        expect(m.rects[i]!.width, tag).toBeGreaterThan(m.cineWidth * 0.85);
        expect(m.rects[i]!.bottom, `${tag}: option ${i + 1} on screen`).toBeLessThanOrEqual(m.vh + 1);
        if (i > 0) expect(m.rects[i]!.top, tag).toBeGreaterThanOrEqual(m.rects[i - 1]!.bottom - 1);
      }
      expect(new Set(m.wrap), tag).toEqual(new Set(['normal']));
      expect(new Set(m.hyphens), tag).toEqual(new Set(['none']));
      expect(m.torn, `${tag}: a word sticks out of its line`).toBe(0);
      expect(m.cineScrolls, `${tag}: the text area does not scroll`).toBe(false);
      await page.screenshot({ path: join(OUT, `opts-${vp.width}.png`) });
    }
  });

  test('phones: the whole story is on screen at the answer stage; the frame is whole, no empty strip', async ({
    page,
  }) => {
    const norm = (s: string) => s.replace(/[\u00a0\u00ad\s]+/g, ' ').trim();
    for (const vp of PHONES) {
      for (const order of SCENARIO.orders) {
        await page.setViewportSize(vp);
        const hash = await seedOrder(page, order.id as 1 | 2 | 3 | 4, 'story');
        await visitBar(page, hash);
        await page.waitForSelector('[data-sub][data-sub-done]');
        await expect(page.locator('[data-opt]').first()).toBeVisible();
        const m = await page.evaluate(() => {
          const host = document.querySelector<HTMLElement>('[data-sub]')!;
          const sub = host.querySelector<HTMLElement>('.sub:not(.sub--probe)')!;
          const hr = host.getBoundingClientRect();
          const sr = sub.getBoundingClientRect();
          const tops = new Set(
            Array.from(sub.querySelectorAll('.w')).map((w) => Math.round(w.getBoundingClientRect().top)),
          );
          return {
            text: sub.textContent ?? '',
            count: host.dataset.subCount,
            below: hr.bottom - sr.bottom,
            lines: tops.size,
            lh: parseFloat(getComputedStyle(sub).lineHeight),
            subH: sr.height,
          };
        });
        const tag = `${vp.width} order ${order.id}`;
        expect(norm(m.text), tag).toBe(norm(order.story));
        expect(m.count, tag).toBe('1');
        expect(m.below, `${tag}: nothing but a few px under the text`).toBeLessThanOrEqual(6);
        expect(m.subH, `${tag}: no empty lines inside the text box`).toBeLessThanOrEqual(m.lh * m.lines + 4);
      }
      // keyboard focus ring sits fully inside the text area
      await page.keyboard.press('Shift');
      await page.locator('[data-sub]').focus();
      const ring = await page.evaluate(() => {
        const host = document.querySelector<HTMLElement>('[data-sub]')!;
        const cine = document.querySelector<HTMLElement>('.cine')!;
        const h = host.getBoundingClientRect();
        const c = cine.getBoundingClientRect();
        const cs = getComputedStyle(host);
        const grow = parseFloat(cs.outlineWidth) + parseFloat(cs.outlineOffset);
        return {
          visible: host.matches(':focus-visible'),
          left: h.left - grow - c.left,
          top: h.top - grow - c.top,
          right: c.right - (h.right + grow),
          bottom: c.bottom - (h.bottom + grow),
        };
      });
      expect(ring.visible, `${vp.width} focus ring shown`).toBe(true);
      for (const side of [ring.left, ring.top, ring.right, ring.bottom]) {
        expect(side, `${vp.width}: ring is not clipped`).toBeGreaterThanOrEqual(0);
      }
    }
  });

  test('desktop: short answers fit on one line in two wide columns (1280, 1440)', async ({ page }) => {
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
    ]) {
      for (const order of SCENARIO.orders) {
        await page.setViewportSize(vp);
        const hash = await seedOrder(page, order.id as 1 | 2 | 3 | 4, 'story');
        await visitBar(page, hash);
        await page.waitForSelector('[data-sub][data-sub-done]');
        const m = await page.evaluate(() =>
          Array.from(document.querySelectorAll<HTMLElement>('[data-opt]')).map((o) => {
            const range = document.createRange();
            range.selectNodeContents(o);
            const tops = new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top)));
            return { lines: tops.size, left: Math.round(o.getBoundingClientRect().left), text: o.textContent };
          }),
        );
        for (const o of m) expect(o.lines, `${vp.width} order ${order.id}: «${o.text}»`).toBe(1);
        expect(new Set(m.map((o) => o.left)).size, 'two columns').toBe(2);
      }
      await page.screenshot({ path: join(OUT, `desktop-${vp.width}-options.png`) });
    }
  });

  test('where the «БАРМЕН» caption still shows', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const rows: Record<string, string> = {};
    for (const stage of ['entrance', 'story', 'no', 'hint', 'yes', 'final'] as StageName[]) {
      const hash = await seedStage(page, stage);
      if (stage === 'entrance') await visit(page, hash);
      else await visitBar(page, hash);
      await page.waitForSelector('[data-sub][data-sub-ready]');
      if (stage !== 'entrance') await finishSubtitles(page);
      const label = await page.locator('.cine__label').evaluate((el) =>
        (el as HTMLElement).hidden ? '(нет)' : (el.textContent || '').trim(),
      );
      rows[stage] = label;
      await page.screenshot({ path: join(OUT, `caption-${stage}.png` )});
    }
    writeFileSync(join(OUT, 'bartender-caption.json'), JSON.stringify(rows, null, 2));
    expect(rows.entrance).toBe('(нет)');
    expect(rows.story).toBe('Бармен');
    expect(rows.hint).toBe('ПОДСКАЗКА');
  });

  test('320×640 and other phones: receipt + two buttons fit the screen without scrolling', async ({ page }) => {
    for (const vp of PHONES) {
      await page.setViewportSize(vp);
      const hash = await seedStage(page, 'bill');
      await visitBar(page, hash);
      await page.waitForFunction(
        () => document.querySelector('[data-receipt]')?.getAttribute('data-print-done') === '1',
        null,
        { timeout: 10_000 },
      );
      await page.waitForTimeout(300);
      const m = await page.evaluate(() => {
        const cine = document.querySelector<HTMLElement>('.cine')!;
        const doc = document.documentElement;
        const btns = ['#btn-share', '#btn-efim'].map((id) => {
          const r = document.querySelector<HTMLElement>(id)!.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, h: r.height, w: r.width };
        });
        // measure the dock (visible paper area); the ticket inside may be taller and scroll
        const dock = document.querySelector<HTMLElement>('.receipt-dock')!;
        const rec = dock.getBoundingClientRect();
        const hud = document.querySelector<HTMLElement>('.hud')!.getBoundingClientRect();
        const top = (id: string) => {
          const b = document.querySelector<HTMLElement>(id)!.getBoundingClientRect();
          const el = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return !!el && document.querySelector(id)!.contains(el);
        };
        return {
          btns,
          rec: { top: rec.top, bottom: rec.bottom, left: rec.left, right: rec.right },
          hudBottom: hud.bottom,
          vh: innerHeight,
          vw: innerWidth,
          cineScrolls: cine.scrollHeight > cine.clientHeight + 1,
          docScrolls: doc.scrollHeight > innerHeight + 1,
          hit: ['#btn-share', '#btn-efim'].map(top),
        };
      });
      const tag = String(vp.width);
      for (const b of m.btns) {
        expect(b.top, tag).toBeGreaterThanOrEqual(0);
        expect(b.bottom, `${tag}: button on screen`).toBeLessThanOrEqual(m.vh + 1);
        expect(b.h, tag).toBeGreaterThanOrEqual(44);
        expect(b.left, tag).toBeGreaterThanOrEqual(0);
        expect(b.right, tag).toBeLessThanOrEqual(m.vw);
      }
      expect(m.hit, `${tag}: nothing covers the buttons`).toEqual([true, true]);
      expect(m.cineScrolls, `${tag}: no scrolling`).toBe(false);
      expect(m.docScrolls, tag).toBe(false);
      expect(m.rec.top, tag).toBeGreaterThanOrEqual(m.hudBottom - 1);
      expect(m.rec.bottom, `${tag}: receipt above the buttons`).toBeLessThanOrEqual(m.btns[0]!.top);
      expect(m.rec.left, tag).toBeGreaterThanOrEqual(0);
      expect(m.rec.right, tag).toBeLessThanOrEqual(m.vw);
      await page.screenshot({ path: join(OUT, `receipt-${vp.width}.png`) });
    }
  });
});

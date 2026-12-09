import { expect, test, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { SCENARIO, correctOption } from '../src/data/scenario';
import {
  audioProbeInit,
  finishSubtitles,
  seedOrder,
  seedStage,
  visit,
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
  await visit(page, hash);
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
          await visit(page, hash);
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
    await visit(page, hash);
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
    await visit(page, hash);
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
    await visit(page, hash);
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
  test('wood plaques: size, fonts, texture, hover lift, press sink, wrong sunk, right glow', async ({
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
        image: cs.backgroundImage,
        height: r.height,
        boxShadow: cs.boxShadow,
        manropeCyr: Array.from(document.fonts).some(
          (f) => f.family.includes('Manrope') && f.status === 'loaded' && /U\+0?400/i.test(f.unicodeRange),
        ),
      };
    });
    expect(info.fontFamily).toContain('Manrope');
    expect(info.fontSize).toBe(16);
    expect(info.image).toContain('wood.jpg');
    expect(info.height).toBeGreaterThanOrEqual(44);
    expect(info.manropeCyr).toBe(true);
    // top highlight + bottom edge + two drop shadows
    expect((info.boxShadow.match(/rgba?\(/g) ?? []).length).toBeGreaterThanOrEqual(4);

    const opt = page.locator('[data-opt]').first();
    const ty = () =>
      opt.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).m42);
    await opt.hover();
    await page.waitForTimeout(260);
    expect(await ty()).toBe(-1);
    await page.mouse.down();
    await page.waitForTimeout(260);
    expect(await ty()).toBe(1);
    await page.mouse.move(0, 0);
    await page.mouse.up();

    // wrong choice: darkened and sunk
    const order = SCENARIO.orders[0]!;
    const wrong = order.options.find((o) => !o.correct)!;
    await page.locator(`[data-opt="${wrong.id}"]`).click();
    await finishSubtitles(page);
    const sunk = await page.locator(`[data-opt="${wrong.id}"]`).evaluate((el) => {
      const cs = getComputedStyle(el);
      return { filter: cs.filter, ty: new DOMMatrix(cs.transform).m42, shadow: cs.boxShadow };
    });
    expect(sunk.filter).toContain('brightness(0.55)');
    expect(sunk.ty).toBe(1);
    expect(sunk.shadow).toContain('inset');

    // right choice: brass glow
    await page.locator(`[data-opt="${correctOption(order).id}"]`).click();
    await page.waitForSelector('[data-sub][data-sub-ready]');
    const glow = await page
      .locator(`[data-opt="${correctOption(order).id}"]`)
      .evaluate((el) => getComputedStyle(el).boxShadow);
    expect(glow).toMatch(/rgba\(224, 185, 108, 0\.6\)/);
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
      await visit(page, hash);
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
    await visit(page, hash);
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
    await visit(page, hash);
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
    await page.waitForFunction(() => document.documentElement.dataset.sound === 'bar', null, {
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
      await visit(page, hash);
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
    await visit(page, hash);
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
    await visit(page, hash);
    await finishSubtitles(page);
    const t0 = Date.now();
    await page.getByRole('button', { name: 'Подать счёт' }).click();
    await page.waitForSelector('[data-receipt]', { timeout: 25_000 });
    expect(Date.now() - t0).toBeLessThan(16_000);
  });
});

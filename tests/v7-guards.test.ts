import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LIMITS, SCENARIO } from '../src/data/scenario';
import { capsuleHtml } from '../src/components/capsule';
import { melody } from '../src/lib/audio-engine';
import {
  formatCaughtLine,
  receiptScoreLine,
  receiptStatus,
  RECEIPT_STATUS_LABEL,
} from '../src/lib/receipt-text';
import { RECEIPT_CAUSES, type ReceiptCaughtIngredient, type ReceiptData } from '../src/lib/receipt-types';

const ROOT = process.cwd();
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

// ---------------------------------------------------------------------------------------------
// texts: strictly from docs/SCENARIO_v3.md
// ---------------------------------------------------------------------------------------------

interface MdOrder {
  story: string;
  options: { label: string; correct: boolean; reply: string }[];
  hint: string;
  correct: string;
}

function parseScenarioMd(md: string): { entrance: string; orders: MdOrder[]; final: string } {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  let section = '';
  let entrance = '';
  let final = '';
  const orders: MdOrder[] = [];
  let cur: MdOrder | null = null;
  for (const line of lines) {
    const h = /^## (.+)$/.exec(line);
    if (h) {
      section = h[1]!;
      if (/^Заказ \d/.test(section)) {
        cur = { story: '', options: [], hint: '', correct: '' };
        orders.push(cur);
      } else {
        cur = null;
      }
      continue;
    }
    if (section === 'Вход') {
      const m = /: «(.+)»\s*$/.exec(line);
      if (m) entrance = m[1]!;
    } else if (section === 'Финал' && line.trim() && !final) {
      final = line.trim();
    } else if (cur) {
      const story = /^История: (.+)$/.exec(line);
      const hint = /^Подсказка: (.+)$/.exec(line);
      const ok = /^Верно: (.+)$/.exec(line);
      const right = /^- \*\*(.+)\*\* ✅\s*$/.exec(line);
      const wrong = /^- (.+?) — (.+)$/.exec(line);
      if (story) cur.story = story[1]!;
      else if (hint) cur.hint = hint[1]!;
      else if (ok) cur.correct = ok[1]!;
      else if (right) cur.options.push({ label: right[1]!, correct: true, reply: '' });
      else if (wrong) cur.options.push({ label: wrong[1]!, correct: false, reply: wrong[2]!.trim() });
    }
  }
  return { entrance, orders, final };
}

describe('v7 · texts are exactly SCENARIO_v3.md', () => {
  const md = parseScenarioMd(read('docs/SCENARIO_v3.md'));

  it('the parser sees four orders with four options each', () => {
    expect(md.orders).toHaveLength(4);
    for (const o of md.orders) expect(o.options).toHaveLength(4);
  });

  it('entrance, final and every order text match the file character by character', () => {
    expect(SCENARIO.entranceLine).toBe(md.entrance);
    expect(SCENARIO.finalLine).toBe(md.final);
    SCENARIO.orders.forEach((order, i) => {
      const m = md.orders[i]!;
      expect(order.story, `story ${order.id}`).toBe(m.story);
      expect(order.hint, `hint ${order.id}`).toBe(m.hint);
      expect(order.correctExplanation, `correct ${order.id}`).toBe(m.correct);
      expect(order.options.map((o) => o.label)).toEqual(m.options.map((o) => o.label));
      expect(order.options.map((o) => o.correct)).toEqual(m.options.map((o) => o.correct));
      expect(order.options.map((o) => o.wrongReply)).toEqual(m.options.map((o) => o.reply));
    });
  });

  it('the length limits from the head of the file hold: story ≤140, option ≤26, reply ≤70, hint ≤80, correct ≤120, final ≤100', () => {
    expect(LIMITS).toEqual({ story: 140, option: 26, wrongReply: 70, hint: 80, correct: 120, finalLine: 100 });
    for (const o of SCENARIO.orders) {
      expect(o.story.length, `story ${o.id}`).toBeLessThanOrEqual(LIMITS.story);
      expect(o.hint.length, `hint ${o.id}`).toBeLessThanOrEqual(LIMITS.hint);
      expect(o.correctExplanation.length, `correct ${o.id}`).toBeLessThanOrEqual(LIMITS.correct);
      for (const opt of o.options) {
        expect(opt.label.length, opt.label).toBeLessThanOrEqual(LIMITS.option);
        expect(opt.wrongReply.length, opt.wrongReply).toBeLessThanOrEqual(LIMITS.wrongReply);
      }
    }
    expect(SCENARIO.finalLine.length).toBeLessThanOrEqual(LIMITS.finalLine);
  });

  it('the facade line has no «БАРМЕН» caption', () => {
    const app = read('src/screens/app.ts');
    expect(app).toMatch(/\{ label: '', text: SCENARIO\.entranceLine \}/);
    expect(SCENARIO.entranceLine).not.toMatch(/БАРМЕН/i);
  });
});

// ---------------------------------------------------------------------------------------------
// receipt: three statuses
// ---------------------------------------------------------------------------------------------

function item(partial: Partial<ReceiptCaughtIngredient>): ReceiptCaughtIngredient {
  return { orderId: 1, cause: RECEIPT_CAUSES[0], firstTry: false, withHint: false, ...partial };
}

describe('v7 · receipt statuses', () => {
  it('no mistakes → «с первого раза»', () => {
    const it1 = item({ firstTry: true });
    expect(receiptStatus(it1)).toBe('first');
    expect(formatCaughtLine(it1)).toBe('1. «Продолжить» = повтор вопроса — ✓ с первого раза');
  });

  it('a mistake, hint never shown → «со второго раза»', () => {
    const it2 = item({ firstTry: false, withHint: false });
    expect(receiptStatus(it2)).toBe('second');
    expect(formatCaughtLine(it2)).toBe('1. «Продолжить» = повтор вопроса — со второго раза');
  });

  it('hint shown → «с подсказкой» (even after later mistakes)', () => {
    const it3 = item({ firstTry: false, withHint: true });
    expect(receiptStatus(it3)).toBe('hint');
    expect(formatCaughtLine(it3)).toBe('1. «Продолжить» = повтор вопроса — с подсказкой');
  });

  it('the three labels are distinct and the score counts only «с первого раза»', () => {
    expect(new Set(Object.values(RECEIPT_STATUS_LABEL)).size).toBe(3);
    const data: ReceiptData = {
      checkNo: '1',
      createdAtMs: 0,
      caught: [item({ firstTry: true }), item({ orderId: 2 }), item({ orderId: 3, withHint: true }), item({ orderId: 4, firstTry: true })],
      firstTryCount: 2,
      repoUrl: 'https://example.test',
    };
    expect(receiptScoreLine(data)).toBe('с первого раза 2 из 4');
  });
});

// ---------------------------------------------------------------------------------------------
// subtitles: no auto-advance, «→» under the text, never wraps
// ---------------------------------------------------------------------------------------------

describe('v7 · subtitles', () => {
  const sub = read('src/components/subtitle.ts');
  const css = read('src/styles/bar.css');

  it('there is no auto-advance any more', () => {
    expect(sub).not.toMatch(/READ_MS_PER_CHAR|READ_MIN_MS|dwell|pointerenter|focusin/i);
  });

  it('the continue control is an arrow under the text, no box, on one line', () => {
    expect(sub).toContain('data-sub-next');
    expect(sub).toContain('→');
    expect(sub).not.toContain('›');
    const block = css.slice(css.indexOf('.sub__next {'), css.indexOf('.sub__next:hover'));
    expect(block).toMatch(/margin: 4px auto 0/);
    expect(block).toMatch(/white-space: nowrap/);
    expect(block).toMatch(/border:\s*0/);
    expect(block).toMatch(/background:\s*transparent/);
  });

  it('the last phrase has no continue arrow (it hangs until the guest answers)', () => {
    expect(sub).toMatch(/nextBtn\.hidden = isLast/);
  });
});

// ---------------------------------------------------------------------------------------------
// progress: four shot glasses on a shelf
// ---------------------------------------------------------------------------------------------

describe('v7 · shot glasses on a shelf', () => {
  it('four glasses; a solved order is poured, the fresh one animates', () => {
    const html = capsuleHtml({ current: 3, solved: [true, true, false, false], fresh: 2 });
    expect((html.match(/class="shot[ "]/g) ?? []).length).toBe(4);
    expect((html.match(/shot is-done/g) ?? []).length).toBe(2);
    expect(html).toMatch(/shot is-done is-fresh" data-dot="2"/);
    expect(html).toMatch(/shot is-current" data-dot="3"/);
    expect(html).toContain('capsule__shelf');
    expect(html).toContain('aria-label="Заказ 3 из 4"');
  });
});

// ---------------------------------------------------------------------------------------------
// buttons: bar-menu direction, no wood any more
// ---------------------------------------------------------------------------------------------

describe('v7 · menu-style buttons', () => {
  const css = read('src/styles/bar.css');

  it('no wood texture and no wood-grain code are left', () => {
    expect(existsSync(join(ROOT, 'src/lib/wood-grain.ts'))).toBe(false);
    expect(existsSync(join(ROOT, 'public/ui/wood.jpg'))).toBe(false);
    expect(css).not.toMatch(/wood-tex|wood\.jpg|background-blend-mode/);
  });

  it('options are roman-numbered lines; wrong ones are crossed out', () => {
    expect(css).toMatch(/counter\(opt, upper-roman\)/);
    expect(css).toMatch(/\.plaque--opt\.is-wrong[\s\S]*?text-decoration: line-through/);
  });

  it('buttons are dark without a frame and with tracked capitals', () => {
    const plaque = css.slice(css.indexOf('.plaque {'), css.indexOf('.plaque[hidden]'));
    expect(plaque).toMatch(/border:\s*0/);
    expect(plaque).not.toMatch(/border: 1px solid var\(--brass\)/);
    expect(plaque).toMatch(/text-transform: uppercase/);
    expect(plaque).toMatch(/letter-spacing: 0\.16em/);
    expect(plaque).not.toMatch(/gradient/);
  });
});

// ---------------------------------------------------------------------------------------------
// sound: the bartender's mumble is synthesised, the door is a real one
// ---------------------------------------------------------------------------------------------

describe('v7 · mumble and door', () => {
  it('«?» climbs at the end of the phrase, «.» sinks', () => {
    const n = 10;
    expect(melody('?', n - 1, n)).toBeGreaterThan(melody('?', 0, n) + 0.3);
    expect(melody('.', n - 1, n)).toBeLessThan(melody('.', 0, n) - 0.15);
    expect(melody('', 4, n)).toBe(1);
  });

  it('the mumble is Web Audio only: no speech files, quiet, tied to the subtitle words and the sound switch', () => {
    const engine = read('src/lib/audio-engine.ts');
    expect(engine).toMatch(/SPEAK_GAIN = 0\.0[0-9]+/);
    expect(engine).toMatch(/createOscillator/);
    const files = readdirSync(join(ROOT, 'public/audio'));
    expect(files.filter((f) => /speak|mumble|voice|talk/i.test(f))).toEqual([]);
    const sound = read('src/lib/sound.ts');
    expect(sound).toMatch(/if \(engine && on\) engine\.speak\(info\)/);
    expect(read('src/components/subtitle.ts')).toMatch(/opts\.onSpeak\?\.\(/);
  });

  it('door.* is the wooden door + shop bell mix, credited with links', () => {
    for (const ext of ['webm', 'mp3']) expect(existsSync(join(ROOT, `public/audio/door.${ext}`))).toBe(true);
    const credits = read('CREDITS.md');
    expect(credits).toContain('https://freesound.org/people/LampEight/sounds/402464/');
    expect(credits).toContain('https://freesound.org/people/bigspamtonfan69/sounds/726253/');
  });
});

// ---------------------------------------------------------------------------------------------
// bill clip
// ---------------------------------------------------------------------------------------------

describe('v7 · the bill clip', () => {
  const stage = read('src/components/bar-stage.ts');

  it('plays with «reduce motion» too and can be skipped', () => {
    expect(stage).not.toMatch(/reduced \|\| !bWebm/);
    expect(stage).toContain('data-bill-skip');
    expect(read('src/styles/bar.css')).toMatch(/\.stage__layer:not\(\.stage__layer--bill\) video/);
  });
});

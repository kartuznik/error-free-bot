import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ORDERS } from '../src/data/orders';
import {
  HOW_MADE_H2,
  HOW_MADE_STACK_H3,
  HOW_MADE_WORKFLOW_H3,
  renderHowMade,
} from '../src/screens/how-made';
import { RECONSTRUCTION_NOTE } from '../src/lib/receipt-types';
import { canvasReceiptRequiredPhrases } from '../src/lib/receipt-text';
import { trialReceiptData } from '../src/lib/receipt-types';

const ROOT = join(process.cwd());

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function builtBundle(): string {
  const dist = join(ROOT, 'dist');
  if (!existsSync(dist)) return '';
  const html = read('dist/index.html');
  const assetMatch = html.match(/assets\/index-[^"]+\.js/);
  const cssMatch = html.match(/assets\/index-[^"]+\.css/);
  let out = html;
  if (assetMatch) out += read(`dist/${assetMatch[0]}`);
  if (cssMatch) out += read(`dist/${cssMatch[0]}`);
  // include how-made + orders source paths mirrored into bundle via imports
  return out;
}

const REASONS = [
  'Проектирую сценарий пользователя, а не только пишу запрос AI',
  'Организую AI-разработку: контекст, роли, проверка',
  'Отвечаю за качество: поведение, ошибки, надёжность',
] as const;

const ORDER2 =
  'AI уверенно предложил несуществующую модель — правило "проверить живым запросом" поймало это до кода';

describe('content guards (source)', () => {
  it('has verbatim H2 AI Workflow and Стек', () => {
    const html = renderHowMade();
    for (const h2 of HOW_MADE_H2) {
      expect(html).toContain(`<h2>${h2}</h2>`);
    }
  });

  it('has all Workflow and Stack H3 verbatim', () => {
    const html = renderHowMade();
    for (const h3 of [...HOW_MADE_WORKFLOW_H3, ...HOW_MADE_STACK_H3]) {
      expect(html).toContain(`<h3>${h3}</h3>`);
    }
  });

  it('order 3 reconstruction note on site data and receipt generator', () => {
    const order3 = ORDERS.find((o) => o.id === 3)!;
    expect(order3.caseCard.reconstructionNote).toBe(RECONSTRUCTION_NOTE);
    const phrases = canvasReceiptRequiredPhrases(trialReceiptData());
    expect(phrases).toContain(RECONSTRUCTION_NOTE);
  });

  it('easter egg honest line; no live AI claims in how-made', () => {
    const html = renderHowMade();
    expect(html).toContain('Бармен на экране — скрипт, не живой чат');
    expect(html.toLowerCase()).not.toMatch(/живой ai-бармен работает/);
    expect(html).toContain('Живой AI в продукте не используется');
  });

  it('three reasons and order 2 wording are exact', () => {
    const blob = `${read('src/data/orders.ts')}\n${read('src/screens/app.ts')}\n${read('src/lib/receipt-types.ts')}`;
    for (const reason of REASONS) {
      expect(blob).toContain(reason);
    }
    expect(blob).toContain(ORDER2);
  });

  it('SOURCES covers cases and figures; links look like URLs', () => {
    const sources = read('docs/SOURCES.md');
    expect(sources).toContain('8 из 8 PASS');
    expect(sources).toContain('404 → 200');
    expect(sources).toContain('окно свежести 2 дня');
    expect(sources).toContain('1 тест закрепляет 2 адреса');
    expect(sources).toContain('97242fd');
    expect(sources).toContain('89f2fdf');
    const urls = sources.match(/https:\/\/[^\s)]+/g) ?? [];
    expect(urls.length).toBeGreaterThan(5);
    for (const url of urls) {
      expect(() => new URL(url)).not.toThrow();
    }
  });

  it('AI_WORKLOG has seven required headings', () => {
    const log = read('AI_WORKLOG.md');
    for (const h of [
      '## Этапы работы',
      '## Ключевые промпты',
      '## Время',
      '## Распределение работы между человеком и AI',
      '## Ошибки AI и исправления',
      '## Способы проверки',
      '## Что улучшил бы дальше',
    ]) {
      expect(log).toContain(h);
    }
  });

  it('README starts with public site URL', () => {
    const readme = read('README.md');
    expect(readme.split(/\r?\n/)[0]).toBe('https://kartuznik.github.io/error-free-bot/');
  });

});

describe('built HTML guards', () => {
  it('runs only when dist exists', () => {
    const bundle = builtBundle();
    if (!bundle) {
      expect(bundle).toBe('');
      return;
    }

    expect(bundle).toContain('Ефим');
    expect(bundle).not.toMatch(/(^|[^а-яёА-ЯЁ])Кирилл([^а-яёА-ЯЁ]|$)/);

    const qaNeedle = 'общий QA-проход poket_game 10–11.11.2026, фон';
    const qaIdx = bundle.indexOf(qaNeedle);
    expect(qaIdx).toBeGreaterThan(-1);
    const qaWindow = bundle.slice(qaIdx, qaIdx + qaNeedle.length + 80);
    expect(qaWindow).toContain('52');
    expect(qaWindow).toContain('61');
    // Phrases with 52/61 must not appear outside that tech-lead note.
    const stripped = bundle.replace(
      /общий QA-проход poket_game 10–11\.11\.2026, фон: 52 замечания → 61 коммит fix\(qa\)\./g,
      '',
    );
    expect(stripped).not.toContain('52 замечания');
    expect(stripped).not.toContain('61 коммит');

    expect(bundle).toContain('8 из 8 PASS');
    expect(bundle).toContain('404 → 200');
    expect(bundle).toContain('окно свежести 2 дня');
    expect(bundle).toContain('1 тест закрепляет 2 адреса');
    expect(bundle).toContain(RECONSTRUCTION_NOTE);
    expect(bundle).toMatch(/AI Workflow/);
    expect(bundle).toMatch(/Стек/);
    expect(bundle).not.toMatch(/sk-[a-zA-Z0-9]{10,}/);
  });
});

describe('typography nbsp', () => {
  it('binds hanging Russian words', async () => {
    const { bindRussianTypography } = await import('../src/lib/typography');
    expect(bindRussianTypography('и проверка состава')).toContain('\u00A0');
  });
});

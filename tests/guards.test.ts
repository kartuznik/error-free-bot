import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  HOW_MADE_H2,
  HOW_MADE_STACK_H3,
  HOW_MADE_WORKFLOW_H3,
  renderHowMade,
} from '../src/screens/how-made';
import { RECEIPT_CAUSES } from '../src/lib/receipt-types';

const ROOT = join(process.cwd());

function read(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8');
}

function builtBundle(): string {
  const dist = join(ROOT, 'dist');
  if (!existsSync(dist)) return '';
  const html = read('dist/index.html');
  const assetMatch = html.match(/assets\/index-[^"]+\.js/);
  let out = html;
  if (assetMatch) out += read(`dist/${assetMatch[0]}`);
  return out;
}

describe('content guards (source)', () => {
  it('has verbatim H2 AI Workflow and Стек', () => {
    const html = renderHowMade();
    for (const h2 of HOW_MADE_H2) expect(html).toContain(`<h2>${h2}</h2>`);
  });

  it('has all Workflow and Stack H3 verbatim', () => {
    const html = renderHowMade();
    for (const h3 of [...HOW_MADE_WORKFLOW_H3, ...HOW_MADE_STACK_H3]) {
      expect(html).toContain(`<h3>${h3}</h3>`);
    }
  });

  it('no placeholder fills Efim; no без ошиБОТ', () => {
    const html = renderHowMade();
    expect(html).not.toContain('заполняет Ефим');
    expect(read('AI_WORKLOG.md').toLowerCase()).not.toContain('без ошибот');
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
    expect(read('README.md').split(/\r?\n/)[0]).toBe(
      'https://kartuznik.github.io/error-free-bot/',
    );
  });

  it('workflow runs npm test before build and uses fetch-depth 0', () => {
    const yml = read('.github/workflows/pages.yml');
    expect(yml).toContain('fetch-depth: 0');
    const testIdx = yml.indexOf('npm test');
    const buildIdx = yml.indexOf('npm run build');
    expect(testIdx).toBeGreaterThan(-1);
    expect(buildIdx).toBeGreaterThan(testIdx);
  });
});

describe('built HTML guards', () => {
  it('Ефим present; no Кирилл; reconstruction; no third person', () => {
    const bundle = builtBundle();
    if (!bundle) {
      expect(bundle).toBe('');
      return;
    }
    expect(bundle).toContain('Ефим');
    expect(bundle).not.toMatch(/(^|[^а-яёА-ЯЁ])Кирилл([^а-яёА-ЯЁ]|$)/);
    expect(bundle).toContain(RECEIPT_CAUSES[2]);
    expect(bundle).toContain('реконструкция');
    expect(bundle).not.toMatch(/Ефим (заметил|нашёл|поймал)|нашёл Ефим/);
    expect(bundle).not.toContain('заполняет Ефим');
  });
});

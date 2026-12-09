import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const WORKLOG = join(process.cwd(), 'AI_WORKLOG.md');

function parseStamp(raw: string): number | null {
  const iso = raw.match(/(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (iso) {
    const [, y, m, d, hh, mm, ss] = iso;
    return Date.UTC(+y!, +m! - 1, +d!, +hh!, +mm!, +(ss ?? '0')) - 3 * 3600 * 1000;
  }
  const ru = raw.match(/(\d{2})\.(\d{2})\.(\d{4})(?:\s+|,\s*)(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (ru) {
    const [, d, m, y, hh, mm, ss] = ru;
    return Date.UTC(+y!, +m! - 1, +d!, +hh!, +mm!, +(ss ?? '0')) - 3 * 3600 * 1000;
  }
  return null;
}

describe('AI_WORKLOG time guard', () => {
  it('entries have times, monotonic in ## Время, near commits (±1h)', () => {
    const text = readFileSync(WORKLOG, 'utf8');
    expect(text.toLowerCase()).not.toContain('без ошибот');

    const timeSection = text.split('## Время')[1]?.split('## ')[0] ?? '';
    expect(timeSection.length).toBeGreaterThan(20);

    const starts: number[] = [];
    for (const line of timeSection.split(/\r?\n/)) {
      if (!line.includes('|') || line.includes('Начало') || line.includes('---')) continue;
      // table data row: | name | start | end | dur |
      const cells = line.split('|').map((c) => c.trim()).filter(Boolean);
      if (cells.length < 3) continue;
      const start = parseStamp(cells[1]!);
      const end = parseStamp(cells[2]!);
      if (start != null) starts.push(start);
      if (start != null && end != null) {
        expect(end).toBeGreaterThanOrEqual(start);
      }
    }
    expect(starts.length).toBeGreaterThan(2);
    for (let i = 1; i < starts.length; i += 1) {
      expect(starts[i]!).toBeGreaterThanOrEqual(starts[i - 1]!);
    }

    // Stage labeled Начало/Конец also require a stamp
    const labeled = [...text.matchAll(/^\| Начало \| ([^|]+) \|/gm)].map((m) =>
      parseStamp(m[1]!),
    );
    expect(labeled.length).toBeGreaterThan(2);
    expect(labeled.every((t) => t != null)).toBe(true);

    let commits: { ms: number }[] = [];
    try {
      const out = execSync('git log --pretty=format:%ct', {
        encoding: 'utf8',
        cwd: process.cwd(),
      });
      commits = out
        .trim()
        .split(/\n/)
        .filter(Boolean)
        .map((s) => ({ ms: Number(s) * 1000 }));
    } catch {
      commits = [];
    }
    if (commits.length === 0) {
      throw new Error('git log empty — checkout needs fetch-depth: 0 in CI');
    }
    const hour = 60 * 60 * 1000;
    const near = starts.some((s) => commits.some((c) => Math.abs(c.ms - s) <= hour));
    expect(near).toBe(true);
  });
});

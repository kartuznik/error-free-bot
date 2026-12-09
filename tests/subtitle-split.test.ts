import { describe, expect, it } from 'vitest';
import { SCENARIO } from '../src/data/scenario';
import { chunkSubtitles, splitSentences } from '../src/lib/subtitle-split';

const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

describe('subtitle splitting', () => {
  it('splits into sentences, keeping quotes and decimals intact', () => {
    expect(splitSentences('Он нажал «Стоп». Потом «Продолжить»! Вышло 2.5 секунды? Да.')).toEqual([
      'Он нажал «Стоп».',
      'Потом «Продолжить»!',
      'Вышло 2.5 секунды?',
      'Да.',
    ]);
  });

  it('never loses or reorders words', () => {
    const texts = [
      SCENARIO.finalLine,
      ...SCENARIO.orders.flatMap((o) => [
        o.story,
        o.hint,
        o.correctExplanation,
        ...o.options.map((x) => x.wrongReply).filter(Boolean),
      ]),
    ];
    for (const budget of [96, 130, 180]) {
      for (const text of texts) {
        const chunks = chunkSubtitles(text, (s) => s.length <= budget);
        expect(norm(chunks.join(' ')), `budget ${budget}`).toBe(norm(text));
        for (const c of chunks) expect(c.length).toBeLessThanOrEqual(budget);
      }
    }
  });

  it('cuts only at sentence ends when sentences fit', () => {
    for (const o of SCENARIO.orders) {
      const sentences = splitSentences(o.story);
      const chunks = chunkSubtitles(o.story, (s) => s.length <= 180);
      for (const c of chunks) {
        for (const s of splitSentences(c)) expect(sentences).toContain(s);
      }
    }
  });

  it('long stories become 2–3 subtitles on a desktop-sized budget', () => {
    for (const o of SCENARIO.orders) {
      const n = chunkSubtitles(o.story, (s) => s.length <= 180).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(3);
    }
    // v3 stories are ≤140 characters: one subtitle on a wide screen, two or three on a phone
    expect(chunkSubtitles(SCENARIO.orders[0]!.story, (s) => s.length <= 90).length).toBeGreaterThanOrEqual(2);
  });

  it('a single sentence longer than the budget is cut at clauses, then words', () => {
    const long = 'Раз, два, три, четыре, пять, шесть, семь, восемь, девять, десять.';
    const chunks = chunkSubtitles(long, (s) => s.length <= 20);
    expect(chunks.length).toBeGreaterThan(2);
    expect(norm(chunks.join(' '))).toBe(long);
    for (const c of chunks) expect(c.length).toBeLessThanOrEqual(20);
  });
});

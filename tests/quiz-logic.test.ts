import { describe, expect, it } from 'vitest';
import { getOrder } from '../src/data/scenario';
import {
  createSession,
  firstTryScore,
  markServed,
  pickOption,
} from '../src/lib/quiz';

describe('quiz logic', () => {
  it('ignores repeat click on the same wrong option', () => {
    const order = getOrder(1);
    let p = createSession().progress[1];
    const wrong = order.options.find((o) => !o.correct)!;
    let r = pickOption(order, p, wrong.id);
    expect(r.kind).toBe('wrong');
    if (r.kind === 'ignored') return;
    p = r.progress;
    r = pickOption(order, p, wrong.id);
    expect(r.kind).toBe('ignored');
    expect(p.triedWrongIds).toHaveLength(1);
  });

  it('opens hint after two different wrong answers', () => {
    const order = getOrder(1);
    let p = createSession().progress[1];
    const wrongs = order.options.filter((o) => !o.correct);
    let r = pickOption(order, p, wrongs[0]!.id);
    expect(r.kind).toBe('wrong');
    if (r.kind === 'ignored') return;
    p = r.progress;
    r = pickOption(order, p, wrongs[1]!.id);
    expect(r.kind).toBe('hint');
    if (r.kind === 'ignored') return;
    expect(r.progress.hintOpened).toBe(true);
    expect(r.progress.stage).toBe('hint');
  });

  it('scores first-try without penalties', () => {
    let state = createSession();
    for (const id of [1, 2, 3, 4] as const) {
      const order = getOrder(id);
      const correct = order.options.find((o) => o.correct)!;
      const r = pickOption(order, state.progress[id], correct.id);
      expect(r.kind).toBe('correct');
      if (r.kind !== 'correct') return;
      state = {
        ...state,
        progress: { ...state.progress, [id]: r.progress },
      };
      state = markServed(state, id);
    }
    expect(firstTryScore(state)).toBe(4);
  });
});

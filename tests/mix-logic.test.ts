import { describe, expect, it } from 'vitest';
import { getOrder } from '../src/data/orders';
import {
  canServe,
  createSession,
  emptyProgress,
  extraAttempts,
  isServeBlocked,
  markServed,
  replaceSelected,
  scoreWithoutHint,
  selectIngredient,
  visitorOrderTitles,
} from '../src/lib/mix';

describe('mix logic', () => {
  it('blocks serve until spoiled ingredient is replaced', () => {
    const p = emptyProgress(1);
    expect(isServeBlocked(p)).toBe(true);
    expect(canServe(p)).toBe(false);
  });

  it('wrong pick increments attempts; after 2 opens hint and scores with hint', () => {
    const order = getOrder(1);
    let p = selectIngredient(emptyProgress(1), 'o1-stop');
    let r = replaceSelected(order, p);
    expect(r.outcome).toBe('wrong');
    expect(r.progress.wrongAttempts).toBe(1);
    expect(r.progress.hintOpened).toBe(false);

    p = selectIngredient(r.progress, 'o1-history');
    r = replaceSelected(order, p);
    expect(r.outcome).toBe('hint-ready');
    expect(r.progress.wrongAttempts).toBe(2);
    expect(r.progress.hintOpened).toBe(true);

    p = selectIngredient(r.progress, 'o1-continue');
    r = replaceSelected(order, p);
    expect(r.outcome).toBe('correct');
    expect(r.progress.spoiledReplaced).toBe(true);
    expect(r.progress.withHint).toBe(true);
    expect(canServe(r.progress)).toBe(true);
  });

  it('correct first try counts as caught without hint', () => {
    const order = getOrder(2);
    let p = selectIngredient(emptyProgress(2), 'o2-model');
    const r = replaceSelected(order, p);
    expect(r.outcome).toBe('correct');
    expect(r.progress.withHint).toBe(false);
    expect(r.progress.caughtAttempt).toBe(1);
  });

  it('tracks visitor order in receipt sequence and score without hint', () => {
    let state = createSession();
    const serve = (id: 1 | 2 | 3 | 4, withHint: boolean) => {
      const order = getOrder(id);
      const spoiled = order.ingredients.find((i) => i.spoiled)!;
      let p = state.progress[id];
      if (withHint) {
        p = { ...p, wrongAttempts: 2, hintOpened: true };
      }
      p = selectIngredient(p, spoiled.id);
      const r = replaceSelected(order, p);
      state = {
        ...state,
        progress: { ...state.progress, [id]: r.progress },
      };
      state = markServed(state, id, true);
    };

    serve(4, false);
    serve(1, true);
    serve(2, false);
    serve(3, false);

    expect(visitorOrderTitles(state, (id) => getOrder(id).title)).toEqual([
      getOrder(4).title,
      getOrder(1).title,
      getOrder(2).title,
      getOrder(3).title,
    ]);
    expect(scoreWithoutHint(state)).toBe(3);
    expect(extraAttempts(state)).toBeGreaterThanOrEqual(0);
  });
});

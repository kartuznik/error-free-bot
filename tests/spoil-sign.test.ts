import { describe, expect, it } from 'vitest';
import { ORDERS, SPOIL_SIGN, spoiledIngredient } from '../src/data/orders';

describe('spoilSign deducible before first tap', () => {
  it('never uses the word улика', () => {
    const blob = JSON.stringify(ORDERS);
    expect(blob.toLowerCase()).not.toContain('улика');
  });

  it('each spoiled ingredient has spoilSign and the cue appears in guest order or recipe blurbs', () => {
    for (const order of ORDERS) {
      const spoiled = spoiledIngredient(order);
      expect(spoiled.spoilSign).toBe(SPOIL_SIGN);
      expect(spoiled.blurb.toLowerCase()).toContain(SPOIL_SIGN);

      const cardText = [
        order.guestOrder,
        ...order.ingredients.map((i) => `${i.name} ${i.blurb}`),
      ]
        .join('\n')
        .toLowerCase();

      expect(cardText).toContain(SPOIL_SIGN);
      // The guest order itself carries the cue for deducing before first tap.
      expect(order.guestOrder.toLowerCase()).toContain(SPOIL_SIGN);
    }
  });
});

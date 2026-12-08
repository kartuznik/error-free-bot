import type { OrderDef, OrderId } from '../data/orders';
import { spoiledIngredient } from '../data/orders';

export interface OrderProgress {
  readonly orderId: OrderId;
  readonly wrongAttempts: number;
  readonly hintOpened: boolean;
  readonly spoiledReplaced: boolean;
  readonly caughtAttempt: number | null;
  readonly withHint: boolean;
  readonly checklistChecked: boolean;
  readonly served: boolean;
  readonly selectedIngredientId: string | null;
  readonly lastFreshMessage: string | null;
}

export interface SessionState {
  readonly schemaVersion: 1;
  readonly orderOrder: OrderId[];
  readonly progress: Record<OrderId, OrderProgress>;
  readonly unlockedReasons: number[];
  readonly startedAtMs: number;
}

export function emptyProgress(orderId: OrderId): OrderProgress {
  return {
    orderId,
    wrongAttempts: 0,
    hintOpened: false,
    spoiledReplaced: false,
    caughtAttempt: null,
    withHint: false,
    checklistChecked: false,
    served: false,
    selectedIngredientId: null,
    lastFreshMessage: null,
  };
}

export function createSession(now = Date.now()): SessionState {
  return {
    schemaVersion: 1,
    orderOrder: [],
    progress: {
      1: emptyProgress(1),
      2: emptyProgress(2),
      3: emptyProgress(3),
      4: emptyProgress(4),
    },
    unlockedReasons: [],
    startedAtMs: now,
  };
}

export function canServe(progress: OrderProgress): boolean {
  return progress.spoiledReplaced && !progress.served;
}

export function isServeBlocked(progress: OrderProgress): boolean {
  return !progress.spoiledReplaced;
}

export function selectIngredient(
  progress: OrderProgress,
  ingredientId: string,
): OrderProgress {
  return { ...progress, selectedIngredientId: ingredientId, lastFreshMessage: null };
}

export interface ReplaceResult {
  readonly progress: OrderProgress;
  readonly outcome: 'wrong' | 'hint-ready' | 'correct' | 'noop';
}

/** Wrong pick → +1 attempt; after 2 wrong → hint; correct → replace + unlock serve. */
export function replaceSelected(
  order: OrderDef,
  progress: OrderProgress,
): ReplaceResult {
  if (progress.spoiledReplaced || progress.served) {
    return { progress, outcome: 'noop' };
  }
  const selectedId = progress.selectedIngredientId;
  if (!selectedId) return { progress, outcome: 'noop' };

  const spoiled = spoiledIngredient(order);
  if (selectedId === spoiled.id) {
    const attempt = progress.wrongAttempts + 1;
    const next: OrderProgress = {
      ...progress,
      spoiledReplaced: true,
      caughtAttempt: attempt,
      withHint: progress.hintOpened || progress.wrongAttempts >= 2,
      selectedIngredientId: selectedId,
      lastFreshMessage: null,
    };
    return { progress: next, outcome: 'correct' };
  }

  const ingredient = order.ingredients.find((i) => i.id === selectedId);
  const wrongAttempts = progress.wrongAttempts + 1;
  const hintOpened = progress.hintOpened || wrongAttempts >= 2;
  const next: OrderProgress = {
    ...progress,
    wrongAttempts,
    hintOpened,
    lastFreshMessage: ingredient?.freshWhy ?? 'этот свежий, вот почему',
  };
  return {
    progress: next,
    outcome: hintOpened && !progress.hintOpened ? 'hint-ready' : 'wrong',
  };
}

export function markServed(
  state: SessionState,
  orderId: OrderId,
  checklistChecked: boolean,
): SessionState {
  const prev = state.progress[orderId];
  if (!prev.spoiledReplaced || prev.served) return state;

  const orderOrder = state.orderOrder.includes(orderId)
    ? state.orderOrder
    : [...state.orderOrder, orderId];

  const order = orderId;
  const reasonId = ([1, 2, 3, 4] as const).includes(order)
    ? ({ 1: 1, 2: 2, 3: 3, 4: 3 } as const)[order]
    : 1;

  const unlockedReasons = state.unlockedReasons.includes(reasonId)
    ? state.unlockedReasons
    : [...state.unlockedReasons, reasonId];

  return {
    ...state,
    orderOrder,
    unlockedReasons,
    progress: {
      ...state.progress,
      [orderId]: {
        ...prev,
        served: true,
        checklistChecked,
      },
    },
  };
}

export function servedCount(state: SessionState): number {
  return ([1, 2, 3, 4] as OrderId[]).filter((id) => state.progress[id].served).length;
}

export function allServed(state: SessionState): boolean {
  return servedCount(state) === 4;
}

export function scoreWithoutHint(state: SessionState): number {
  return ([1, 2, 3, 4] as OrderId[]).filter((id) => {
    const p = state.progress[id];
    return p.served && p.spoiledReplaced && !p.withHint;
  }).length;
}

export function extraAttempts(state: SessionState): number {
  return ([1, 2, 3, 4] as OrderId[]).reduce((sum, id) => {
    const p = state.progress[id];
    if (!p.served || p.caughtAttempt == null) return sum;
    return sum + Math.max(0, p.caughtAttempt - 1);
  }, 0);
}

export function visitorOrderTitles(
  state: SessionState,
  titleOf: (id: OrderId) => string,
): string[] {
  return state.orderOrder.map(titleOf);
}

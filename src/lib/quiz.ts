import type { OrderId, OrderScenario } from '../data/scenario';
import { getOrder } from '../data/scenario';

export interface OrderProgress {
  readonly orderId: OrderId;
  readonly triedWrongIds: readonly string[];
  readonly hintOpened: boolean;
  readonly solved: boolean;
  readonly firstTry: boolean;
  readonly lastReply: string | null;
  readonly stage: 'story' | 'no' | 'hint' | 'yes';
}

export interface SessionState {
  readonly schemaVersion: 3;
  readonly orderOrder: OrderId[];
  readonly progress: Record<OrderId, OrderProgress>;
  readonly startedAtMs: number;
  readonly billPlayed: boolean;
  /** Legacy field of the saved schema. Never persisted as true: the facade comes first on every load. */
  readonly entered: boolean;
}

export function emptyProgress(orderId: OrderId): OrderProgress {
  return {
    orderId,
    triedWrongIds: [],
    hintOpened: false,
    solved: false,
    firstTry: false,
    lastReply: null,
    stage: 'story',
  };
}

export function createSession(now = Date.now(), entered = false): SessionState {
  return {
    schemaVersion: 3,
    orderOrder: [],
    progress: {
      1: emptyProgress(1),
      2: emptyProgress(2),
      3: emptyProgress(3),
      4: emptyProgress(4),
    },
    startedAtMs: now,
    billPlayed: false,
    entered,
  };
}

export type PickResult =
  | { kind: 'ignored' }
  | { kind: 'wrong'; progress: OrderProgress; reply: string }
  | { kind: 'hint'; progress: OrderProgress; reply: string }
  | { kind: 'correct'; progress: OrderProgress };

/** Repeat click on an already chosen wrong option does not count. */
export function pickOption(
  order: OrderScenario,
  progress: OrderProgress,
  optionId: string,
): PickResult {
  if (progress.solved) return { kind: 'ignored' };

  const option = order.options.find((o) => o.id === optionId);
  if (!option) return { kind: 'ignored' };

  if (!option.correct && progress.triedWrongIds.includes(optionId)) {
    return { kind: 'ignored' };
  }

  if (option.correct) {
    const firstTry = progress.triedWrongIds.length === 0;
    const next: OrderProgress = {
      ...progress,
      solved: true,
      firstTry,
      lastReply: order.correctExplanation,
      stage: 'yes',
    };
    return { kind: 'correct', progress: next };
  }

  const triedWrongIds = [...progress.triedWrongIds, optionId];
  const hintOpened = progress.hintOpened || triedWrongIds.length >= 2;
  const next: OrderProgress = {
    ...progress,
    triedWrongIds,
    hintOpened,
    lastReply: option.wrongReply,
    stage: hintOpened ? 'hint' : 'no',
  };
  return {
    kind: hintOpened && !progress.hintOpened ? 'hint' : 'wrong',
    progress: next,
    reply: option.wrongReply,
  };
}

export function markServed(state: SessionState, orderId: OrderId): SessionState {
  const prev = state.progress[orderId];
  if (!prev.solved) return state;
  const orderOrder = state.orderOrder.includes(orderId)
    ? state.orderOrder
    : [...state.orderOrder, orderId];
  return { ...state, orderOrder };
}

export function servedCount(state: SessionState): number {
  return ([1, 2, 3, 4] as OrderId[]).filter((id) => state.progress[id].solved).length;
}

export function allSolved(state: SessionState): boolean {
  return servedCount(state) === 4;
}

export function firstTryScore(state: SessionState): number {
  return ([1, 2, 3, 4] as OrderId[]).filter((id) => {
    const p = state.progress[id];
    return p.solved && p.firstTry;
  }).length;
}

export function titleOf(id: OrderId): string {
  return getOrder(id).title;
}

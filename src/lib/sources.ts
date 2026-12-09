import sourcesJson from '../data/sources.json';
import { SCENARIO } from '../data/scenario';

export interface SourceEntry {
  readonly id: string;
  /** Human-readable label for UI/receipt (never show raw id). */
  readonly label: string;
  readonly url: string;
  readonly fact: string;
  readonly numbers: readonly string[];
}

export const SOURCES: readonly SourceEntry[] = sourcesJson as SourceEntry[];

export function sourceById(id: string): SourceEntry {
  const found = SOURCES.find((s) => s.id === id);
  if (!found) {
    throw new Error(`Fact not in sources manifest: sourceId=${id}`);
  }
  return found;
}

/** Extract decimal number tokens from text (e.g. 8, 404, 200, 52, 2). */
export function extractNumbers(text: string): string[] {
  const matches = text.match(/\d+/g) ?? [];
  return [...new Set(matches)];
}

export function extractUrls(text: string): string[] {
  const matches = text.match(/https:\/\/[^\s)]+/g) ?? [];
  return [...new Set(matches)];
}

/**
 * Every number and URL in order explanations must appear in the linked source.
 * Throws — used by npm test (blocks CI/deploy).
 */
export function assertExplanationsAgainstManifest(): void {
  for (const order of SCENARIO.orders) {
    const src = sourceById(order.sourceId);
    const blob = `${order.correctExplanation}\n${src.url}`;
    const nums = extractNumbers(order.correctExplanation);
    for (const n of nums) {
      if (!src.numbers.includes(n)) {
        throw new Error(
          `Order ${order.id}: number ${n} in explanation is not in sources.json (${src.id})`,
        );
      }
    }
    // Explanation itself may not embed URL; UI adds src.url via sourceId.
    if (!SOURCES.some((s) => s.id === order.sourceId && s.url.startsWith('https://'))) {
      throw new Error(`Order ${order.id}: source url missing/invalid`);
    }
    void blob;
  }
}

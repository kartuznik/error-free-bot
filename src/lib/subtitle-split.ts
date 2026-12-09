/**
 * Splits bartender text into cinema subtitles.
 * Pure: `fits` decides whether a candidate still fits the subtitle box (≤3 lines in the browser,
 * a character budget in unit tests).
 */

/** Sentence boundary: after . ! ? … (and closing quotes), before an upper-case letter / digit / opening quote. */
const SENTENCE_BREAK = /(?<=[.!?…]["»”)]*)\s+(?=["«“(]?[А-ЯЁA-Z0-9])/u;
const CLAUSE_BREAK = /(?<=[,;:—–])\s+/u;

export function splitSentences(text: string): string[] {
  return text
    .trim()
    .split(SENTENCE_BREAK)
    .map((s) => s.trim())
    .filter(Boolean);
}

function splitByWords(text: string, fits: (s: string) => boolean): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (fits(cand) || !cur) cur = cand;
    else {
      out.push(cur);
      cur = w;
    }
  }
  if (cur) out.push(cur);
  return out;
}

/** A sentence that does not fit alone is cut at clause marks, then at words. */
function expandUnit(sentence: string, fits: (s: string) => boolean): string[] {
  if (fits(sentence)) return [sentence];
  const clauses = sentence.split(CLAUSE_BREAK).filter(Boolean);
  const out: string[] = [];
  let cur = '';
  for (const c of clauses) {
    if (!fits(c)) {
      if (cur) out.push(cur);
      cur = '';
      out.push(...splitByWords(c, fits));
      continue;
    }
    const cand = cur ? `${cur} ${c}` : c;
    if (fits(cand)) cur = cand;
    else {
      if (cur) out.push(cur);
      cur = c;
    }
  }
  if (cur) out.push(cur);
  return out;
}

export function chunkSubtitles(text: string, fits: (s: string) => boolean): string[] {
  const units = splitSentences(text).flatMap((s) => expandUnit(s, fits));
  const chunks: string[] = [];
  let cur = '';
  for (const u of units) {
    const cand = cur ? `${cur} ${u}` : u;
    if (fits(cand)) cur = cand;
    else {
      if (cur) chunks.push(cur);
      cur = u;
    }
  }
  if (cur) chunks.push(cur);
  return chunks;
}

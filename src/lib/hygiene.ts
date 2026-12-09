import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

/** Port of standards hygiene_scan patterns relevant to public sites (TS). */
const RULES: { id: string; re: RegExp }[] = [
  {
    id: 'SECRET_KEY',
    re: /\b(?:sk|pk|rk)-[A-Za-z0-9]{12,}\b|api[_-]?key\s*[:=]\s*['"][^'"]{8,}/i,
  },
  {
    id: 'WEBHOOK_PATH',
    re: /\/(?:hooks?|webhook)s?\/[A-Za-z0-9._/-]{6,}/i,
  },
  {
    id: 'HOST_PORT',
    re: /\b(?:\d{1,3}\.){3}\d{1,3}:\d{2,5}\b/,
  },
  {
    id: 'UNIT_NAME',
    re: /\b[A-Za-z0-9][A-Za-z0-9_@.-]*\.(?:service|socket)\b/,
  },
];

const TEXT_EXT = new Set([
  '.html',
  '.js',
  '.css',
  '.json',
  '.txt',
  '.md',
  '.svg',
  '.map',
  '.ts',
]);

function walk(dir: string, out: string[] = []): string[] {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === '_incoming') continue;
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

export interface HygieneHit {
  readonly file: string;
  readonly rule: string;
  readonly line: number;
  readonly excerpt: string;
}

export function scanHygieneRoots(roots: string[], cwd = process.cwd()): HygieneHit[] {
  const hits: HygieneHit[] = [];
  for (const root of roots) {
    const abs = join(cwd, root);
    for (const file of walk(abs)) {
      const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
      if (!TEXT_EXT.has(ext)) continue;
      let text: string;
      try {
        text = readFileSync(file, 'utf8');
      } catch {
        continue;
      }
      const lines = text.split(/\r?\n/);
      lines.forEach((line, i) => {
        for (const rule of RULES) {
          if (rule.re.test(line)) {
            hits.push({
              file: relative(cwd, file).replace(/\\/g, '/'),
              rule: rule.id,
              line: i + 1,
              excerpt: line.trim().slice(0, 120),
            });
          }
        }
      });
    }
  }
  return hits;
}

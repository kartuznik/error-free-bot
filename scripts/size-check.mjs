import { readdirSync, statSync } from 'node:fs';
import { join, basename } from 'node:path';

const DIST = 'dist';
const BAR_MAX = 4 * 1024 * 1024;
const FIRST_MAX = 600 * 1024;

function walk(dir, pred = () => true, out = []) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return out;
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    const st = statSync(p);
    if (st.isDirectory()) walk(p, pred, out);
    else if (pred(p, name, st)) out.push({ path: p, name, size: st.size });
  }
  return out;
}

function sum(files) {
  return files.reduce((a, f) => a + f.size, 0);
}

function fileSize(name) {
  const p = join(DIST, 'bar', name);
  try {
    return statSync(p).size;
  } catch {
    return 0;
  }
}

const barFiles = walk(join(DIST, 'bar'));
const barBytes = sum(barFiles);

const deferred = /\.(webm|mp4)$/i;
// Receipt palette encoder (upng/pako) is dynamic-imported on PNG save — not first paint.
const deferredChunk = /upng|pako/i;
const appFiles = walk(DIST, (p, name) => {
  const norm = p.replace(/\\/g, '/');
  if (norm.includes('/bar/')) return false;
  if (deferred.test(name)) return false;
  if (deferredChunk.test(name)) return false;
  return true;
});
const appBytes = sum(appFiles);

// One viewport at a time: desktop uses desktop+poster; mobile uses mobile still only (no video).
const desktopFirst = appBytes + fileSize('F_story_desktop.jpg') + fileSize('F_story_poster.jpg');
const mobileFirst = appBytes + fileSize('F_story_mobile.jpg');
const firstBytes = Math.max(desktopFirst, mobileFirst);

console.log(
  `size-check: bar assets = ${barBytes} bytes (${(barBytes / 1024 / 1024).toFixed(2)} MiB), limit ${BAR_MAX}`,
);
console.log(
  `size-check: first screen desktop=${(desktopFirst / 1024).toFixed(1)} KiB mobile=${(mobileFirst / 1024).toFixed(1)} KiB (max ${(firstBytes / 1024).toFixed(1)} KiB), limit ${FIRST_MAX / 1024} KiB`,
);

let failed = false;
if (barBytes > BAR_MAX) {
  console.error('FAIL: dist/bar exceeds 4 MiB');
  failed = true;
}
if (firstBytes > FIRST_MAX) {
  console.error('FAIL: first screen without deferred media exceeds 600 KiB');
  failed = true;
}
if (failed) process.exit(1);
console.log('size-check: OK');

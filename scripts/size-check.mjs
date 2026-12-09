import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const DIST = 'dist';
const BAR_MAX = 4.5 * 1024 * 1024; // v6: +final idle loop (≈0.85 MiB)
const FIRST_MAX = 600 * 1024;
const AUDIO_MAX = 1.2 * 1024 * 1024;
const AUDIO_FILE_MAX = 300 * 1024;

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

// Sound is its own budget (webm + mp3 together) and never part of the first screen.
const audioFiles = walk(join(DIST, 'audio'));
const audioBytes = sum(audioFiles);
const audioBiggest = audioFiles.reduce((a, f) => (f.size > a.size ? f : a), { name: '-', size: 0 });

const deferred = /\.(webm|mp4)$/i;
// Lazy chunks: PNG quantizer (receipt) and the Web Audio engine (only after sound is enabled).
const deferredChunk = /upng|pako|audio-engine/i;
const appFiles = walk(DIST, (p, name) => {
  const norm = p.replace(/\\/g, '/');
  if (norm.includes('/bar/') || norm.includes('/audio/')) return false;
  if (deferred.test(name)) return false;
  if (deferredChunk.test(name)) return false;
  return true;
});
const appBytes = sum(appFiles);

// First paint: app + fonts + plaque texture + entrance still (video/audio deferred).
const desktopFirst = appBytes + fileSize('entrance_1280.jpg');
const mobileFirst = appBytes + fileSize('entrance_m.jpg');
const firstBytes = Math.max(desktopFirst, mobileFirst);

console.log(
  `size-check: bar assets = ${barBytes} bytes (${(barBytes / 1024 / 1024).toFixed(2)} MiB), limit ${BAR_MAX}`,
);
console.log(
  `size-check: first screen desktop=${(desktopFirst / 1024).toFixed(1)} KiB mobile=${(mobileFirst / 1024).toFixed(1)} KiB (max ${(firstBytes / 1024).toFixed(1)} KiB), limit ${FIRST_MAX / 1024} KiB`,
);
console.log(
  `size-check: audio = ${audioBytes} bytes (${(audioBytes / 1024).toFixed(1)} KiB, ${audioFiles.length} files, biggest ${audioBiggest.name} ${(audioBiggest.size / 1024).toFixed(1)} KiB), limit ${(AUDIO_MAX / 1024).toFixed(0)} KiB total / ${AUDIO_FILE_MAX / 1024} KiB per file`,
);

let failed = false;
if (barBytes > BAR_MAX) {
  console.error('FAIL: dist/bar exceeds 4.5 MiB');
  failed = true;
}
if (firstBytes > FIRST_MAX) {
  console.error('FAIL: first screen without deferred media exceeds 600 KiB');
  failed = true;
}
if (audioFiles.length === 0) {
  console.error('FAIL: dist/audio is empty');
  failed = true;
}
if (audioBytes > AUDIO_MAX) {
  console.error('FAIL: dist/audio exceeds 1.2 MiB');
  failed = true;
}
if (audioBiggest.size > AUDIO_FILE_MAX) {
  console.error('FAIL: an audio file exceeds 300 KiB');
  failed = true;
}
if (failed) process.exit(1);
console.log('size-check: OK');

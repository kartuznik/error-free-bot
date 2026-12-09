/**
 * v5 asset build: seamless audio loops + wooden plaque texture.
 * Inputs (not committed): _incoming/v5/raw/{rain,bar,glass,door}.mp3, raw/wood/Wood051_1K-JPG_Color.jpg
 * Outputs (committed): public/audio/*.{webm,mp3}, public/ui/wood.jpg
 * Run: node scripts/build-audio.mjs   (ffmpeg comes from the ffmpeg-static devDependency)
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import ffmpegPath from 'ffmpeg-static';

const ROOT = process.cwd();
const RAW = join(ROOT, '_incoming', 'v5', 'raw');
const AUDIO = join(ROOT, 'public', 'audio');
const UI = join(ROOT, 'public', 'ui');
mkdirSync(AUDIO, { recursive: true });
mkdirSync(UI, { recursive: true });

function ff(args) {
  execFileSync(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-y', ...args], {
    stdio: 'inherit',
  });
}

/** Seamless loop: cut [start, start+len], crossfade tail into head over `xf` seconds. */
function loopGraph(len, xf) {
  return [
    `[0:a]atrim=0:${xf},asetpts=PTS-STARTPTS[head]`,
    `[0:a]atrim=${len - xf}:${len},asetpts=PTS-STARTPTS[tail]`,
    `[0:a]atrim=${xf}:${len - xf},asetpts=PTS-STARTPTS[mid]`,
    // equal-power crossfade written by hand (acrossfade drops a clip that is exactly `xf` long)
    `[tail]afade=t=out:st=0:d=${xf}:curve=qsin[tf]`,
    `[head]afade=t=in:st=0:d=${xf}:curve=qsin[hf]`,
    `[tf][hf]amix=inputs=2:duration=longest:normalize=0[cf]`,
    `[cf][mid]concat=n=2:v=0:a=1[loop]`,
  ].join(';');
}

function render(name, inputArgs, graph, finalLabel, opusK, mp3K) {
  // loudnorm internally upsamples to 192 kHz; resample back or mp3 muxing breaks.
  const norm = `[${finalLabel}]loudnorm=I=-23:TP=-3:LRA=7,aresample=48000[out]`;
  const fc = `${graph};${norm}`;
  ff([
    ...inputArgs,
    '-filter_complex',
    fc,
    '-map',
    '[out]',
    '-ac',
    '2',
    '-c:a',
    'libopus',
    '-b:a',
    `${opusK}k`,
    '-vbr',
    'on',
    join(AUDIO, `${name}.webm`),
  ]);
  ff([
    ...inputArgs,
    '-filter_complex',
    fc,
    '-map',
    '[out]',
    '-ac',
    '2',
    '-ar',
    '44100',
    '-c:a',
    'libmp3lame',
    '-b:a',
    `${mp3K}k`,
    join(AUDIO, `${name}.mp3`),
  ]);
}

// rain: 24.4 s source, use ~23.6 s with 1.5 s crossfade -> ~22 s loop
render(
  'rain',
  ['-ss', '0.2', '-t', '23.6', '-i', join(RAW, 'rain.mp3')],
  loopGraph(23.6, 1.5),
  'loop',
  40,
  56,
);

// bar chatter: 26 s window starting at 70 s (quietest, no peaks), 2 s crossfade -> 24 s loop
render(
  'bar',
  ['-ss', '70', '-t', '26', '-i', join(RAW, 'bar.mp3')],
  loopGraph(26, 2),
  'loop',
  40,
  56,
);

// glass: sprite of 4 clinks, each exactly 2.4 s (offsets i * 2.4)
const clinks = [0.6, 3.45, 9.3, 11.6];
const glassGraph = clinks
  .map(
    (s, i) =>
      `[0:a]atrim=${s}:${(s + 2.4).toFixed(2)},asetpts=PTS-STARTPTS,afade=t=out:st=2.1:d=0.3[c${i}]`,
  )
  .join(';');
render(
  'glass',
  ['-i', join(RAW, 'glass.mp3')],
  `${glassGraph};${clinks.map((_, i) => `[c${i}]`).join('')}concat=n=4:v=0:a=1[all]`,
  'all',
  40,
  64,
);

// door: first 3.6 s (handle, keys, door), short fade out
render(
  'door',
  ['-t', '3.6', '-i', join(RAW, 'door.mp3')],
  '[0:a]afade=t=out:st=3.2:d=0.4[all]',
  'all',
  40,
  64,
);

// wood texture: Wood051 1K colour map -> 512 px, smallest JPEG quality that stays <= 56 KB
const woodSrc = join(RAW, 'wood', 'Wood051_1K-JPG_Color.jpg');
if (existsSync(woodSrc)) {
  const out = join(UI, 'wood.jpg');
  for (const q of [2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 18, 22, 26, 31]) {
    ff(['-i', woodSrc, '-vf', 'scale=512:512:flags=lanczos', '-q:v', String(q), '-frames:v', '1', out]);
    const size = statSync(out).size;
    if (size <= 56 * 1024) {
      console.log(`wood.jpg q=${q} ${size} bytes`);
      break;
    }
  }
}

for (const f of ['rain', 'bar', 'glass', 'door']) {
  for (const ext of ['webm', 'mp3']) {
    console.log(`${f}.${ext}`, statSync(join(AUDIO, `${f}.${ext}`)).size, 'bytes');
  }
}

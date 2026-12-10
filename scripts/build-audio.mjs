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

// door (v8): wooden door (LampEight, CC0) + shop bell (bigspamtonfan69, CC0, silence trimmed).
// Raw: _incoming/v7/raw/door_lampeight.mp3 + _incoming/v8/raw/door_bell.mp3 (from botobar_v8_pack).
const RAW7 = join(ROOT, '_incoming', 'v7', 'raw');
const RAW8 = join(ROOT, '_incoming', 'v8', 'raw');
render(
  'door',
  ['-i', join(RAW7, 'door_lampeight.mp3'), '-i', join(RAW8, 'door_bell.mp3')],
  [
    '[0:a]atrim=0:2.85,asetpts=PTS-STARTPTS,afade=t=out:st=2.45:d=0.4[d]',
    // preview has ~0.62 s of silence up front — cut it, match loudness to the door, start with the creak
    '[1:a]atrim=0.62:3.6,asetpts=PTS-STARTPTS,volume=0.85,adelay=320|320,afade=t=out:st=2.6:d=0.5[b]',
    '[d][b]amix=inputs=2:duration=longest:normalize=0[all]',
  ].join(';'),
  'all',
  40,
  64,
);
for (const f of ['rain', 'bar', 'glass', 'door']) {
  for (const ext of ['webm', 'mp3']) {
    console.log(`${f}.${ext}`, statSync(join(AUDIO, `${f}.${ext}`)).size, 'bytes');
  }
}

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ffmpegPath = require('ffmpeg-static');

if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
  console.error('FAIL: ffmpeg-static binary missing:', ffmpegPath);
  process.exit(1);
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sonicforge-test-'));
const srcWav = path.join(tmpDir, 'test-source.wav');
const cutMp3 = path.join(tmpDir, 'test-cut.mp3');
const cutFlac = path.join(tmpDir, 'test-cut-fast.flac');

try {
  // 1. Generate a 10s synthetic stereo studio test tone (440Hz + rhythmic beats)
  const gen = spawnSync(
    ffmpegPath,
    [
      '-y',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=10',
      '-ac',
      '2',
      '-ar',
      '44100',
      srcWav,
    ],
    { encoding: 'utf-8' }
  );
  if (gen.status !== 0 || !fs.existsSync(srcWav)) {
    throw new Error('Failed to generate test WAV: ' + gen.stderr);
  }

  // 2. Test exact A-B cut (2.000s -> 6.500s = 4.500s exact) with fade-in/out to MP3 320k
  const cut1 = spawnSync(
    ffmpegPath,
    [
      '-y',
      '-ss',
      '2.000',
      '-t',
      '4.500',
      '-i',
      srcWav,
      '-vn',
      '-af',
      'afade=t=in:st=0:d=0.3,afade=t=out:st=4.2:d=0.3',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '320k',
      cutMp3,
    ],
    { encoding: 'utf-8' }
  );
  if (cut1.status !== 0 || !fs.existsSync(cutMp3)) {
    throw new Error('MP3 cut failed: ' + cut1.stderr);
  }

  // 3. Test exact A-B cut with 1.5x speed baked (pitch preserved) to FLAC lossless
  const cut2 = spawnSync(
    ffmpegPath,
    [
      '-y',
      '-ss',
      '1.000',
      '-t',
      '6.000',
      '-i',
      srcWav,
      '-vn',
      '-af',
      'atempo=1.5000',
      '-c:a',
      'flac',
      cutFlac,
    ],
    { encoding: 'utf-8' }
  );
  if (cut2.status !== 0 || !fs.existsSync(cutFlac)) {
    throw new Error('FLAC speed cut failed: ' + cut2.stderr);
  }

  // 4. Verify music-metadata parses duration accurately on both exported files
  const mm = await import('music-metadata');
  const metaMp3 = await mm.parseFile(cutMp3, { duration: true });
  const metaFlac = await mm.parseFile(cutFlac, { duration: true });

  const mp3Dur = metaMp3.format.duration || 0;
  const flacDur = metaFlac.format.duration || 0;

  console.log(`MP3 cut duration:  ${mp3Dur.toFixed(3)}s (expected ~4.50s)`);
  console.log(`FLAC 1.5x duration: ${flacDur.toFixed(3)}s (expected ~4.00s)`);

  if (Math.abs(mp3Dur - 4.5) > 0.25) {
    throw new Error(`Unexpected MP3 duration: ${mp3Dur}`);
  }
  if (Math.abs(flacDur - 4.0) > 0.25) {
    throw new Error(`Unexpected FLAC 1.5x duration: ${flacDur}`);
  }

  console.log('PASS: Offline FFmpeg cutting, speed baking & music-metadata verification succeeded.');
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

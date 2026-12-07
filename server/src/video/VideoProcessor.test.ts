import assert from 'assert';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import { execFile } from 'child_process';
import { promisify } from 'util';
import { VideoProcessor } from './VideoProcessor';

const execFileAsync = promisify(execFile);

async function run() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'flow-video-test-'));
  const clip1 = path.join(tmpDir, 'clip1.mp4');
  const clip2 = path.join(tmpDir, 'clip2.mp4');
  const lastFrame = path.join(tmpDir, 'clip1_last.png');
  const stitched = path.join(tmpDir, 'stitched.mp4');

  try {
    // Generate two synthetic 1-second test clips using ffmpeg
    await execFileAsync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'color=c=blue:s=320x240:d=1',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip1,
    ]);
    await execFileAsync('ffmpeg', [
      '-y', '-f', 'lavfi', '-i', 'color=c=red:s=320x240:d=1',
      '-f', 'lavfi', '-i', 'anullsrc=r=44100:cl=stereo', '-t', '1',
      '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', clip2,
    ]);

    const processor = new VideoProcessor();

    // Test 1: Extract exact last frame
    await processor.extractLastFrame(clip1, lastFrame);
    const frameStat = await fs.stat(lastFrame);
    assert(frameStat.size > 100, 'Extracted last frame PNG should be non-empty');

    // Test 2: Stitch clips
    await processor.stitchClips([clip1, clip2], stitched);
    const stitchedDur = await processor.getDurationSec(stitched);
    assert(stitchedDur >= 1.8 && stitchedDur <= 2.3, `Expected ~2s stitched video, got ${stitchedDur}s`);

    console.log(`PASS: Last frame extracted (${frameStat.size} bytes) & stitched video (${stitchedDur.toFixed(2)}s).`);
  } finally {
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});

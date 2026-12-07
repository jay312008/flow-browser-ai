import { execFile } from 'child_process';
import { promisify } from 'util';
import fs from 'fs/promises';
import path from 'path';

const execFileAsync = promisify(execFile);

export class VideoProcessor {
  /**
   * Extracts the exact final frame of a video file as a high-quality PNG.
   * This frame is uploaded to Google Flow as the starting reference for the next clip
   * to guarantee seamless visual continuity.
   */
  public async extractLastFrame(videoPath: string, outputImagePath: string): Promise<string> {
    await fs.mkdir(path.dirname(outputImagePath), { recursive: true });

    await execFileAsync('ffmpeg', [
      '-y',
      '-sseof',
      '-0.1',
      '-i',
      videoPath,
      '-update',
      '1',
      '-frames:v',
      '1',
      '-q:v',
      '2',
      outputImagePath,
    ]);

    return outputImagePath;
  }

  /**
   * Returns the duration of a video in seconds using ffprobe.
   */
  public async getDurationSec(videoPath: string): Promise<number> {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      videoPath,
    ]);
    const parsed = parseFloat(stdout.trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }

  /**
   * Stitches multiple continuous clips into a single seamless MP4 ready for social media.
   */
  public async stitchClips(clipPaths: string[], outputPath: string): Promise<string> {
    if (clipPaths.length === 0) {
      throw new Error('No clips provided for stitching.');
    }

    await fs.mkdir(path.dirname(outputPath), { recursive: true });

    if (clipPaths.length === 1) {
      await fs.copyFile(clipPaths[0], outputPath);
      return outputPath;
    }

    const listPath = `${outputPath}.concat.txt`;
    const listContent = clipPaths
      .map((p) => `file '${path.resolve(p).replace(/'/g, "'\\''")}'`)
      .join('\n');
    await fs.writeFile(listPath, listContent, 'utf-8');

    try {
      // Re-encode with consistent H.264/AAC parameters so clips from different generations
      // concatenate cleanly without timestamp glitches.
      await execFileAsync('ffmpeg', [
        '-y',
        '-f',
        'concat',
        '-safe',
        '0',
        '-i',
        listPath,
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '20',
        '-pix_fmt',
        'yuv420p',
        '-c:a',
        'aac',
        '-movflags',
        '+faststart',
        outputPath,
      ]);
    } finally {
      await fs.unlink(listPath).catch(() => {});
    }

    return outputPath;
  }
}

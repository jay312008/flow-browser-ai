import path from 'path';
import fs from 'fs/promises';
import { v4 as uuidv4 } from 'uuid';
import { BrowserManager } from '../browser/BrowserManager';
import { NvidiaClient } from '../ai/NvidiaClient';
import { VideoProcessor } from '../video/VideoProcessor';
import { BrowserAgent } from './BrowserAgent';
import { AgentJob, JobStepLog, VideoArtifact } from '../types';

export interface StoryboardClip {
  clipNumber: number;
  prompt: string;
  continuityNote: string;
}

export class FlowContinuityPipeline {
  private readonly agent: BrowserAgent;

  constructor(
    private readonly browser: BrowserManager,
    private readonly nvidia: NvidiaClient,
    private readonly videoProcessor: VideoProcessor,
    private readonly videosDir: string
  ) {
    this.agent = new BrowserAgent(browser, nvidia);
  }

  /**
   * Executes the full Google Flow long-form continuity pipeline:
   * 1. Storyboards the prompt into N sequential clips (~8s each).
   * 2. For each clip:
   *    - If clip > 1, uploads the previous clip's exact last frame as the starting reference.
   *    - Submits the clip prompt to Google Flow and monitors until generation finishes.
   *    - Extracts/downloads the generated MP4.
   *    - Runs Vision QA on the last frame to verify visual quality.
   *    - Extracts the exact last frame via FFmpeg for the next clip.
   * 3. Stitches all clips into a single seamless MP4 ready for social media.
   */
  public async run(
    job: AgentJob,
    onUpdate: (job: AgentJob) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const log = (message: string, level: JobStepLog['level'] = 'info') => {
      job.logs.push({ timestamp: new Date().toISOString(), message, level });
      job.updatedAt = new Date().toISOString();
      onUpdate(job);
    };

    const setStage = (stage: string) => {
      job.stage = stage;
      job.updatedAt = new Date().toISOString();
      onUpdate(job);
    };

    const targetSec = job.targetDurationSec ?? 60;
    const clipCount = Math.max(1, Math.min(12, Math.ceil(targetSec / 8)));
    job.clipCount = clipCount;

    setStage('Planning storyboard');
    log(`Planning ${clipCount}-clip continuous storyboard (~${targetSec}s total)...`);

    const storyboard = await this.generateStoryboard(job.prompt, clipCount);
    log(`Storyboard ready with ${storyboard.length} connected scenes.`, 'success');

    const jobDir = path.join(this.videosDir, job.id);
    await fs.mkdir(jobDir, { recursive: true });

    let previousLastFramePath: string | null = null;
    const downloadedClipPaths: string[] = [];

    // Ensure we are on Google Flow
    const currentUrl = this.browser.getPage().url();
    if (!currentUrl.includes('labs.google')) {
      setStage('Opening Google Flow');
      log('Navigating to Google Flow...');
      await this.browser.navigate('https://labs.google/fx/tools/flow');
      await new Promise((r) => setTimeout(r, 3000));
    }

    for (let i = 0; i < storyboard.length; i++) {
      if (signal?.aborted) throw new Error('Pipeline cancelled by user.');

      const scene = storyboard[i];
      job.currentClip = i + 1;
      setStage(`Clip ${i + 1}/${storyboard.length}: Preparing`);
      log(`--- Starting Clip ${i + 1}/${storyboard.length} ---`, 'info');

      // Step A: Upload previous clip's last frame as starting reference for continuity
      if (previousLastFramePath) {
        setStage(`Clip ${i + 1}/${storyboard.length}: Uploading last-frame reference`);
        log(`Uploading last frame from Clip ${i} as starting reference...`, 'action');
        const uploaded = await this.browser.uploadFileToInput(previousLastFramePath);
        if (!uploaded) {
          // Ask the general browser agent to open the image/frame upload dialog
          await this.agent.runTask(
            'Click the button to add a starting reference image or frame in Google Flow so a file input appears.',
            (stepLog) => log(stepLog.message, stepLog.level),
            { maxSteps: 5, signal }
          );
          await this.browser.uploadFileToInput(previousLastFramePath);
        }
        await new Promise((r) => setTimeout(r, 1500));
      }

      // Step B: Enter prompt and trigger generation
      setStage(`Clip ${i + 1}/${storyboard.length}: Submitting prompt`);
      log(`Prompting Google Flow: "${scene.prompt}"`, 'action');
      await this.agent.runTask(
        `In Google Flow, enter the following video generation prompt into the prompt box and click the Generate button: "${scene.prompt}"`,
        (stepLog) => log(stepLog.message, stepLog.level),
        { maxSteps: 6, signal }
      );

      // Step C: Monitor generation until a new video element / download is ready
      setStage(`Clip ${i + 1}/${storyboard.length}: Generating video`);
      log('Monitoring Google Flow until video generation completes...', 'info');
      const clipPath = path.join(jobDir, `clip_${i + 1}.mp4`);
      await this.waitForAndExtractVideo(clipPath, log, signal);

      // Step D: Extract exact last frame via FFmpeg
      setStage(`Clip ${i + 1}/${storyboard.length}: Extracting last frame`);
      const lastFramePath = path.join(jobDir, `clip_${i + 1}_last.png`);
      await this.videoProcessor.extractLastFrame(clipPath, lastFramePath);
      const durationSec = await this.videoProcessor.getDurationSec(clipPath).catch(() => 8);
      log(`Extracted exact last frame for continuity (${durationSec.toFixed(1)}s clip).`, 'success');

      // Step E: Vision QA check on the extracted frame
      try {
        setStage(`Clip ${i + 1}/${storyboard.length}: Vision QA check`);
        const frameB64 = (await fs.readFile(lastFramePath)).toString('base64');
        const qa = await this.nvidia.inspectImage(
          frameB64,
          `Briefly verify if this final frame looks coherent and matches the scene: "${scene.prompt}". Reply with OK or WARN and a 1-sentence note.`
        );
        log(`Vision QA: ${qa.trim()}`, qa.toUpperCase().startsWith('WARN') ? 'warn' : 'success');
      } catch (err) {
        log(`Vision QA skipped: ${err instanceof Error ? err.message : String(err)}`, 'warn');
      }

      const artifact: VideoArtifact = {
        id: uuidv4(),
        jobId: job.id,
        filename: path.basename(clipPath),
        path: clipPath,
        clipIndex: i + 1,
        isFinal: false,
        lastFramePath,
        createdAt: new Date().toISOString(),
        durationSec,
      };
      job.videos.push(artifact);
      downloadedClipPaths.push(clipPath);
      previousLastFramePath = lastFramePath;
      onUpdate(job);
    }

    // Step F: Stitch all clips into one seamless final MP4
    setStage('Stitching final video');
    log(`Stitching ${downloadedClipPaths.length} continuous clips into final MP4...`, 'action');
    const finalPath = path.join(jobDir, `final_${job.id.slice(0, 8)}.mp4`);
    await this.videoProcessor.stitchClips(downloadedClipPaths, finalPath);
    const totalDuration = await this.videoProcessor.getDurationSec(finalPath).catch(() => targetSec);

    const finalArtifact: VideoArtifact = {
      id: uuidv4(),
      jobId: job.id,
      filename: path.basename(finalPath),
      path: finalPath,
      isFinal: true,
      createdAt: new Date().toISOString(),
      durationSec: totalDuration,
    };
    job.videos.push(finalArtifact);
    job.finalVideoId = finalArtifact.id;
    setStage('Completed');
    log(`Final stitched video ready (${totalDuration.toFixed(1)}s)!`, 'success');
  }

  private async generateStoryboard(
    userPrompt: string,
    clipCount: number
  ): Promise<StoryboardClip[]> {
    const raw = await this.nvidia.chat(
      [
        {
          role: 'system',
          content: `You are an expert AI video director for Google Flow.
Split the user's video concept into exactly ${clipCount} sequential ~8-second clips that flow seamlessly from the previous clip's last frame.
Respond ONLY with a valid JSON array of objects:
[{"clipNumber": 1, "prompt": "detailed visual + camera + action prompt", "continuityNote": "how it connects to the next shot"}]`,
        },
        {
          role: 'user',
          content: `Create a ${clipCount}-clip continuous storyboard for: ${userPrompt}`,
        },
      ],
      { role: 'planner', temperature: 0.4, maxTokens: 1500 }
    );

    try {
      const firstBracket = raw.indexOf('[');
      const lastBracket = raw.lastIndexOf(']');
      const jsonStr =
        firstBracket >= 0 && lastBracket > firstBracket
          ? raw.slice(firstBracket, lastBracket + 1)
          : raw;
      const parsed = JSON.parse(jsonStr) as StoryboardClip[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.slice(0, clipCount);
      }
    } catch {
      // Fallback to simple sequential prompts
    }

    return Array.from({ length: clipCount }, (_, i) => ({
      clipNumber: i + 1,
      prompt:
        i === 0
          ? userPrompt
          : `Seamlessly continue from the exact previous frame: ${userPrompt} (part ${i + 1} of ${clipCount})`,
      continuityNote: 'Continue motion and lighting smoothly from previous last frame.',
    }));
  }

  /**
   * Monitors the Google Flow page for a newly generated <video> element and extracts its MP4.
   */
  private async waitForAndExtractVideo(
    outputPath: string,
    log: (msg: string, level?: JobStepLog['level']) => void,
    signal?: AbortSignal
  ): Promise<void> {
    const page = this.browser.getPage();
    const existingSrcs = new Set<string>(
      await page.evaluate(() =>
        Array.from(document.querySelectorAll('video'))
          .map((v) => v.currentSrc || v.src)
          .filter(Boolean)
      )
    );

    const maxWaitMs = 4 * 60 * 1000; // 4 minutes per clip
    const start = Date.now();
    let newVideoSrc: string | null = null;

    while (Date.now() - start < maxWaitMs) {
      if (signal?.aborted) throw new Error('Pipeline cancelled by user.');

      const currentSrcs: string[] = await page.evaluate(() =>
        Array.from(document.querySelectorAll('video'))
          .map((v) => v.currentSrc || v.src)
          .filter(Boolean)
      );

      const candidate = currentSrcs.find((src) => !existingSrcs.has(src));
      if (candidate) {
        newVideoSrc = candidate;
        break;
      }

      await new Promise((r) => setTimeout(r, 4000));
    }

    if (!newVideoSrc) {
      throw new Error('Timed out waiting for Google Flow to finish generating the video.');
    }

    log('Video generated! Downloading clip...', 'action');

    // Fetch the video bytes inside the authenticated browser context (handles blob: and signed URLs)
    const base64Data = await page.evaluate(async (src) => {
      const res = await fetch(src);
      const blob = await res.blob();
      return await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = String(reader.result || '');
          resolve(result.split(',')[1] || '');
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    }, newVideoSrc);

    if (!base64Data) {
      throw new Error('Failed to extract video binary from Google Flow.');
    }

    await fs.writeFile(outputPath, Buffer.from(base64Data, 'base64'));
  }
}

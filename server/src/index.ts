import express from 'express';
import cors from 'cors';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { WebSocketServer, WebSocket } from 'ws';
import { v4 as uuidv4 } from 'uuid';
import dotenv from 'dotenv';
import { BrowserManager } from './browser/BrowserManager';
import { NvidiaClient } from './ai/NvidiaClient';
import { VideoProcessor } from './video/VideoProcessor';
import { BrowserAgent } from './agent/BrowserAgent';
import { FlowContinuityPipeline } from './agent/FlowContinuityPipeline';
import { AgentJob, JobMode, VideoArtifact } from './types';

dotenv.config();

const PORT = Number(process.env.PORT || 4000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const VIDEOS_DIR = path.join(DATA_DIR, 'videos');

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

const browser = new BrowserManager(DATA_DIR);
const nvidia = new NvidiaClient();
const videoProcessor = new VideoProcessor();
const browserAgent = new BrowserAgent(browser, nvidia);
const flowPipeline = new FlowContinuityPipeline(browser, nvidia, videoProcessor, VIDEOS_DIR);

const jobs = new Map<string, AgentJob>();
const abortControllers = new Map<string, AbortController>();
let activeClients = 0;

function broadcast(payload: unknown): void {
  const msg = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msg);
    }
  }
}

browser.on('frame', (frame) => {
  broadcast({ type: 'frame', ...frame });
});

browser.on('url', (info) => {
  broadcast({ type: 'url', ...info });
});

wss.on('connection', async (ws) => {
  activeClients++;
  if (activeClients === 1) {
    browser.startScreencast().catch((err) => {
      console.error('Failed to start screencast:', err);
    });
  }

  ws.send(
    JSON.stringify({
      type: 'init',
      viewport: browser.getViewport(),
      config: nvidia.getConfig(),
      jobs: Array.from(jobs.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    })
  );

  ws.on('message', async (raw) => {
    try {
      const msg = JSON.parse(raw.toString()) as {
        type: string;
        x?: number;
        y?: number;
        text?: string;
        pressEnter?: boolean;
        key?: string;
        deltaY?: number;
        url?: string;
      };

      switch (msg.type) {
        case 'click':
          if (msg.x !== undefined && msg.y !== undefined) {
            await browser.clickAt(msg.x, msg.y);
          }
          break;
        case 'type':
          if (msg.text) {
            await browser.typeText(msg.text, Boolean(msg.pressEnter));
          }
          break;
        case 'key':
          if (msg.key) {
            await browser.pressKey(msg.key);
          }
          break;
        case 'scroll':
          await browser.scrollBy(msg.deltaY ?? 300);
          break;
        case 'navigate':
          if (msg.url) {
            await browser.navigate(msg.url);
          }
          break;
        case 'back':
          await browser.goBack();
          break;
        case 'forward':
          await browser.goForward();
          break;
        case 'reload':
          await browser.reload();
          break;
      }
    } catch (err) {
      ws.send(
        JSON.stringify({
          type: 'error',
          message: err instanceof Error ? err.message : String(err),
        })
      );
    }
  });

  ws.on('close', () => {
    activeClients = Math.max(0, activeClients - 1);
    if (activeClients === 0) {
      browser.stopScreencast().catch(() => {});
    }
  });
});

// --- REST Endpoints ---

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    hasNvidiaKey: nvidia.getConfig().hasApiKey,
    activeJobs: Array.from(jobs.values()).filter((j) => j.status === 'running').length,
  });
});

app.get('/api/config/nvidia', (_req, res) => {
  res.json(nvidia.getConfig());
});

app.post('/api/config/nvidia', async (req, res) => {
  try {
    const { apiKey, plannerModel, visionModel } = req.body as {
      apiKey?: string;
      plannerModel?: string;
      visionModel?: string;
    };

    if (apiKey) {
      await nvidia.configureAndDiscover(apiKey);
    }
    if (plannerModel || visionModel) {
      nvidia.setModels(plannerModel, visionModel);
    }

    const cfg = nvidia.getConfig();
    broadcast({ type: 'config', config: cfg });
    res.json(cfg);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : String(err) });
  }
});

app.post('/api/agent/task', (req, res) => {
  const { prompt, mode = 'flow_continuity', targetDurationSec = 60 } = req.body as {
    prompt?: string;
    mode?: JobMode;
    targetDurationSec?: number;
  };

  if (!prompt || !prompt.trim()) {
    res.status(400).json({ error: 'Prompt is required.' });
    return;
  }

  if (!nvidia.getConfig().hasApiKey) {
    res.status(400).json({ error: 'Configure your NVIDIA API key in Settings first.' });
    return;
  }

  const now = new Date().toISOString();
  const job: AgentJob = {
    id: uuidv4(),
    mode,
    prompt: prompt.trim(),
    targetDurationSec: mode === 'flow_continuity' ? targetDurationSec : undefined,
    status: 'running',
    stage: 'Starting',
    logs: [{ timestamp: now, message: 'Job queued on background server.', level: 'info' }],
    videos: [],
    createdAt: now,
    updatedAt: now,
  };

  jobs.set(job.id, job);
  const controller = new AbortController();
  abortControllers.set(job.id, controller);
  broadcast({ type: 'job_update', job });

  // Run asynchronously in the background (survives mobile app closing / screen off)
  (async () => {
    try {
      await browser.init();
      if (mode === 'flow_continuity') {
        await flowPipeline.run(
          job,
          (updated) => broadcast({ type: 'job_update', job: updated }),
          controller.signal
        );
      } else {
        const summary = await browserAgent.runTask(
          job.prompt,
          (log) => {
            job.logs.push(log);
            job.stage = log.message.slice(0, 60);
            job.updatedAt = new Date().toISOString();
            broadcast({ type: 'job_update', job });
          },
          { signal: controller.signal }
        );
        job.stage = summary;
      }
      job.status = 'completed';
      job.updatedAt = new Date().toISOString();
    } catch (err) {
      job.status = controller.signal.aborted ? 'cancelled' : 'failed';
      job.error = err instanceof Error ? err.message : String(err);
      job.stage = job.status === 'cancelled' ? 'Cancelled' : 'Failed';
      job.logs.push({
        timestamp: new Date().toISOString(),
        message: job.error,
        level: 'error',
      });
      job.updatedAt = new Date().toISOString();
    } finally {
      abortControllers.delete(job.id);
      broadcast({ type: 'job_update', job });
    }
  })();

  res.status(202).json(job);
});

app.post('/api/jobs/:id/cancel', (req, res) => {
  const controller = abortControllers.get(req.params.id);
  if (controller) {
    controller.abort();
    res.json({ ok: true });
    return;
  }
  res.status(404).json({ error: 'Running job not found.' });
});

app.get('/api/jobs', (_req, res) => {
  const list = Array.from(jobs.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );
  res.json(list);
});

app.get('/api/videos', (_req, res) => {
  const allVideos: VideoArtifact[] = [];
  for (const job of jobs.values()) {
    allVideos.push(...job.videos);
  }
  allVideos.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  res.json(allVideos);
});

app.get('/api/videos/:id/download', (req, res) => {
  for (const job of jobs.values()) {
    const vid = job.videos.find((v) => v.id === req.params.id);
    if (vid && fs.existsSync(vid.path)) {
      res.download(vid.path, vid.filename);
      return;
    }
  }
  res.status(404).json({ error: 'Video not found.' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`Flow Browser Backend listening on http://0.0.0.0:${PORT}`);
});

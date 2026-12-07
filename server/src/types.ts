export type ModelRole = 'planner' | 'vision' | 'other';

export interface DiscoveredModel {
  id: string;
  ownedBy: string;
  role: ModelRole;
}

export interface NvidiaConfig {
  apiKey: string;
  plannerModel: string;
  visionModel: string;
  discoveredModels: DiscoveredModel[];
}

export type JobMode = 'general' | 'flow_continuity';
export type JobStatus = 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface JobStepLog {
  timestamp: string;
  message: string;
  level: 'info' | 'action' | 'success' | 'warn' | 'error';
}

export interface VideoArtifact {
  id: string;
  jobId: string;
  filename: string;
  path: string;
  clipIndex?: number;
  isFinal: boolean;
  lastFramePath?: string;
  createdAt: string;
  durationSec?: number;
}

export interface AgentJob {
  id: string;
  mode: JobMode;
  prompt: string;
  targetDurationSec?: number;
  clipCount?: number;
  currentClip?: number;
  status: JobStatus;
  stage: string;
  logs: JobStepLog[];
  videos: VideoArtifact[];
  finalVideoId?: string;
  createdAt: string;
  updatedAt: string;
  error?: string;
}

export interface PageElement {
  index: number;
  tag: string;
  role: string;
  text: string;
  placeholder?: string;
  ariaLabel?: string;
  type?: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PageSnapshot {
  url: string;
  title: string;
  elements: PageElement[];
  screenshotBase64: string;
}

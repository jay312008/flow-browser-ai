export type ModelRole = 'planner' | 'vision' | 'other';

export interface DiscoveredModel {
  id: string;
  ownedBy: string;
  role: ModelRole;
}

export interface NvidiaConfigState {
  hasApiKey: boolean;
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
  clipIndex?: number;
  isFinal: boolean;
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

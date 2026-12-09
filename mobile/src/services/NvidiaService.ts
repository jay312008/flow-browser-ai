import { DiscoveredModel, ModelRole } from '../types';

const NVIDIA_BASE_URL = 'https://integrate.api.nvidia.com/v1';

const VISION_HINTS = [
  'vision',
  'vl',
  'vlm',
  'neva',
  'vila',
  'kosmos',
  'paligemma',
  'pixtral',
  'llava',
  'phi-3.5-vision',
  'phi-4-multimodal',
  'llama-3.2-11b-vision',
  'llama-3.2-90b-vision',
];

const PLANNER_HINTS = [
  'llama-3.3',
  'llama-3.1-70b',
  'llama-3.1-405b',
  'deepseek',
  'qwen2.5-72b',
  'qwen3',
  'mistral-large',
  'nemotron',
  'gemma-2-27b',
  'mixtral',
];

function classifyModel(id: string): ModelRole {
  const lower = id.toLowerCase();
  if (VISION_HINTS.some((h) => lower.includes(h))) return 'vision';
  if (PLANNER_HINTS.some((h) => lower.includes(h))) return 'planner';
  if (
    lower.includes('embed') ||
    lower.includes('rerank') ||
    lower.includes('whisper') ||
    lower.includes('tts') ||
    lower.includes('sdxl') ||
    lower.includes('flux')
  ) {
    return 'other';
  }
  return 'planner';
}

function rankModel(id: string): number {
  const lower = id.toLowerCase();
  if (lower.includes('llama-3.3-70b')) return 100;
  if (lower.includes('llama-3.2-90b-vision')) return 95;
  if (lower.includes('llama-3.2-11b-vision')) return 90;
  if (lower.includes('deepseek')) return 85;
  if (lower.includes('qwen2.5-72b') || lower.includes('qwen3')) return 80;
  if (lower.includes('nemotron')) return 75;
  if (lower.includes('vision') || lower.includes('vl')) return 70;
  return 10;
}

export async function discoverNvidiaModels(apiKey: string): Promise<{
  models: DiscoveredModel[];
  defaultPlanner: string;
  defaultVision: string;
}> {
  const res = await fetch(`${NVIDIA_BASE_URL}/models`, {
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      Accept: 'application/json',
    },
  });

  if (!res.ok) {
    const text = await res.text();
    throw new Error(`NVIDIA API error (${res.status}): ${text.slice(0, 140)}`);
  }

  const payload = (await res.json()) as {
    data?: Array<{ id: string; owned_by?: string }>;
  };

  const models: DiscoveredModel[] = (payload.data || []).map((m) => ({
    id: m.id,
    ownedBy: m.owned_by || 'nvidia',
    role: classifyModel(m.id),
  }));

  models.sort((a, b) => rankModel(b.id) - rankModel(a.id));

  const defaultPlanner =
    models.find((m) => m.role === 'planner')?.id || models[0]?.id || '';
  const defaultVision =
    models.find((m) => m.role === 'vision')?.id || models[0]?.id || '';

  return { models, defaultPlanner, defaultVision };
}

export async function callNvidiaChat(
  apiKey: string,
  model: string,
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  maxTokens = 600
): Promise<string> {
  const res = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey.trim()}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.15,
      max_tokens: maxTokens,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`NVIDIA model error (${res.status}): ${err.slice(0, 140)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (!content) throw new Error('NVIDIA model returned empty response.');
  return content;
}

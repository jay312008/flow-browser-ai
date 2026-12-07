import { DiscoveredModel, ModelRole, NvidiaConfig } from '../types';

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

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
}

export class NvidiaClient {
  private config: NvidiaConfig = {
    apiKey: process.env.NVIDIA_API_KEY || '',
    plannerModel: '',
    visionModel: '',
    discoveredModels: [],
  };

  public getConfig(): Omit<NvidiaConfig, 'apiKey'> & { hasApiKey: boolean } {
    return {
      hasApiKey: Boolean(this.config.apiKey),
      plannerModel: this.config.plannerModel,
      visionModel: this.config.visionModel,
      discoveredModels: this.config.discoveredModels,
    };
  }

  public setModels(plannerModel?: string, visionModel?: string): void {
    if (plannerModel) this.config.plannerModel = plannerModel;
    if (visionModel) this.config.visionModel = visionModel;
  }

  public async configureAndDiscover(apiKey: string): Promise<DiscoveredModel[]> {
    this.config.apiKey = apiKey.trim();
    const models = await this.discoverModels();
    this.config.discoveredModels = models;

    if (!this.config.plannerModel || !models.some((m) => m.id === this.config.plannerModel)) {
      const bestPlanner =
        models.find((m) => m.role === 'planner') ||
        models.find((m) => m.role !== 'vision') ||
        models[0];
      this.config.plannerModel = bestPlanner?.id || '';
    }

    if (!this.config.visionModel || !models.some((m) => m.id === this.config.visionModel)) {
      const bestVision = models.find((m) => m.role === 'vision') || models[0];
      this.config.visionModel = bestVision?.id || '';
    }

    return models;
  }

  public async discoverModels(): Promise<DiscoveredModel[]> {
    if (!this.config.apiKey) {
      throw new Error('NVIDIA API key is not configured.');
    }

    const res = await fetch(`${NVIDIA_BASE_URL}/models`, {
      headers: {
        Authorization: `Bearer ${this.config.apiKey}`,
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`NVIDIA model discovery failed (${res.status}): ${text}`);
    }

    const payload = (await res.json()) as {
      data?: Array<{ id: string; owned_by?: string }>;
    };

    const rawModels = payload.data || [];
    const discovered: DiscoveredModel[] = rawModels.map((m) => ({
      id: m.id,
      ownedBy: m.owned_by || 'nvidia',
      role: this.classifyModel(m.id),
    }));

    // Sort preferred models first
    discovered.sort((a, b) => {
      const scoreA = this.rankModel(a.id);
      const scoreB = this.rankModel(b.id);
      return scoreB - scoreA;
    });

    return discovered;
  }

  private classifyModel(id: string): ModelRole {
    const lower = id.toLowerCase();
    if (VISION_HINTS.some((hint) => lower.includes(hint))) {
      return 'vision';
    }
    if (PLANNER_HINTS.some((hint) => lower.includes(hint))) {
      return 'planner';
    }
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

  private rankModel(id: string): number {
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

  public async chat(
    messages: ChatMessage[],
    options: { role?: 'planner' | 'vision'; temperature?: number; maxTokens?: number } = {}
  ): Promise<string> {
    if (!this.config.apiKey) {
      throw new Error('NVIDIA API key is not configured.');
    }

    const role = options.role || 'planner';
    const primaryModel = role === 'vision' ? this.config.visionModel : this.config.plannerModel;
    const fallbacks = this.config.discoveredModels
      .filter((m) => m.role === role && m.id !== primaryModel)
      .slice(0, 2)
      .map((m) => m.id);

    const candidates = [primaryModel, ...fallbacks].filter(Boolean);
    if (candidates.length === 0) {
      throw new Error(`No active NVIDIA ${role} model available. Run model discovery first.`);
    }

    let lastError: Error | null = null;
    for (const model of candidates) {
      try {
        const res = await fetch(`${NVIDIA_BASE_URL}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${this.config.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: options.temperature ?? 0.2,
            max_tokens: options.maxTokens ?? 1024,
          }),
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Model ${model} error (${res.status}): ${errText}`);
        }

        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const content = data.choices?.[0]?.message?.content;
        if (!content) {
          throw new Error(`Model ${model} returned empty content.`);
        }
        return content;
      } catch (err) {
        lastError = err instanceof Error ? err : new Error(String(err));
      }
    }

    throw lastError || new Error('All NVIDIA candidate models failed.');
  }

  public async inspectImage(
    imageBase64: string,
    instruction: string,
    mimeType = 'image/png'
  ): Promise<string> {
    return this.chat(
      [
        {
          role: 'user',
          content: [
            { type: 'text', text: instruction },
            {
              type: 'image_url',
              image_url: { url: `data:${mimeType};base64,${imageBase64}` },
            },
          ],
        },
      ],
      { role: 'vision', temperature: 0.1, maxTokens: 512 }
    );
  }
}

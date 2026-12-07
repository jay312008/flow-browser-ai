import { BrowserManager } from '../browser/BrowserManager';
import { NvidiaClient } from '../ai/NvidiaClient';
import { JobStepLog } from '../types';

export interface AgentAction {
  thought: string;
  action: 'click' | 'type' | 'navigate' | 'scroll' | 'wait' | 'press' | 'done';
  elementIndex?: number;
  x?: number;
  y?: number;
  text?: string;
  url?: string;
  deltaY?: number;
  ms?: number;
  key?: string;
  summary?: string;
}

export class BrowserAgent {
  constructor(
    private readonly browser: BrowserManager,
    private readonly nvidia: NvidiaClient
  ) {}

  public async runTask(
    goal: string,
    onLog: (log: JobStepLog) => void,
    options: { maxSteps?: number; signal?: AbortSignal } = {}
  ): Promise<string> {
    const maxSteps = options.maxSteps ?? 15;
    const history: string[] = [];

    const emit = (message: string, level: JobStepLog['level'] = 'info') => {
      onLog({ timestamp: new Date().toISOString(), message, level });
    };

    emit(`Starting browser agent task: "${goal}"`, 'info');

    for (let step = 1; step <= maxSteps; step++) {
      if (options.signal?.aborted) {
        throw new Error('Task cancelled by user.');
      }

      const snapshot = await this.browser.getPageSnapshot();
      const elementsText = snapshot.elements
        .map(
          (el) =>
            `[${el.index}] <${el.tag}> role=${el.role} text="${el.text}" aria="${el.ariaLabel || ''}" placeholder="${el.placeholder || ''}" pos=(${el.x},${el.y})`
        )
        .join('\n');

      const systemPrompt = `You are an autonomous browser control agent operating a real Chromium browser.
Respond ONLY with a valid JSON object (no markdown fences) matching this schema:
{
  "thought": "short reasoning",
  "action": "click" | "type" | "navigate" | "scroll" | "wait" | "press" | "done",
  "elementIndex": number (for click/type on a listed element),
  "x": number (optional fallback coordinate),
  "y": number (optional fallback coordinate),
  "text": string (for type),
  "url": string (for navigate),
  "deltaY": number (for scroll, e.g. 400 or -400),
  "ms": number (for wait, max 10000),
  "key": string (for press, e.g. "Enter"),
  "summary": string (required when action is "done")
}`;

      const userPrompt = `Goal: ${goal}
Step: ${step}/${maxSteps}
Current URL: ${snapshot.url}
Page Title: ${snapshot.title}
Previous actions:
${history.slice(-6).join('\n') || 'None'}

Visible interactive elements:
${elementsText || '(none detected)'}

Choose the next single JSON action.`;

      const raw = await this.nvidia.chat(
        [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
        { role: 'planner', temperature: 0.1, maxTokens: 512 }
      );

      const action = this.parseAction(raw);
      emit(`Step ${step}: ${action.thought} → ${action.action}`, 'action');
      history.push(`Step ${step}: ${action.action} (${action.thought})`);

      if (action.action === 'done') {
        emit(action.summary || 'Task completed.', 'success');
        return action.summary || 'Task completed.';
      }

      if (action.action === 'navigate' && action.url) {
        await this.browser.navigate(action.url);
      } else if (action.action === 'click') {
        const el =
          action.elementIndex !== undefined
            ? snapshot.elements.find((e) => e.index === action.elementIndex)
            : undefined;
        const tx = el ? el.x : action.x;
        const ty = el ? el.y : action.y;
        if (tx !== undefined && ty !== undefined) {
          await this.browser.clickAt(tx, ty);
        }
      } else if (action.action === 'type' && action.text) {
        if (action.elementIndex !== undefined) {
          const el = snapshot.elements.find((e) => e.index === action.elementIndex);
          if (el) {
            await this.browser.clickAt(el.x, el.y);
          }
        }
        await this.browser.typeText(action.text, false);
      } else if (action.action === 'press' && action.key) {
        await this.browser.pressKey(action.key);
      } else if (action.action === 'scroll') {
        await this.browser.scrollBy(action.deltaY ?? 400);
      } else if (action.action === 'wait') {
        const ms = Math.min(Math.max(action.ms ?? 2000, 500), 10000);
        await new Promise((r) => setTimeout(r, ms));
      }

      await new Promise((r) => setTimeout(r, 1200));
    }

    emit('Reached maximum steps for this task.', 'warn');
    return 'Reached maximum steps.';
  }

  private parseAction(raw: string): AgentAction {
    const cleaned = raw
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    const jsonStr =
      firstBrace >= 0 && lastBrace > firstBrace
        ? cleaned.slice(firstBrace, lastBrace + 1)
        : cleaned;
    return JSON.parse(jsonStr) as AgentAction;
  }
}

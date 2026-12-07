import { chromium, BrowserContext, Page, CDPSession } from 'playwright';
import path from 'path';
import fs from 'fs/promises';
import { EventEmitter } from 'events';
import { PageElement, PageSnapshot } from '../types';

export class BrowserManager extends EventEmitter {
  private context: BrowserContext | null = null;
  private page: Page | null = null;
  private cdp: CDPSession | null = null;
  private screencastActive = false;
  private readonly profileDir: string;
  private readonly viewport = { width: 1280, height: 720 };

  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    super();
    this.profileDir = path.join(dataDir, 'chrome-profile');
  }

  public async init(): Promise<void> {
    if (this.context && this.page) return;

    await fs.mkdir(this.profileDir, { recursive: true });

    this.context = await chromium.launchPersistentContext(this.profileDir, {
      headless: process.env.HEADLESS !== 'false',
      viewport: this.viewport,
      acceptDownloads: true,
      args: [
        '--disable-blink-features=AutomationControlled',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
      ],
    });

    const pages = this.context.pages();
    this.page = pages.length > 0 ? pages[0] : await this.context.newPage();

    this.page.on('framenavigated', () => {
      if (this.page) {
        this.emit('url', {
          url: this.page.url(),
          title: '',
        });
      }
    });

    await this.attachCdp();
    await this.page.goto('https://labs.google/fx/tools/flow', {
      waitUntil: 'domcontentloaded',
      timeout: 30000,
    }).catch(() => {});
  }

  private async attachCdp(): Promise<void> {
    if (!this.context || !this.page) return;
    this.cdp = await this.context.newCDPSession(this.page);
    this.cdp.on('Page.screencastFrame', async (params: { data: string; sessionId: number }) => {
      this.emit('frame', {
        data: params.data,
        width: this.viewport.width,
        height: this.viewport.height,
        url: this.page?.url() || '',
      });
      try {
        await this.cdp?.send('Page.screencastFrameAck', {
          sessionId: params.sessionId,
        });
      } catch {
        // Ignore ack errors if session closed
      }
    });
  }

  public async startScreencast(): Promise<void> {
    await this.init();
    if (!this.cdp || this.screencastActive) return;
    this.screencastActive = true;
    await this.cdp.send('Page.startScreencast', {
      format: 'jpeg',
      quality: 65,
      maxWidth: this.viewport.width,
      maxHeight: this.viewport.height,
      everyNthFrame: 2,
    });
  }

  public async stopScreencast(): Promise<void> {
    if (!this.cdp || !this.screencastActive) return;
    this.screencastActive = false;
    await this.cdp.send('Page.stopScreencast').catch(() => {});
  }

  public getPage(): Page {
    if (!this.page) {
      throw new Error('Browser not initialized.');
    }
    return this.page;
  }

  public getViewport() {
    return this.viewport;
  }

  public async navigate(url: string): Promise<void> {
    await this.init();
    const normalized = /^https?:\/\//i.test(url) ? url : `https://${url}`;
    await this.page!.goto(normalized, { waitUntil: 'domcontentloaded', timeout: 30000 });
  }

  public async goBack(): Promise<void> {
    await this.init();
    await this.page!.goBack().catch(() => {});
  }

  public async goForward(): Promise<void> {
    await this.init();
    await this.page!.goForward().catch(() => {});
  }

  public async reload(): Promise<void> {
    await this.init();
    await this.page!.reload().catch(() => {});
  }

  public async clickAt(x: number, y: number): Promise<void> {
    await this.init();
    await this.page!.mouse.click(x, y);
  }

  public async typeText(text: string, pressEnter = false): Promise<void> {
    await this.init();
    await this.page!.keyboard.type(text, { delay: 20 });
    if (pressEnter) {
      await this.page!.keyboard.press('Enter');
    }
  }

  public async pressKey(key: string): Promise<void> {
    await this.init();
    await this.page!.keyboard.press(key);
  }

  public async scrollBy(deltaY: number): Promise<void> {
    await this.init();
    await this.page!.mouse.wheel(0, deltaY);
  }

  public async uploadFileToInput(filePath: string, selector = 'input[type="file"]'): Promise<boolean> {
    await this.init();
    const locator = this.page!.locator(selector).first();
    if ((await locator.count()) > 0) {
      await locator.setInputFiles(filePath);
      return true;
    }
    return false;
  }

  /**
   * Captures the current page's interactive elements + JPEG screenshot for the AI agent.
   */
  public async getPageSnapshot(): Promise<PageSnapshot> {
    await this.init();
    const page = this.page!;
    const [url, title, screenshotBuf, elements] = await Promise.all([
      Promise.resolve(page.url()),
      page.title().catch(() => ''),
      page.screenshot({ type: 'jpeg', quality: 70 }),
      page.evaluate(() => {
        const selector =
          'a, button, input, textarea, select, [role="button"], [role="textbox"], [contenteditable="true"]';
        const nodes = Array.from(document.querySelectorAll(selector));
        const results: Array<{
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
        }> = [];

        let idx = 0;
        for (const el of nodes) {
          const rect = el.getBoundingClientRect();
          if (rect.width < 4 || rect.height < 4) continue;
          if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
          const htmlEl = el as HTMLElement;
          const inputEl = el as HTMLInputElement;
          results.push({
            index: idx++,
            tag: el.tagName.toLowerCase(),
            role: el.getAttribute('role') || el.tagName.toLowerCase(),
            text: (htmlEl.innerText || el.textContent || '').trim().slice(0, 80),
            placeholder: inputEl.placeholder || undefined,
            ariaLabel: el.getAttribute('aria-label') || undefined,
            type: inputEl.type || undefined,
            x: Math.round(rect.left + rect.width / 2),
            y: Math.round(rect.top + rect.height / 2),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
          });
          if (results.length >= 60) break;
        }
        return results;
      }),
    ]);

    return {
      url,
      title,
      elements: elements as PageElement[],
      screenshotBase64: screenshotBuf.toString('base64'),
    };
  }

  public async close(): Promise<void> {
    await this.stopScreencast();
    await this.context?.close();
    this.context = null;
    this.page = null;
    this.cdp = null;
  }
}

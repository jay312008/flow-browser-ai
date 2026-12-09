/**
 * JavaScript injected into the live Chromium WebView to inspect the DOM,
 * execute clicks/typing/scrolling, and capture the last frame of generated videos.
 */

export const SNAPSHOT_SCRIPT = `
(function() {
  try {
    const selector = 'a, button, input, textarea, select, [role="button"], [role="textbox"], [contenteditable="true"]';
    const nodes = Array.from(document.querySelectorAll(selector));
    const elements = [];
    window.__flowAgentNodes = [];

    let idx = 0;
    for (const el of nodes) {
      const rect = el.getBoundingClientRect();
      if (rect.width < 4 || rect.height < 4) continue;
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const text = (el.innerText || el.textContent || '').trim().slice(0, 80);
      window.__flowAgentNodes.push(el);
      elements.push({
        index: idx++,
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || el.tagName.toLowerCase(),
        text: text,
        placeholder: el.placeholder || '',
        ariaLabel: el.getAttribute('aria-label') || ''
      });
      if (elements.length >= 50) break;
    }

    const videos = Array.from(document.querySelectorAll('video')).map((v, i) => ({
      index: i,
      src: v.currentSrc || v.src || '',
      duration: Number.isFinite(v.duration) ? v.duration : 0,
      readyState: v.readyState
    }));

    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'snapshot',
      url: location.href,
      title: document.title,
      elements,
      videos
    }));
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({
      type: 'error',
      message: String(e)
    }));
  }
})();
true;
`;

export function buildClickScript(elementIndex: number): string {
  return `
(function() {
  try {
    const el = window.__flowAgentNodes && window.__flowAgentNodes[${elementIndex}];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus && el.focus();
      el.click();
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_ok', action: 'click' }));
    } else {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_err', message: 'Element not found' }));
    }
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_err', message: String(e) }));
  }
})();
true;
`;
}

export function buildTypeScript(elementIndex: number, text: string): string {
  const safeText = JSON.stringify(text);
  return `
(function() {
  try {
    const el = window.__flowAgentNodes && window.__flowAgentNodes[${elementIndex}];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.focus && el.focus();
      if (el.isContentEditable) {
        el.innerText = ${safeText};
      } else {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set
          || Object.getOwnPropertyDescriptor(window.HTMLTextAreaElement.prototype, 'value')?.set;
        if (setter) setter.call(el, ${safeText});
        else el.value = ${safeText};
      }
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_ok', action: 'type' }));
    } else {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_err', message: 'Input not found' }));
    }
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_err', message: String(e) }));
  }
})();
true;
`;
}

export function buildScrollScript(deltaY: number): string {
  return `
window.scrollBy({ top: ${Math.round(deltaY)}, behavior: 'smooth' });
window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'action_ok', action: 'scroll' }));
true;
`;
}

export const CAPTURE_LAST_FRAME_SCRIPT = `
(function() {
  try {
    const videos = Array.from(document.querySelectorAll('video'));
    const video = videos[videos.length - 1];
    if (!video || !video.duration) {
      window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'last_frame', ok: false, error: 'No loaded video found' }));
      return;
    }
    const targetTime = Math.max(0, video.duration - 0.08);
    const onSeeked = () => {
      video.removeEventListener('seeked', onSeeked);
      try {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 360;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const dataUrl = canvas.toDataURL('image/png');
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'last_frame',
          ok: true,
          dataUrl,
          duration: video.duration
        }));
      } catch (err) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'last_frame', ok: false, error: String(err) }));
      }
    };
    video.addEventListener('seeked', onSeeked);
    video.currentTime = targetTime;
  } catch (e) {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'last_frame', ok: false, error: String(e) }));
  }
})();
true;
`;

import { storageGet, storageSet } from './browser.js';

const SETTINGS_KEY = 'ondra.web.settings';

export const DEFAULT_SETTINGS = Object.freeze({
  endpoint: 'https://api.deepseek.com/chat/completions',
  apiKey: '',
  model: 'deepseek-chat',
  autoRemember: true,
});

export async function loadSettings() {
  const raw = await storageGet([SETTINGS_KEY]);
  const saved = raw?.[SETTINGS_KEY] ?? {};
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(next) {
  const current = await loadSettings();
  const merged = {
    ...current,
    ...next,
    endpoint: String(next?.endpoint ?? current.endpoint ?? '').trim(),
    apiKey: String(next?.apiKey ?? current.apiKey ?? '').trim(),
    model: String(next?.model ?? current.model ?? '').trim(),
    autoRemember: Boolean(next?.autoRemember ?? current.autoRemember),
  };
  await storageSet({ [SETTINGS_KEY]: merged });
  return merged;
}

export function normalizeEndpoint(value) {
  const text = String(value ?? '').trim();
  if (!text) throw new Error('请先在设置里填写 API 地址');
  let url;
  try {
    url = new URL(text);
  } catch (_) {
    throw new Error('API 地址格式不对（需要 http:// 或 https://）');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('API 地址只接受 http/https');
  }
  return url.toString();
}

function extractError(payload, status) {
  const message = payload?.error?.message ?? payload?.message ?? payload?.error;
  if (message) return String(message).slice(0, 500);
  return `API 返回 HTTP ${status}`;
}

async function readSse(response, onDelta, signal) {
  if (!response.body) throw new Error('浏览器不支持流式响应');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let text = '';
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException('已停止', 'AbortError');
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || !trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (data === '[DONE]') return text;
        try {
          const json = JSON.parse(data);
          const delta =
            json?.choices?.[0]?.delta?.content ??
            json?.choices?.[0]?.delta?.reasoning_content ??
            '';
          if (delta) {
            text += delta;
            onDelta?.(delta);
          }
        } catch (_) {
          // 单行坏 SSE 不应吞掉整条回复；下一条有效块继续。
        }
      }
    }
    return text;
  } finally {
    reader.releaseLock?.();
  }
}

export async function streamChat({ settings, messages, onDelta, signal }) {
  const endpoint = normalizeEndpoint(settings?.endpoint);
  const apiKey = String(settings?.apiKey ?? '').trim();
  const model = String(settings?.model ?? '').trim();
  if (!apiKey) throw new Error('请先在设置里填写 API Key');
  if (!model) throw new Error('请先在设置里填写模型名');
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({ model, messages, stream: true }),
      signal,
    });
  } catch (error) {
    if (error?.name === 'AbortError') throw error;
    throw new Error('连接 API 失败：请检查网络、地址与跨域设置');
  }
  if (!response.ok) {
    let payload;
    try {
      payload = await response.json();
    } catch (_) {
      payload = null;
    }
    throw new Error(extractError(payload, response.status));
  }
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('text/event-stream')) {
    const payload = await response.json().catch(() => null);
    const text = payload?.choices?.[0]?.message?.content ?? payload?.choices?.[0]?.text ?? '';
    if (typeof text === 'string' && text) onDelta?.(text);
    return text;
  }
  return readSse(response, onDelta, signal);
}

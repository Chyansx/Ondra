import { api, openOptions } from '../lib/browser.js';
import { mountChat } from '../lib/chat-ui.js';
import { loadSettings } from '../lib/api.js';
import { listMemories } from '../lib/memory.js';

const app = document.getElementById('app');
const chat = mountChat(app, { compact: false });
const pill = document.getElementById('api-pill');
const memoryCount = document.getElementById('memory-count');
const flutterWrap = document.getElementById('flutter-frame-wrap');
const flutterButton = document.getElementById('tab-flutter');

async function refresh() {
  const settings = await loadSettings();
  const ready = Boolean(settings.apiKey && settings.model && settings.endpoint);
  pill.textContent = ready ? `已配置 · ${settings.model}` : '未配置 API';
  const memories = await listMemories();
  memoryCount.textContent = memories.length > 0 ? `${memories.length} 条本机记忆` : '暂无记忆';
}

document.getElementById('tab-options').addEventListener('click', () => openOptions());
api?.storage?.onChanged?.addListener(() => {
  refresh();
  chat.refreshSettings();
});

flutterButton.addEventListener('click', async () => {
  try {
    const response = await fetch('./flutter/index.html', { method: 'HEAD' });
    if (!response.ok) throw new Error('missing');
    flutterWrap.hidden = false;
  } catch (_) {
    flutterButton.disabled = true;
    flutterButton.textContent = '完整界面（未打包）';
    flutterButton.title = '运行 npm run build 后会复制 Flutter Web 构建产物';
  }
});

document.getElementById('close-flutter').addEventListener('click', () => {
  flutterWrap.hidden = true;
});

refresh();
globalThis.addEventListener?.('focus', refresh);

import { api } from '../lib/browser.js';
import { loadSettings, saveSettings } from '../lib/api.js';
import { clearMemories } from '../lib/memory.js';

const form = document.getElementById('settings-form');
const endpoint = document.getElementById('endpoint');
const apiKey = document.getElementById('apiKey');
const model = document.getElementById('model');
const autoRemember = document.getElementById('autoRemember');
const status = document.getElementById('save-status');
const version = document.getElementById('version');

version.textContent = `版本 ${api?.runtime?.getManifest?.().version ?? '1.0.6'}`;

async function fill() {
  const settings = await loadSettings();
  endpoint.value = settings.endpoint;
  apiKey.value = settings.apiKey;
  model.value = settings.model;
  autoRemember.checked = settings.autoRemember !== false;
}
fill();

document.getElementById('toggle-key').addEventListener('click', (event) => {
  const button = event.currentTarget;
  const show = apiKey.type === 'password';
  apiKey.type = show ? 'text' : 'password';
  button.textContent = show ? '隐藏' : '显示';
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  status.textContent = '正在保存…';
  try {
    await saveSettings({
      endpoint: endpoint.value,
      apiKey: apiKey.value,
      model: model.value,
      autoRemember: autoRemember.checked,
    });
    status.textContent = '已保存（只在本机浏览器）';
  } catch (error) {
    status.textContent = `保存失败：${error?.message ?? String(error)}`;
  }
});

document.getElementById('clear-memory').addEventListener('click', async () => {
  await clearMemories();
  status.textContent = '本机记忆已清空';
});

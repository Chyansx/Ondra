import { loadSettings, streamChat } from './api.js';
import { openNewTab, openOptions, t } from './browser.js';
import { recall, remember } from './memory.js';
import { buildSystemPrompt, firstTurnGreeting, PERSONA } from './persona.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * 侧边栏 / 新标签页共用的轻量聊天控制器。
 * 只操作 DOM 与 extension storage；API Key 只从 storage.local 读出后放进请求头。
 */
export function mountChat(root, { compact = false } = {}) {
  root.textContent = '';
  const shell = el('div', `ow-shell${compact ? ' ow-compact' : ''}`);
  const header = el('header', 'ow-header');
  const brand = el('div', 'ow-brand');
  const mark = el('img', 'ow-mark');
  mark.src = '../icons/icon-192.png';
  mark.alt = '';
  const brandText = el('div', 'ow-brand-text');
  brandText.append(el('strong', '', PERSONA.product), el('span', '', PERSONA.slogan));
  brand.append(mark, brandText);
  const actions = el('div', 'ow-header-actions');
  const optionsBtn = el('button', 'ow-ghost', t('openOptions', '设置 API'));
  optionsBtn.type = 'button';
  optionsBtn.addEventListener('click', () => openOptions());
  const fullBtn = el('button', 'ow-ghost', t('openFullPage', '完整界面'));
  fullBtn.type = 'button';
  fullBtn.addEventListener('click', () => openNewTab());
  actions.append(optionsBtn, fullBtn);
  header.append(brand, actions);

  const log = el('div', 'ow-log');
  log.setAttribute('role', 'log');
  log.setAttribute('aria-live', 'polite');
  const empty = el('div', 'ow-empty');
  empty.append(el('h2', '', firstTurnGreeting()), el('p', '', '在设置里填好 API 地址、Key 与模型，就可以直接聊；记忆只存在这台浏览器。'));
  log.append(empty);

  const form = el('form', 'ow-composer');
  const input = el('textarea', 'ow-input');
  input.rows = compact ? 2 : 3;
  input.placeholder = '说点什么…（Enter 发送，Shift+Enter 换行）';
  const send = el('button', 'ow-send', t('send', '发送'));
  send.type = 'submit';
  form.append(input, send);

  const status = el('div', 'ow-status', '正在读取设置…');
  shell.append(header, log, form, status);
  root.append(shell);

  /** @type {{role:'user'|'assistant', text:string}[]} */
  const history = [];
  let abort = null;
  let busy = false;

  function setStatus(text) {
    status.textContent = text;
  }

  function addBubble(role, text = '') {
    empty.remove();
    const row = el('div', `ow-row ow-${role}`);
    const bubble = el('div', 'ow-bubble');
    bubble.textContent = text;
    row.append(bubble);
    log.append(row);
    log.scrollTop = log.scrollHeight;
    return bubble;
  }

  async function refreshSettings() {
    const settings = await loadSettings();
    const ready = Boolean(settings.apiKey && settings.model && settings.endpoint);
    setStatus(ready ? `API 已就绪 · ${settings.model}` : '尚未配置 API：点右上角「设置 API」填写自备 Key');
    return settings;
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const text = input.value.trim();
    if (!text) return;
    const settings = await loadSettings();
    if (!settings.apiKey || !settings.model || !settings.endpoint) {
      setStatus('还没有配置 API：先填 endpoint / key / model，Key 只存在本机浏览器');
      openOptions();
      return;
    }
    input.value = '';
    addBubble('user', text);
    history.push({ role: 'user', text });
    const replyBubble = addBubble('assistant', '…');
    const controller = new AbortController();
    abort = controller;
    busy = true;
    send.textContent = t('stop', '停止');
    let reply = '';
    try {
      const memories = await recall(text, 8);
      if (settings.autoRemember !== false && text.length >= 4 && text.length <= 200) {
        await remember(text, 'chat');
      }
      const system = buildSystemPrompt(memories);
      const messages = [
        { role: 'system', content: system },
        ...history.slice(-12).map((item) => ({ role: item.role, content: item.text })),
      ];
      reply = await streamChat({
        settings,
        messages,
        signal: controller.signal,
        onDelta: (delta) => {
          if (replyBubble.textContent === '…') replyBubble.textContent = '';
          reply += delta;
          replyBubble.textContent = reply;
          log.scrollTop = log.scrollHeight;
        },
      });
      if (!reply) replyBubble.textContent = '（没有收到内容）';
      else {
        history.push({ role: 'assistant', text: reply });
        replyBubble.textContent = reply;
      }
      setStatus(`API 已就绪 · ${settings.model}`);
    } catch (error) {
      if (error?.name === 'AbortError') {
        replyBubble.textContent = reply || '（已停止）';
        setStatus('已停止本轮生成');
      } else {
        replyBubble.textContent = `出错了：${error?.message ?? String(error)}`;
        setStatus('请求失败，检查 API 地址 / Key / 模型名');
      }
    } finally {
      busy = false;
      abort = null;
      send.textContent = t('send', '发送');
      log.scrollTop = log.scrollHeight;
    }
  });

  send.addEventListener('click', (event) => {
    if (busy && abort) {
      event.preventDefault();
      abort.abort();
    }
  });

  input.addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      form.requestSubmit();
    }
  });

  refreshSettings();
  return { refreshSettings, history };
}

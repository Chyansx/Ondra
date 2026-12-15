import { storageGet, storageSet } from './browser.js';

const MEMORY_KEY = 'ondra.web.memories';
const MAX_ITEMS = 200;

function clean(text) {
  return String(text ?? '').replace(/\s+/g, ' ').trim().slice(0, 500);
}

function normalize(item) {
  return {
    id: String(item?.id ?? crypto.randomUUID?.() ?? Date.now()),
    category: String(item?.category ?? 'note').slice(0, 24),
    text: clean(item?.text),
    salience: Number.isFinite(item?.salience) ? Math.max(0, Math.min(1, item.salience)) : 0.5,
    status: item?.status === 'dormant' ? 'dormant' : 'active',
    created_at: Number.isFinite(item?.created_at) ? item.created_at : Date.now(),
    last_hit_at: Number.isFinite(item?.last_hit_at) ? item.last_hit_at : Date.now(),
  };
}

export async function listMemories() {
  const raw = await storageGet([MEMORY_KEY]);
  const list = Array.isArray(raw?.[MEMORY_KEY]) ? raw[MEMORY_KEY] : [];
  return list.map(normalize).filter((item) => item.text);
}

export async function remember(text, category = 'note') {
  const value = clean(text);
  if (!value) return null;
  const list = await listMemories();
  const existing = list.find((item) => item.text === value);
  if (existing) {
    existing.salience = Math.min(1, existing.salience + 0.1);
    existing.last_hit_at = Date.now();
    existing.status = 'active';
    await storageSet({ [MEMORY_KEY]: list.slice(-MAX_ITEMS) });
    return existing;
  }
  const item = normalize({ text: value, category });
  list.push(item);
  await storageSet({ [MEMORY_KEY]: list.slice(-MAX_ITEMS) });
  return item;
}

/** 按关键词重叠 + 显著度 + 最近命中做轻量召回；没有向量索引，也不假装有。 */
export async function recall(query, limit = 8) {
  const list = await listMemories();
  if (list.length === 0) return [];
  const tokens = Array.from(
    new Set(
      String(query ?? '')
        .toLowerCase()
        .split(/[\s,，。！？!?;；:：、"'“”‘’()（）[\]{}<>/\\|]+/)
        .filter((token) => token.length >= 2),
    ),
  );
  const scored = list
    .filter((item) => item.status === 'active')
    .map((item) => {
      const hay = item.text.toLowerCase();
      let score = item.salience * 0.3;
      for (const token of tokens) {
        if (hay.includes(token)) score += 1;
      }
      const ageDays = Math.max(0, (Date.now() - item.last_hit_at) / 86400000);
      score += Math.max(0, 0.2 - ageDays * 0.002);
      return { item, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(1, limit));
  for (const { item } of scored) item.last_hit_at = Date.now();
  await storageSet({ [MEMORY_KEY]: list.slice(-MAX_ITEMS) });
  return scored.map(({ item }) => item);
}

export async function clearMemories() {
  await storageSet({ [MEMORY_KEY]: [] });
}

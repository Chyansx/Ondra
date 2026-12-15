// 浏览器 API 适配：Chromium 用 chrome.*，Firefox/Safari 用 browser.*。
// 只封装本项目真正用到的 storage/runtime/i18n/tabs，不替宿主做其它决定。
export const api = globalThis.browser ?? globalThis.chrome;

function callWithCallback(fn, ...args) {
  return new Promise((resolve, reject) => {
    try {
      const maybe = fn(...args, (value) => {
        const error = api?.runtime?.lastError;
        if (error) reject(new Error(error.message ?? String(error)));
        else resolve(value);
      });
      if (maybe && typeof maybe.then === 'function') maybe.then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  });
}

export async function storageGet(keys) {
  if (!api?.storage?.local) return {};
  if (globalThis.browser?.storage?.local) return api.storage.local.get(keys);
  return callWithCallback(api.storage.local.get.bind(api.storage.local), keys);
}

export async function storageSet(values) {
  if (!api?.storage?.local) return;
  if (globalThis.browser?.storage?.local) return api.storage.local.set(values);
  return callWithCallback(api.storage.local.set.bind(api.storage.local), values);
}

export async function storageRemove(keys) {
  if (!api?.storage?.local) return;
  if (globalThis.browser?.storage?.local) return api.storage.local.remove(keys);
  return callWithCallback(api.storage.local.remove.bind(api.storage.local), keys);
}

export function t(key, fallback) {
  try {
    const localized = api?.i18n?.getMessage?.(key);
    return localized || fallback || key;
  } catch (_) {
    return fallback || key;
  }
}

export function openOptions() {
  if (api?.runtime?.openOptionsPage) api.runtime.openOptionsPage();
  else if (api?.tabs?.create) api.tabs.create({ url: api.runtime.getURL('options/index.html') });
}

export function openNewTab() {
  if (api?.tabs?.create) api.tabs.create({ url: api.runtime.getURL('newtab/index.html') });
  else globalThis.open?.('newtab/index.html', '_blank');
}

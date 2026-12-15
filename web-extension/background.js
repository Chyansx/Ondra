// 空谷 Ondra Web 后台脚本：Chromium 侧边栏 / Firefox 侧栏 / Safari 弹窗三套入口。
// 只做入口编排，不碰用户 API key，不发任何网络请求。
const api = globalThis.browser ?? globalThis.chrome;

if (api?.sidePanel?.setPanelBehavior) {
  try {
    api.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  } catch (_) {
    // 较老 Chromium 没 setPanelBehavior，保留 action 点击兜底。
  }
}

api?.action?.onClicked?.addListener((tab) => {
  if (api.sidePanel && api.sidePanel.open && tab?.windowId !== undefined) {
    api.sidePanel.open({ windowId: tab.windowId }).catch(() => {});
  }
});

// Firefox 的 sidebar_action 不随 browser_action 自动开合；如果它存在，
// 在首次安装时提示用户把侧栏固定到工具栏（不强制改任何设置）。
api?.runtime?.onInstalled?.addListener((details) => {
  if (details?.reason !== 'install') return;
  if (api?.sidebarAction && api?.action) {
    api.action.setTitle?.({ title: '空谷 Ondra Web（可从侧栏打开）' });
  }
});

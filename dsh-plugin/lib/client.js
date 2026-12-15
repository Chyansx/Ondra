/**
 * dsh-ondra web client 占位模块。
 *
 * 本插件只做核心对话（systemPrompt 注入人格 + 最小本地记忆），没有界面面板。
 * 按 package.json 的 dsh.client（platform: web）契约向 window.__ModuleLoader__
 * 登记一个空模块，避免宿主按 ./client 入口加载时找不到模块。
 */
if (typeof window !== 'undefined' && window.__ModuleLoader__ && typeof window.__ModuleLoader__.load === 'function') {
    window.__ModuleLoader__.load({
        id: 'dsh-ondra',
        factory: () => {
            const module = { exports: {} };
            Object.defineProperty(module.exports, Symbol.toStringTag, { value: 'Module' });
            module.exports.name = 'dsh-ondra';
            return module.exports;
        },
    });
}

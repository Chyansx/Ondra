# 空谷 Web（Ondra-web）

空谷的浏览器扩展形态：**侧边栏轻量聊天** + **完整新标签页**。用户自填 OpenAI 兼容 API，不要求本机运行空谷或 dsh；人格与记忆契约来自仓根 `shared/persona/ondra-persona.json`。

## 两种形态

- **侧边栏**：Chromium MV3 `sidePanel` / Firefox `sidebar_action` / Safari 弹窗（`browser_action.default_popup`），随手问一句，不离开当前页面。
- **新标签页**：三栏外壳（导航 / 对话 / 状态面板），保留「完整空谷界面」入口；运行 `node scripts/build.mjs --flutter --package` 时会把 Flutter Web 构建产物复制到 `newtab/flutter/`，由扩展本地 `iframe` 加载，不走远程地址。

## 设置与隐私

- 设置页填：API 地址、API Key、模型名、是否自动记入本机记忆。
- API Key 只写入 `storage.local`，不上传、不写日志、不出现在 URL。
- 记忆只存在本机浏览器 `storage.local`；清空按钮立即清空。
- 请求由浏览器直接发往用户填写的 API 地址；没有内置供应商或密钥。

## 构建与打包

```bash
node scripts/build.mjs                 # 同步版本/人格并复制已有 Flutter Web 产物
node scripts/build.mjs --flutter       # 先跑 flutter build web，再复制
node scripts/build.mjs --flutter --package
node ../tool/check_ondra_web.mjs       # 扩展门禁
```

产物在 `dist/`：

| 浏览器 | 产物 |
|---|---|
| Chromium（Chrome / Edge） | `Ondra-web-<版本>.zip`（侧载）、`Ondra-web-<版本>.crx`（本机 Chrome 打包） |
| Firefox | `Ondra-web-<版本>.xpi` |
| Safari | `Ondra-web-<版本>-safari.zip`、`dist/safari-project/`（`xcrun safari-web-extension-converter` 生成） |

Chrome / Edge：`chrome://extensions` → 打开「开发者模式」→「加载已解压的扩展程序」选解压后的目录，或把 zip 解压后加载。
Firefox：`about:debugging#/runtime/this-firefox` →「临时载入附加组件」选 `.xpi`（正式侧载需签名）。
Safari：用生成的 `safari-project` 在 Xcode 打开，配置签名团队后 Run；正式上架与开发者账号提交属真机/账号环节。

## 版本

版本跟随空谷：`pubspec.yaml` 前三段为准，扩展 release 资产挂到空谷同名 release，不建插件专用 tag。

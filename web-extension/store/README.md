# Ondra-web 商店素材与提交清单

版本：1.0.6（与 `pubspec.yaml` 同名 release）

| 渠道 | 包 | 状态 / 需要人完成的部分 |
|---|---|---|
| Chrome Web Store | `Ondra-web-1.0.6.zip` 或开发者后台生成 CRX | 素材齐备；开发者账号、上传、审核由人操作 |
| Microsoft Edge Add-ons | 同一份 Chromium MV3 zip | 素材齐备；账号、上传、审核由人操作 |
| Firefox AMO | `Ondra-web-1.0.6.xpi` | 素材齐备；AMO 账号上传并由 Mozilla 自动签名 |
| Safari Extensions / Mac App Store | `web-extension/dist/safari-project/Ondra Web/Ondra Web.xcodeproj` | 工程由 `xcrun safari-web-extension-converter` 生成；Xcode 团队、签名、公证、上架由人操作 |
| GitHub Releases 侧载 | `.zip` / `.xpi` / `.crx` / `-safari.zip` | 随空谷 1.0.6 release 上传，不建扩展专用 tag/release |

## 名称

- 中文：空谷 Web
- 英文：Ondra-web
- 短名：空谷 / Ondra

## 描述（商店可复制）

侧边栏轻量聊天 + 完整新标签页。用户自填任意 OpenAI 兼容 API（endpoint / key / model），扩展内置空谷人格提示词与本机记忆，不依赖桌面端或 dsh 在运行，不内置任何 API 密钥。

## 截图

- `assets/sidepanel.png`：侧边栏轻量聊天（500×760）
- `assets/newtab.png`：三栏新标签页（1440×900）

## 隐私

隐私政策全文：`privacy-policy.md`；公开链接：<https://github.com/ntars/ondra/blob/main/web-extension/store/privacy-policy.md>。

## 提交前自检

- [x] 四家 manifest（Chromium / Firefox / Safari）与构建脚本
- [x] 中文 / 英文 `_locales` 与 `locale/`
- [x] 图标 192 / 512 / maskable 齐全
- [x] 隐私政策、listing、截图
- [x] Safari Xcode 工程可由构建脚本生成
- [ ] 各商店开发者账号上传 / AMO 签名 / Apple 签名公证 / 正式上架（真机与账号环节）

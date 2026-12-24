# 架构说明

> 本文件解决什么问题：给出 Ondra（空谷）的分层与模块边界，说明界面、插件、内核与各端入口之间的调用关系。

## 1. 系统定位

Ondra 是本地优先的桌面（兼移动端）AI 陪伴体：Flutter 做界面与宿主，Cordis 4.1.0 做插件框架，`dsh` 内核作为子进程经 JSON-RPC over stdio 通信。情绪、记忆与上下文全部留在本机。

```text
┌──────────────────────── Flutter 宿主 ────────────────────────┐
│  lib/main.dart      读人设 / 插件清单 → 接内核 → runApp       │
│  lib/app/           根组件、窗口能力、版本与调试端口          │
│  lib/design/        颜色、圆角、间距、字重、主题、页框、基元   │
│  lib/plugins/       一切能力都是 Cordis 插件                  │
│    cordis/          框架本体（4.1.0，原样引入）               │
│    dsh-base/        内核适配                                  │
│    ondra-core/      随包默认、不可关闭（UI 全在 ondra-ui/ 下）│
│    ondra-extensions/随包默认、可关闭                          │
│    ondra-custom/    用户自装                                  │
└──────────────┬───────────────────────────────────────────────┘
               │ JSON-RPC over stdio（子进程 dsh --profile ondra）
┌──────────────┴───────────────┐    ┌──────────────────────────┐
│ dsh 内核（runtime/<平台>-<架构>）│    │ 共享契约 shared/persona/ │
│ 会话、工具调用、记忆、模型路由  │◄──►│ 人格与记忆契约单源        │
└──────────────────────────────┘    └──────────────────────────┘
```

## 2. 模块边界

| 模块 | 职责 | 边界 |
|---|---|---|
| `lib/app/` | 根组件、窗口能力、版本与调试端口 | 不直接访问内核协议 |
| `lib/design/` | 设计令牌、主题、页框与基元 | 不含业务状态 |
| `lib/plugins/*` | 以 Cordis 插件提供全部能力 | 插件间只通过 `inject` 声明依赖 |
| `*_client.dart` | 界面与插件之间唯一投影层 | 页面不直接 import 插件内部 |
| `shared/persona/` | 人格与记忆契约单源 | 被 Flutter 端与 `dsh-plugin/` 共同引用 |
| `dsh-plugin/` | DeepSeek Harness 插件 `dsh-ondra`（人格 + 最小记忆） | 只用宿主注入的内存存储，不落盘 |
| `web-extension/` | Ondra-web 侧边栏与新标签页扩展 | 对话由用户自填 OpenAI 兼容 API |
| `runtime/<平台>-<架构>/` | 随包内核闭包（含 `dsh` 与插件闭包） | 不修改内核代码，只动协议适配层 |
| `macos/` `android/` `ios/` `linux/` `windows/` `ohos/` | 各端宿主入口 | 平台差异收敛在 `ondraCapabilities` 判断能力，不用 `Platform.is*` 分支 |

## 3. 关键约束

- **本地优先**：数据默认不离开设备；详见 [`privacy-defaults.md`](./privacy-defaults.md)。
- **不从零重写**：内核包或 pub.dev 已有实现时一律挂载，功能登记见 [`features.md`](./features.md)。
- **协议适配层薄**：改内核只动 `rpc_frames.dart` / `chat_client.dart`，不动页面。
- **依赖许可**：禁止引入 copyleft（GPL / LGPL / AGPL / MPL）；第三方见 [`../THIRD-PARTY.md`](../THIRD-PARTY.md)。
- **架构决策**：逐条记录于 [`decisions/`](./decisions/)（D-001 起）。

## 相关文件

- 命名规范：[`naming.md`](./naming.md)
- 发布流程：[`release.md`](./release.md)
- 设计札记：[`design-notes.md`](./design-notes.md)
- 功能登记：[`features.md`](./features.md) · 平台支持：[`platforms.md`](./platforms.md)
- 项目入口：[`../README.md`](../README.md)

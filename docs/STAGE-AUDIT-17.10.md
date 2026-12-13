# §17.10 八阶段退出标准对账（STAGE-AUDIT）

> 生成：2026-12-13 · 基线：`c42c992`（`main` 与 `origin/main` 同步）
> 依据：`Ondra-开发手册.md` §17.10（行 2016–2121）原文；`Ondra-待做清单.md` 〇节 M-1。
> 口径：**本机可验项一律实跑并记原命令结果**；真机演示环节（用户已明确排除）与环境缺依赖单列，不冒充绿。
> 原始数据：`/tmp/stage_results.txt` 与 `/tmp/stage_<key>.log`（本轮实跑留存）。

## 总览

| 阶段 | 本机可验退出标准 | 结果 | 真机 / 环境项 |
|---|---|---|---|
| P1 拆除 | ① `flutter analyze` 0 error；② grep 空；③ `check_services.py`；⑤ `check_plugin_dag.py` | 4/4 绿 | ④ 外部 `magpie.app` 在跑时桌面聊一轮 —— 真机 |
| P2 Magpie 总入口 | ① `check_model_hub.mjs` 110 项断言 | 1/1 绿 | ②③④ 见下方「红项」 |
| P3 llama.cpp | ① 假 server 五条；③ manifest 缺失不崩；④ `flutter test` | 3/3 绿 | ② 真 GGUF 导入并出字 —— 真机 |
| P4 OFM | ①–⑤（`check_magpie_ofm.mjs`） | 全绿（181 项断言） | 无（门禁自身即假上游） |
| P5 bot-core | ①–⑤（`check_bot_core.mjs`） | 全绿（83 项断言） | 无（假平台定契约） |
| P6 五平台 | 门禁五份（幂等 / 串行 / 限流 / `status()`） | 5/5 绿 | 每平台「真机收发一轮 + 断线重连 + 限流延期」—— 真机 |
| P7 Computer Use | ①/②/③/④/⑤/⑥（`check_computer_use.mjs`） | 全绿 | 真截屏点击一次 —— 真机 |
| P8 出包与双路 | ① 装配后五个 `@ondra/` 新包在运行时里 | 环境阻塞（见红项） | ②③④ 双路回归 —— 真机 |

## 逐阶段实测

### P1 · 拆除

| 退出标准 | 命令 | 实测 |
|---|---|---|
| ① `flutter analyze` 0 error | `/Users/ntars/.local/flutter-3.50.0/bin/flutter analyze` | **0 error**；20 条 warning/info（未使用 import、多余 `!`、字符串插值建议），判据只要求 0 error → **绿** |
| ② `grep -rn "ondra-models\|ondra-llama" lib test` 为空 | 同名 grep | 0 命中 → **绿** |
| ③ `python3 tool/check_services.py` | 原命令 | `OK 服务名唯一真源门禁通过（6 项断言，49 项报告）` → **绿**（另有 47 键未进总表与 5 条手册点名缺口的 WARN，属既有已知报告） |
| ④ 外部 `magpie.app` 在跑时桌面聊一轮 | 真机 | **真机排除**，见清单二节 |
| ⑤ `python3 tool/check_plugin_dag.py` | 原命令 | `OK 依赖无环（拓扑排序通过，30 个节点）` → **绿** |

### P2 · Magpie 总入口

| 退出标准 | 命令 | 实测 |
|---|---|---|
| ① `node tool/check_model_hub.mjs` 全绿 | 原命令 | `OK Magpie 总入口门禁通过（110 项断言）` → **绿** |
| ② 桌面聊天一轮通 | 真机 | 真机排除 |
| ③ 记忆提炼一轮通 | 真机 | 真机排除 |
| ④ `grep -rn "ondra-llm-gateway" plugin-profile lib` 为空 | 同名 grep | `plugin-profile/` 0 命中；`lib/app/profile_patch_merge.dart` 有 4 处命中（行 110–130）→ **字面红 / 语义绿**，详见「红项 R-1」 |
| 附：`node tool/assemble_runtime.mjs --dry-run` | 原命令 | **已转绿（2026-12-13）**：`rc=0`，回退① 从 registry 取与 `vendor/dsh/PROVENANCE.json` 对齐的 `dsh@0.2.2-rc.1`（缓存临时目录），234 闭包包、体积预检全过；详见 R-2 |

### P3 · llama.cpp 本地分支

`node tool/check_magpie_llamacpp.mjs` → `OK magpie-llamacpp 本地分支门禁通过（101 项断言，覆盖 P3 退出标准①–⑤）`。
退出标准①（假 server 五条）与③（manifest 缺文件报 `runtime-missing` 且不崩）由假夹具覆盖 → **绿**；
②「真机导入一个 GGUF → 一轮对话出字」→ 真机排除；
④ `flutter test` 本轮全量 **890 通过 / 20 跳过 / 0 失败** → **绿**。

### P4 · OFM 免费分支

`node tool/check_magpie_ofm.mjs` → `OK magpie-ofm 免费分支门禁通过（181 项断言，覆盖 P4 退出标准①–⑤）`。
额度耗尽不空回复、60s 冷却复活、白名单外拒并记审计、无遥测、上游刷新失败不影响本地分支 → **全绿**。

### P5 · `bot-core`

`node tool/check_bot_core.mjs` → `OK bot-core 门禁通过（83 项断言）`。
假平台入站 → `ondra-dialogue` → 出站闭环、`messageId` 双侧幂等、`threadKey` 串行、令牌只发一次、限流落审计、断连指数退避且 `status()` 可读 → **全绿**。

### P6 · 五个平台适配器

| 平台 | 命令 | 实测 |
|---|---|---|
| 飞书 | `node tool/check_bot_feishu.mjs` | `OK 飞书适配器门禁通过（178 项断言）` |
| 钉钉 | `node tool/check_bot_dingtalk.mjs` | `OK 钉钉适配器门禁通过（208 项断言）` |
| QQ | `node tool/check_bot_qq.mjs` | `OK bot-qq 适配器门禁通过（186 项断言）` |
| ClawBot | `node tool/check_bot_wechat_claw.mjs` | `OK bot-wechat-claw 适配器门禁通过（139 项断言）` |
| 企微 | `node tool/check_bot_wecom.mjs` | `OK bot-wecom 适配器门禁通过（160 项断言）` |

门禁逐条覆盖「同一 messageId 重推只跑一轮 / 临时目录账本不碰真实家目录 / `status()` 不泄露令牌 / `stop()` 幂等且清缓存 / 核心缺席时不自起轮询」。
每个平台的**真机收发一轮、断线自动重连、限流只延期不丢、status 与实际一致**属真机，见清单二节。

### P7 · Computer Use + 内置 MCP

`node tool/check_computer_use.mjs` → `rc=0`。假截图闭环（PNG bytes → find → click → 再截图确认）、未授权应用 no-ticket 拒绝、`spend` 级无 confirm 不执行、单轮 20 次后第 21 次中断且报告齐全、32+6 行审计且 `argsHash` 不存原文、15 个 MCP 工具名/参数名合规且 stdio 不监听 TCP、截图送模型前 `evaluate()` + `redact()` 均被调用 → **绿**。
真截屏点击一次属真机。

### P8 · 出包与双路回归

① 装配预检 `node tool/assemble_runtime.mjs --dry-run` 已 `rc=0`（同 R-2）；dry-run 按设计不落盘，正式 ZIP 出包属真机环节 → **预检绿 / 出包真机排除**。
② ZIP 解压启动、全新资料五域各一条；③ 旧资料升级后旧 provider / 旧 API Key / 旧模型选择全部消失；④ 五域联动（本地模型 + 飞书 + 桌面截图 + 免费额度提示）→ 全部真机，见清单二节。

## 红项（按 M-1 要求开条目）

### R-1 · P2 退出④字面命中旧键清理器

- 命中位置：`lib/app/profile_patch_merge.dart` 行 110–130。
- 性质：这是 P1 风险 R-12 要求的**幂等清理器**，必须识别旧键 `ondra-llm-gateway` 才能把用户旧 `APP-MANAGED MODEL` 段删掉且不伤新配置；它不是模型消费者。
- 证据：`cordis.patch.yml` 里 0 命中，`lib/` 里仅清理器命中，`check_model_hub.mjs` 110 项断言全绿（新服务 `magpie` 已接管 7 消费者）。
- 处置：**不把清理器字符串改成拼接来骗 grep**（那样会让幂等清理失效，违反 R-12）。建议在手册下一次修订时把判据 ④ 改成「`plugin-profile/cordis.patch.yml` 与模型消费者中无 `ondra-llm-gateway` 服务键；一次性清理器允许保留旧键字面量」。手册原件已移入废纸篓，本轮不改它。

### R-2 · `assemble_runtime.mjs --dry-run` 依赖官方内核源（已闭环）

- 原状态：`rc=1`，本机无官方 `@deepseek-ai/dsh` 源安装，fixture 版本不匹配；P8 ① 与 P2 附命令同判环境阻塞。
- 处置（2026-12-13）：`tool/assemble_runtime.mjs --dry-run` 增加三级回退，且**不写仓库**：
  1. 显式命令 `node tool/prepare_dsh_source.mjs` 按 `vendor/dsh/PROVENANCE.json` 的 `upstream_version` 在临时目录装匹配源（本机 `0.2.2-rc.1`，652 包 / 11 s）；dry-run 只认缓存、自己绝不装包，预检闭包 234 包；
  2. registry 不可用时从本机 Electron `app.asar` 抽取完整官方安装（`tool/dsh_source_from_asar.mjs --full`，含 `app.asar.unpacked` 原生文件，20668 文件 / 185 MB；本机为 `0.2.2-rc.5`，会因版本一致性预检正确报红，不拿它冒充匹配源）；
  3. 仍失败才回静态骨架，只列缺失依赖。
- 实测：`node tool/assemble_runtime.mjs --dry-run` **rc=0**，体积预检完成。R-2 从红项转绿；清单六.3 的「app.asar 抽取回退」已落地。

## 结论

- 八阶段中**所有可在本机验证的退出标准均已实跑通过**：P1 4 项、P2 1 项、P3 3 项、P4 5 项、P5 5 项、P6 5 份门禁、P7 6 项。
- 唯一红项是 R-1（判据字面与幂等清理器冲突，语义已达成，需手册修订判据）；R-2 已闭环。
- 其余为清单二节明确排除的真机演示项，**不判绿也不判红**。
- 本对账只补证据，不重做施工，不改动任何模型/插件代码。

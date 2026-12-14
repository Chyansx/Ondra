# ondra-relationship · 关系与主动

`ctx.get('ondra-relationship')` 是桌面关系进度的唯一写入方。过去面板和主动开场读取五阶段，输出过滤另查七阶段。同一个角色会同时受到两个进度的影响。现在相处细节由四维决定，五阶段概括长期进展。角色身份、说话习惯仍由人设及原有表达层提供。

## 一轮对话

1. 桌面收到用户输入时记住角色和消息编号。正常完成且有模型正文才结算一次。同轮多条输入、工具续轮、取消和主动开场都不会多算。图片可以单独构成一次互动，图片本身不进入语感样本。
2. 普通聊天和主动开场分别在当前系统段调用 `context(personaId)`。熟悉度影响默契，好感影响关心和分享，信任影响坦率程度，亲密度影响个人感受的表达。阶段名和分数留在本地。危机流程暂停角色扮演时跳过这段提示。
3. 每次来回都有基础增长。跨日回来、连续交流、回复已送达的主动分享分别影响增长比例。互动次数用于记录，不直接决定阶段。默认增长预算每轮 0.01，每个 UTC 日最多 0.06。未回复和久别不扣分。
4. 升阶须同时满足四维门槛及当前阶段的最短停留时间，每次至多升一阶。依次为初识、熟络、亲近、相知、深厚。门槛见 [progress.ts](src/progress.ts)，名称由 [types.ts](src/types.ts) 统一提供给视图。
5. 主动联系检查熟悉度、冷却和日额。送达后按原角色记账，重试同一回执不会重复扣减。原有情绪表达与人设约束继续生效。过滤器不再按关系阶段删句。旧配置中的 `stage-guard` 会被忽略，原有的危机支持流程保持独立。

## 1.0.4 存档

升级在同一 SQLite 事务中给 `relationship` 补列、读取旧表并更新只读视图 `v_relationship`。原来的 `relationship_daily` 继续存当日额度和最近的回复号。旧七阶段表 `emotion_relation_state` 只读，保留原行。已填充的记录不重复导入。

| 旧档 | 处理 |
| --- | --- |
| 只有五阶段 | 沿用阶段、信任、相识时间、停留时间和日额，缺少的维度以原里程碑为起点 |
| 只有七阶段 | 保留已有数值及互动次数。敌意、试探、心动分别对应前三阶，占有、病态、献祭对应相知，落定对应深厚 |
| 两份都有 | 以用户在面板见过的五阶段和信任为准。七阶段只补缺项，明确的零仍是零 |
| 多个角色共用过旧档 | 旧表没有角色标识。升级后首个使用关系的角色继承原记录和日额，其他角色单独开始。无法从旧表还原每个角色各自的过往 |

启动配置升级只移除原厂七阶段注册及过滤器对它的依赖。改写前沿用 `.pre-upgrade` 备份机制，其他插件和用户修改过的文件保留。自定义插件若直接请求旧七阶段服务，需改为读取统一关系服务。

## 开发与验证

修改 `src/*.ts` 后用本目录的 `tsconfig.json` 编译到 `lib/`，同步同名产物到 `plugin-profile/node_modules/@ondra/cordis-plugin-ondra-relationship/lib/`。桌面发布使用后者。

```sh
node --test test/relationship_stage_test.mjs test/desktop_role_turns_test.mjs
node tool/check_relationship_quota.mjs
node tool/check_filter_chain.mjs
flutter test test/relationship_reading_test.dart test/profile_patch_merge_test.dart
```

组装当前平台的桌面内核后，再运行 `test/plugin_profile_integration_test.mjs`、`test/bundled_runtime_test.dart` 及 `test/desktop_proactive_runtime_test.dart`。主动消息测试需将 `ONDRA_TEST_RUNTIME` 指向当前平台的运行时目录。

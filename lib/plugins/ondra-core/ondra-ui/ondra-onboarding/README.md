# ondra-onboarding

五步初始引导：先认人，再调人设，接着选通道、接模型、查权限。

- 对外：首次使用的五步引导（`OnboardingWizard`）与 gate（`OnboardingGate`）
- 存储：每步点「下一步」时落盘并写 `onboarding.step`，重启后从该步继续；最后一步或「跳过」才写 `onboardingDone`
- 权限：macOS / Android 通过 `ondra/permissions` 原生通道查询屏幕录制与通知；Windows 屏幕捕获不需要单独授权，其他平台查不到时如实显示待确认
- 通道：外部通道凭据写钥匙串引用并启用插件；模型或通道保存失败时回滚本次已写入的配置与引用；Web 预览禁用外部通道并说明需桌面端
- 跳过：此前保存过人设细节但未走到第四步时，「跳过」会补一次内核刷新
- 测试注入：`OnboardingActions`（`onboarding_actions.dart` 为真实实现；`DefaultOnboardingActions` 可注入临时 `seedHome` / `dshHome`）
- 依赖：ondra-ui、ondra-settings、ondra-plugins、design
- 截图旁路：`?welcome=0` 仍然有效

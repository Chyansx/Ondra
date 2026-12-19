# ondra-onboarding

桌面端通过五步引导设置称呼、人设、通道、模型和权限。手机端的欢迎页可直接打开模型设置，或开始使用。两端都沿用已有的完成标记。

- 对外：首次使用的五步引导（`OnboardingWizard`）与 gate（`OnboardingGate`）
- 存储：每步点「下一步」时落盘；最后一步或「跳过」才写 `onboardingDone`
- 测试注入：`OnboardingActions`（`onboarding_actions.dart` 为真实实现）
- 依赖：ondra-ui、ondra-settings、ondra-plugins、design
- 截图旁路：`?welcome=0` 仍然有效

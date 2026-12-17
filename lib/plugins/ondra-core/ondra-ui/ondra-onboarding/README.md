# ondra-onboarding

五步初始引导：先认人，再调人设，接着选通道、接模型、查权限。

- 对外：首次使用的五步引导（`OnboardingWizard`）与 gate（`OnboardingGate`）
- 存储：每步点「下一步」时落盘；最后一步或「跳过」才写 `onboardingDone`
- 测试注入：`OnboardingActions`（`onboarding_actions.dart` 为真实实现）
- 依赖：ondra-ui、ondra-settings、ondra-plugins、design
- 截图旁路：`?welcome=0` 仍然有效

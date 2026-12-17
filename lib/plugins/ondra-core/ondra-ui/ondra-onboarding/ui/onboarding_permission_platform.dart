/// 从引导第五步打开系统权限设置。
///
/// 桌面端有自己的设置面板；Web 与没有对应入口的平台如实返回 false，
/// 由界面提示用户手动前往，而不是假装已经打开。
library;

export 'onboarding_permission_platform_stub.dart'
    if (dart.library.io) 'onboarding_permission_platform_io.dart';

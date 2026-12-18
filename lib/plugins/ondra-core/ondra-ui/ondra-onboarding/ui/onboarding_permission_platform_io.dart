import 'dart:io';

import 'package:flutter/services.dart' show MethodChannel;

const MethodChannel _permissionChannel = MethodChannel('ondra/permissions');

/// 这个平台能不能直接跳到某一项系统权限设置。
bool onboardingPermissionSettingsSupported(String permissionId) {
  if (permissionId == 'screen') return Platform.isMacOS;
  if (permissionId == 'notifications') {
    return Platform.isMacOS || Platform.isWindows || Platform.isAndroid;
  }
  return false;
}

/// 打开系统设置里的对应页面。返回 true 只表示系统接受了跳转请求。
Future<bool> openOnboardingPermissionSettings(String permissionId) async {
  try {
    if (Platform.isAndroid) {
      if (permissionId != 'notifications') return false;
      final opened = await _permissionChannel.invokeMethod<bool>(
        'openSettings',
        permissionId,
      );
      return opened == true;
    }
    if (Platform.isMacOS) {
      final target = switch (permissionId) {
        'screen' => 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
        'notifications' => 'x-apple.systempreferences:com.apple.Notifications-Settings.extension',
        _ => null,
      };
      if (target == null) return false;
      final result = await Process.run('/usr/bin/open', [target]);
      return result.exitCode == 0;
    }
    if (Platform.isWindows) {
      final target = switch (permissionId) {
        'notifications' => 'ms-settings:notifications',
        _ => null,
      };
      if (target == null) return false;
      final result = await Process.run(r'C:\Windows\System32\cmd.exe', [
        '/c',
        'start',
        '',
        target,
      ]);
      return result.exitCode == 0;
    }
  } catch (_) {
    // 系统没有接受跳转时由调用方显示失败原因，不在这里吞成成功。
  }
  return false;
}

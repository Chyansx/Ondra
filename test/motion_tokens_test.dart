import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:ondra/design/entrance.dart';
import 'package:ondra/design/motion.dart';

/// 动效令牌与无障碍收敛的回归锁。
///
/// 2026-12-15 之前全站有 7 种离线时长、7 处 `Curves.easeOut`，而且系统
/// 「减少动态效果」开关完全没有作用。这个测试把三件事钉住：
/// 1) 令牌值本身是那套有出处的 70/120/150/300 + 四条 Cubic；
/// 2) `MediaQuery.disableAnimations` 真的能把时长归零、曲线归线性；
/// 3) 源码里不再出现散落的时长字面量与默认曲线。
void main() {
  test('令牌值是有出处的那一组，不是随手调的手感值', () {
    expect(OndraMotion.press, const Duration(milliseconds: 70));
    expect(OndraMotion.snap, const Duration(milliseconds: 120));
    expect(OndraMotion.hover, const Duration(milliseconds: 150));
    expect(OndraMotion.panel, const Duration(milliseconds: 300));
    expect(OndraMotion.pressCurve, const Cubic(0.32, 0.72, 0, 1));
    expect(OndraMotion.expo, const Cubic(0.16, 1, 0.3, 1));
    expect(OndraMotion.overshoot, const Cubic(0.34, 1.3, 0.64, 1));
    expect(OndraMotion.decel, const Cubic(0.165, 0.84, 0.44, 1));
    expect(OndraMotion.pressedScale, 0.98);
  });

  testWidgets('系统减少动画时时长归零、曲线退化为线性', (tester) async {
    late bool disabled;
    await tester.pumpWidget(
      MediaQuery(
        data: const MediaQueryData(disableAnimations: true),
        child: Builder(
          builder: (context) {
            disabled = OndraMotion.disabled(context);
            return const SizedBox.shrink();
          },
        ),
      ),
    );
    expect(disabled, true);

    late Duration duration;
    late Curve curve;
    await tester.pumpWidget(
      MediaQuery(
        data: const MediaQueryData(disableAnimations: false),
        child: Builder(
          builder: (context) {
            duration = OndraMotion.durationOf(context, OndraMotion.panel);
            curve = OndraMotion.curveOf(context, OndraMotion.expo);
            return const SizedBox.shrink();
          },
        ),
      ),
    );
    expect(duration, OndraMotion.panel);
    expect(curve, OndraMotion.expo);
  });

  testWidgets('减少动画时入场组件直接落位，不挂 Tween', (tester) async {
    await tester.pumpWidget(
      const MediaQuery(
        data: MediaQueryData(disableAnimations: true),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: OndraEntrance(child: Text('已经在了')),
        ),
      ),
    );
    expect(find.text('已经在了'), findsOneWidget);
    expect(find.byType(TweenAnimationBuilder<double>), findsNothing);
  });

  testWidgets('动画开启时入场组件淡入，走完是最终态', (tester) async {
    await tester.pumpWidget(
      const MediaQuery(
        data: MediaQueryData(disableAnimations: false),
        child: Directionality(
          textDirection: TextDirection.ltr,
          child: OndraEntrance(child: Text('进来了')),
        ),
      ),
    );
    expect(find.byType(TweenAnimationBuilder<double>), findsOneWidget);
    await tester.pump(OndraMotion.panel);
    final opacity = tester.widget<Opacity>(
      find.ancestor(of: find.text('进来了'), matching: find.byType(Opacity)).first,
    );
    expect(opacity.opacity, 1);
  });

  test('源码里不再散落离线时长与 Curves.easeOut', () {
    final root = Directory.current;
    // 纯逻辑时间模型（宠物眨眼、语音口型、网络超时）不在此列：它们不是 Flutter 动画。
    const animationFiles = <String>[
      'lib/design/primitives.dart',
      'lib/design/pressable.dart',
      'lib/design/dialog.dart',
      'lib/design/window_frame.dart',
      'lib/app/ondra_app.dart',
      'lib/plugins/ondra-core/ondra-ui/ui/chassis.dart',
      'lib/plugins/ondra-core/ondra-ui/ui/side_rail.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-chat/ui/ambient_rail.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-guide/ui/guide_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-history/ui/history_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-logs/ui/log_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-backup/ui/backup_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-browser/ui/browser_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-plugins/ui/plugins_page.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-backup/ui/timeline/timeline_rail.dart',
      'lib/plugins/ondra-core/ondra-ui/ondra-backup/ui/timeline/timeline_stage.dart',
    ];
    final legacyDuration = RegExp(
      r'duration:\s*const\s+Duration\(milliseconds:\s*(120|140|160|200|220|240|250|320)\)',
    );
    for (final rel in animationFiles) {
      final file = File('${root.path}/$rel');
      if (!file.existsSync()) continue;
      final text = file.readAsStringSync();
      expect(text.contains('Curves.easeOut'), isFalse, reason: '$rel 还在用默认曲线');
      expect(
        legacyDuration.hasMatch(text),
        isFalse,
        reason: '$rel 还在用离线时长字面量',
      );
    }
  });
}

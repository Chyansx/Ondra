import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:ondra/app/keychain.dart';
import 'package:ondra/design/dialog.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-plugins/ui/plugin_config_catalog.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-plugins/ui/plugin_config_dialog.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-settings/ui/profile_config_io.dart';

void main() {
  late Directory temp;
  late File profile;

  setUp(() {
    temp = Directory.systemTemp.createTempSync('ondra-plugin-controls-');
    profile = File('${temp.path}/cordis.patch.yml')
      ..writeAsStringSync('''
- insert:
    - id: ondra-rhythm
      name: 'test-rhythm'
      config:
        max-messages: 4
        maxCharsPerMessage: 40
    - id: bot-wechat-claw
      name: 'test-bridge'
      disabled: true
      config:
        note: keep
''');
    debugProfileConfigFileOverride = profile.path;
    Keychain.debugDshHomeOverride = temp.path;
  });

  tearDown(() {
    debugProfileConfigFileOverride = null;
    Keychain.debugDshHomeOverride = null;
    temp.deleteSync(recursive: true);
  });

  testWidgets('分条配置校验范围并原子写入多个字段，保留其他插件', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PluginConfigDialog(
            id: 'ondra-rhythm',
            spec: pluginConfigCatalog['ondra-rhythm']!,
          ),
        ),
      ),
    );
    final max = find.widgetWithText(TextField, '最多分几条');
    final size = find.widgetWithText(TextField, '每条目标字数');
    await tester.enterText(max, '42');
    await tester.enterText(size, '24');
    await tester.tap(find.text('保存'));
    await tester.pumpAndSettle();
    expect(find.textContaining('1–4'), findsOneWidget);
    expect(readPluginConfigField('ondra-rhythm', 'maxCharsPerMessage'), '40');

    await tester.enterText(max, '2');
    await tester.tap(find.text('保存'));
    await tester.pumpAndSettle();
    expect(readPluginConfigField('ondra-rhythm', 'maxMessages'), '2');
    expect(readPluginConfigField('ondra-rhythm', 'max-messages'), isNull);
    expect(readPluginConfigField('ondra-rhythm', 'maxCharsPerMessage'), '24');
    expect(readPluginConfigField('bot-wechat-claw', 'note'), 'keep');
  });

  testWidgets('主动联系频率写入档位和间隔，保留独立的免打扰设置', (tester) async {
    profile.writeAsStringSync('''
- insert:
    - id: ondra-proactive-gate
      name: 'test-gate'
      config:
        enable: false
    - id: ondra-proactive-quota
      name: 'test-quota'
      config:
        min-interval-minutes: 30
''');
    const id = 'ondra-proactive-quota';
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PluginConfigDialog(id: id, spec: pluginConfigCatalog[id]!),
        ),
      ),
    );
    final interval = find.widgetWithText(TextField, '两次联系至少间隔（分钟）');
    expect(tester.widget<TextField>(interval).controller!.text, '30');
    await tester.tap(find.text('1 次'));
    await tester.enterText(interval, '120');
    await tester.tap(find.text('保存'));
    await tester.pumpAndSettle();
    expect(readPluginConfigField(id, 'profile'), 'slow');
    expect(readPluginConfigField(id, 'minIntervalMinutes'), '120');
    expect(readPluginConfigField(id, 'min-interval-minutes'), isNull);
    expect(readPluginConfigField('ondra-proactive-gate', 'enable'), 'false');
  });

  testWidgets(
    '桌面弹窗内切换表达强度，取消不写入，保存后再次打开仍选中',
    (tester) async {
      profile.writeAsStringSync('''
- insert:
    - id: ondra-emotion
      name: '@ondra/cordis-plugin-ondra-emotion'
      config:
        express-level: subtle
        breath: true
''');
      final before = profile.readAsStringSync();
      await tester.pumpWidget(const MaterialApp(home: Scaffold()));
      final host = tester.element(find.byType(Scaffold));
      Future<void> open() async {
        OndraDialog.show<bool>(
          host,
          PluginConfigDialog(
            id: 'ondra-emotion',
            spec: pluginConfigCatalog['ondra-emotion']!,
          ),
        );
        await tester.pumpAndSettle();
      }

      Future<void> tap(String label) async {
        await tester.tap(find.text(label));
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull);
      }

      bool selected(String label) => tester
          .widget<ChoiceChip>(find.widgetWithText(ChoiceChip, label))
          .selected;

      await open();
      expect(selected('有起伏就表现'), isTrue);
      await tap('明显时才表现');
      expect(selected('明显时才表现'), isTrue);
      await tap('取消');
      expect(profile.readAsStringSync(), before);
      await open();
      await tap('明显时才表现');
      await tap('保存');
      expect(find.byType(PluginConfigDialog), findsNothing);
      expect(readPluginConfigField('ondra-emotion', 'expressLevel'), 'open');
      expect(readPluginConfigField('ondra-emotion', 'breath'), 'true');
      await open();
      expect(selected('明显时才表现'), isTrue);
      await tap('有起伏就表现');
      await tap('保存');
      expect(readPluginConfigField('ondra-emotion', 'expressLevel'), 'subtle');
    },
    variant: const TargetPlatformVariant({
      TargetPlatform.macOS,
      TargetPlatform.windows,
    }),
  );

  testWidgets('配置尚未启用的微信桥，密钥只经凭据引用交给内核', (tester) async {
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PluginConfigDialog(
            id: 'bot-wechat-claw',
            spec: pluginConfigCatalog['bot-wechat-claw']!,
          ),
        ),
      ),
    );
    await tester.enterText(
      find.widgetWithText(TextField, '本机桥接地址'),
      'http://127.0.0.1:9900',
    );
    await tester.enterText(
      find.widgetWithText(TextField, '桥接令牌'),
      'fixture-only-token',
    );
    await tester.tap(find.text('保存'));
    await tester.pumpAndSettle();

    final ref = readPluginConfigField('bot-wechat-claw', 'tokenRef');
    expect(ref, startsWith('ONDRA_PLUGIN_'));
    expect(await Keychain.read(ref!), 'fixture-only-token');
    expect(profile.readAsStringSync(), isNot(contains('fixture-only-token')));
    expect(profile.readAsStringSync(), contains('disabled: true'));
    expect(
      readPluginConfigField('bot-wechat-claw', 'bridgeBase'),
      'http://127.0.0.1:9900',
    );
  });
}

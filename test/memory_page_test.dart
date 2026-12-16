import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-memory/ui/memory_history.dart';
import 'package:material_ui/material_ui.dart';
import 'package:ondra/design/theme.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-memory/ui/memory_page.dart';
import 'package:ondra/plugins/ondra-core/ondra-ui/ondra-memory/ui/memory_types.dart';

/// 星图停留时的自动重读：新增记忆即使页面一直开着，也会在下一轮点亮。
void main() {
  MemorySnapshot first = const MemorySnapshot(
    facts: [
      MemoryRecord(
        id: 'old',
        category: 'fact',
        text: '旧记忆。',
        salience: 50,
        createdAt: null,
      ),
    ],
    links: [],
  );
  MemorySnapshot second = const MemorySnapshot(
    facts: [
      MemoryRecord(
        id: 'old',
        category: 'fact',
        text: '旧记忆。',
        salience: 50,
        createdAt: null,
      ),
      MemoryRecord(
        id: 'new',
        category: 'event',
        text: '刚新增的记忆。',
        salience: 90,
        createdAt: null,
      ),
    ],
    links: [],
  );
  final originalLoader = memorySnapshotLoader;
  var calls = 0;

  setUp(() {
    calls = 0;
    memorySnapshotLoader = () async {
      calls++;
      return calls == 1 ? first : second;
    };
  });

  tearDown(() => memorySnapshotLoader = originalLoader);

  testWidgets('定时读取后新增高分记忆，保留原来的选中项', (tester) async {
    tester.view.physicalSize = const Size(960, 660);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);

    await tester.pumpWidget(
      MaterialApp(
        debugShowCheckedModeBanner: false,
        theme: ondraTheme(Brightness.light),
        // 脉冲动画永不结束，不能用 pumpAndSettle。
        home: const Material(
          child: MemoryPage(refreshInterval: Duration(milliseconds: 50)),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();

    expect(calls, 1);
    expect(find.textContaining('旧记忆'), findsWidgets);
    expect(find.textContaining('刚新增的记忆'), findsNothing);

    await tester.pump(const Duration(milliseconds: 60));
    await tester.pump();

    expect(calls, greaterThanOrEqualTo(2));
    expect(find.text('2 个记忆点'), findsOneWidget);
    expect(find.textContaining('旧记忆'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('来源与变更显示每次修改和原话时间，窄窗口也可返回', (tester) async {
    final originalHistory = memoryHistoryLoader;
    addTearDown(() => memoryHistoryLoader = originalHistory);
    memorySnapshotLoader = () async => MemorySnapshot(
      facts: [
        MemoryRecord(
          id: 'event',
          category: 'event',
          text: '外婆的生日改到周六在宁波过。',
          salience: 90,
          createdAt: DateTime(2026, 12, 8),
        ),
        for (var i = 0; i < 13; i++)
          MemoryRecord(
            id: 'd$i',
            category: ['event', 'person', 'preference', 'self'][i % 4],
            text: [
              '去东钱湖走走',
              '周末学陶艺',
              '茉莉花茶',
              '最近在学吉他',
              '新家的阳台',
              '小满是只橘猫',
              '冬天看海',
              '坐火车回去',
              '下周去苏州',
              '摄影展',
              '刚种了薄荷',
              '散步的小路',
              '喜欢木兰花',
            ][i],
            salience: 80.0 - i * 3,
            createdAt: null,
          ),
      ],
      links: [
        for (var i = 0; i < 13; i++)
          MemoryLinkRecord(
            from: i % 3 == 0 ? 'event' : 'd${i - 1}',
            to: 'd$i',
            weight: .7,
          ),
      ],
    );
    memoryHistoryLoader = (id) async {
      expect(id, 'event');
      return [
        MemoryVersion(
          version: 2,
          text: '外婆的生日改到周六在宁波过。',
          at: DateTime(2026, 12, 10, 20, 25),
          sources: [
            MemorySource(
              role: 'user',
              quote: '改成周六了，还是在宁波给外婆过生日。',
              at: DateTime(2026, 12, 10, 20, 18),
            ),
          ],
        ),
        MemoryVersion(
          version: 1,
          text: '原定周五去宁波给外婆过生日。',
          at: DateTime(2026, 12, 8, 18, 42),
          sources: [
            MemorySource(
              role: 'user',
              quote: '周五打算回宁波，给外婆过生日。',
              at: DateTime(2026, 12, 8, 18, 36),
            ),
          ],
        ),
      ];
    };
    final capture = GlobalKey();
    final path = Platform.environment['ONDRA_MEMORY_SNAPSHOT'];
    if (path != null) {
      await tester.runAsync(() async {
        final loader = FontLoader('MiSans')
          ..addFont(
            File('assets/fonts/MiSansVF.ttf')
                .readAsBytes()
                .then(ByteData.sublistView),
          );
        await loader.load();
      });
    }
    tester.view.physicalSize = const Size(920, 650);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(
      RepaintBoundary(
        key: capture,
        child: MaterialApp(
          theme: ondraTheme(Brightness.light),
          debugShowCheckedModeBanner: false,
          home: const Material(child: MemoryPage()),
        ),
      ),
    );
    await tester.pump();
    await tester.pump();
    expect(find.text('未回想'), findsOneWidget);
    await tester.tap(find.text('来源与变更'));
    await tester.pump();
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 300));
    expect(find.text('2026-12-10  20:25'), findsOneWidget);
    expect(find.text('2026-12-08  18:36'), findsOneWidget);
    expect(find.textContaining('打算回宁波'), findsOneWidget);
    if (path != null) {
      await tester.runAsync(() async {
        final boundary =
            capture.currentContext!.findRenderObject()!
                as RenderRepaintBoundary;
        final image = await boundary.toImage();
        final bytes = (await image.toByteData(format: ui.ImageByteFormat.png))!;
        await File(path).writeAsBytes(bytes.buffer.asUint8List());
        image.dispose();
      });
    }
    tester.view.physicalSize = const Size(320, 480);
    await tester.pump();
    expect(tester.takeException(), isNull);
    await tester.tap(find.text('关闭'));
    await tester.pump();
    expect(find.text('首次记录'), findsNothing);
  });
}

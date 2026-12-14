import 'package:flutter_test/flutter_test.dart';
import 'package:ondra/app/profile_patch_merge.dart';
import 'package:yaml/yaml.dart';

void main() {
  test('only an enabled, non-default legacy model address is used', () {
    String patch(String address, {bool disabled = false}) =>
        '''
- insert:
    - id: llm-magpie
      name: '@deepseek-ai/dsh-llm-pi-ai'
      disabled: $disabled
      config:
        providers:
          magpie:
            baseURL: $address
''';
    expect(
      hasCustomDesktopModelRoute(patch('http://127.0.0.1:3425/v1')),
      isFalse,
    );
    expect(
      hasCustomDesktopModelRoute(patch('http://localhost:3425/v1')),
      isFalse,
    );
    expect(
      hasCustomDesktopModelRoute(patch('http://127.0.0.1:38991/v1')),
      isTrue,
    );
    expect(
      hasCustomDesktopModelRoute(patch('https://model.example/v1')),
      isTrue,
    );
    expect(
      hasCustomDesktopModelRoute(
        patch('https://model.example/v1', disabled: true),
      ),
      isFalse,
    );
  });

  test(
    'adds new plugins in their original group and preserves local entries',
    () {
      const seed = """- insert:
    - id: first
      name: alpha
    - id: new-end
      name: end
- insert:
    - id: new-start
      name: start
    - id: second
      name: beta
""";
      const current = """- insert:
    - id: first
      name: alpha
      config: {model: custom-model}
    - id: user-extra
      name: custom
- insert:
    # Local configuration
    - id: second
      name: beta""";
      final result = mergeLaunchPatch(seed, current, {'alpha', 'beta'});
      final parsed = loadYaml(result);
      List<String> ids(int group) => [
        for (final row in parsed[group]['insert']) row['id'] as String,
      ];
      expect(ids(0), ['first', 'new-end', 'user-extra']);
      expect(ids(1), ['new-start', 'second']);
      expect(result, contains('# Local configuration'));
      expect(result, contains('custom-model'));
      expect(mergeLaunchPatch(seed, result, {'alpha', 'beta'}), result);
    },
  );

  test('仅移除旧关系插件和过滤器对它的依赖，保留用户配置、换行与第三方项目', () {
    const seed = """- insert:
    - id: ondra-relationship
      name: '@ondra/cordis-plugin-ondra-relationship'
    - id: ondra-filter-chain
      name: '@ondra/cordis-plugin-ondra-filter-chain'
      inject: [ondra-config-schema]
""";
    for (final dependencies in [
      '[ondra-emotion-stage, ondra-config-schema]',
      '\n        - ondra-emotion-stage\n        - ondra-config-schema',
    ]) {
      final current = """- insert:
    - id: ondra-relationship
      name: '@ondra/cordis-plugin-ondra-relationship'
      config: {trust-per-turn: 0.012}
    - id: ondra-emotion-stage
      name: '@ondra/cordis-plugin-ondra-emotion-stage'
      disabled: false
      inject:
        - ondra-store-sqlite
        - ondra-config-schema
    - id: ondra-filter-chain
      name: '@ondra/cordis-plugin-ondra-filter-chain'
      config: {min-chars: 1}
      inject: $dependencies
    # 保留原注释
    - id: third-party
      name: custom
      config: {value: ondra-emotion-stage}
""".replaceAll('\n', '\r\n');
      final result = mergeLaunchPatch(seed, current, {});
      final items = loadYaml(result)[0]['insert'] as YamlList;
      expect(items.map((row) => row['id']), [
        'ondra-relationship',
        'ondra-filter-chain',
        'third-party',
      ]);
      expect(items.first['config']['trust-per-turn'], 0.012);
      expect(items[1]['inject'], ['ondra-config-schema']);
      expect(items[1]['config']['min-chars'], 1);
      expect(items.last['config']['value'], 'ondra-emotion-stage');
      expect(result, contains('    # 保留原注释\r\n'));
      expect(mergeLaunchPatch(seed, result, {}), result);
    }
  });
}

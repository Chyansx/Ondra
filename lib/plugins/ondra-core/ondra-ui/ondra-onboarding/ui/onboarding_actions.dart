import 'dart:math';

import 'package:flutter/foundation.dart' show kIsWeb;

import '../../../../../app/data_maintenance.dart';
import '../../../../../app/keychain.dart';
import '../../../../../app/model_api_connection_stub.dart'
    if (dart.library.io) '../../../../../app/model_api_connection_io.dart';
import '../../../../../app/notifier.dart';
import '../../../../../app/prefs.dart';
import '../../../../../app/runtime_seed.dart';
import '../../ondra-plugins/ui/plugin_config_catalog.dart';
import '../../ondra-plugins/ui/profile_plugins.dart';
import '../../ondra-settings/ondra-persona/ui/persona_client.dart';
import '../../ondra-settings/ondra-persona/ui/persona_model.dart';
import '../../ondra-settings/ui/maintenance.dart';
import '../../ondra-settings/ui/profile_config.dart';
import '../../ondra-settings/ui/settings_client.dart';
import 'onboarding_model.dart';
import 'onboarding_permission_platform.dart';

/// 初始引导的真实落盘实现。
///
/// 每个步骤只写自己负责的那部分；完成标记仍由 [OnboardingGate] 写入，
/// 所以中途退出不会把「还没配完」误记成「已经引导过」。
class DefaultOnboardingActions implements OnboardingActions {
  const DefaultOnboardingActions();

  static const String _channelKey = 'onboarding.channel';

  @override
  Future<OnboardingDefaults> loadDefaults() async {
    if (!kIsWeb) seedRuntimeProfile();
    try {
      await personaClient.load();
    } catch (_) {
      // 人设投影读失败不该让引导整页打不开；界面会用默认称谓继续。
    }
    settingsClient.load();

    ModelApiConnection? model;
    try {
      model = ModelApiConnection.load();
    } catch (_) {
      model = null;
    }
    var keyConfigured = false;
    if (model != null) {
      try {
        keyConfigured = await Keychain.exists(model.credentialRef);
      } catch (_) {
        keyConfigured = false;
      }
    }

    final channelValues = <String, String>{};
    final secrets = <String>{};
    for (final channel in onboardingChannels) {
      final pluginId = channel.pluginId;
      if (pluginId == null) continue;
      final spec = pluginConfigCatalog[pluginId];
      if (spec == null) continue;
      for (final field in spec.fields) {
        final stored = readPluginConfigField(pluginId, field.key);
        if (field.kind == PluginValueKind.secret) {
          if (stored != null && stored.isNotEmpty) {
            secrets.add('$pluginId.${field.key}');
          }
        } else if (stored != null) {
          channelValues['$pluginId.${field.key}'] = stored;
        }
      }
    }

    final active = personaClient.packs.isEmpty
        ? OndraPersona.unknown
        : personaClient.active;
    final relation = personaClient.relation;
    final tone = int.tryParse(
      readProfileConfigField('persona-vars', 'tone-level') ??
          readPref('onboarding.tone-level'),
    );
    final channel = readPref(_channelKey);

    return OnboardingDefaults(
      personaName: active.name,
      personaTagline: active.tagline,
      userAddress:
          readProfileConfigField('persona-vars', 'user-address') ??
          readPref('onboarding.user-address'),
      nickname: readPref('persona.nickname'),
      relationId: relation.id,
      relationLabel: relation.label,
      relationCustom: relation.custom,
      toneLevel: (tone ?? 50).clamp(0, 100),
      replyLength: settingsClient.choice('dialog.replyLength'),
      emotionLevel: settingsClient.choice('emotion.expressLevel'),
      splitMessages: readPluginConfigField('ondra-rhythm', 'enable') != 'false',
      channelId:
          onboardingChannels.any((c) => c.id == channel) && channel.isNotEmpty
          ? channel
          : 'local',
      apiBaseUrl: model?.baseUrl ?? '',
      apiModelId: model?.modelId ?? '',
      apiKeyConfigured: keyConfigured,
      channelValues: channelValues,
      channelSecretsConfigured: secrets,
    );
  }

  @override
  Future<OnboardingActionResult> saveBasics(OnboardingBasics basics) async {
    final address = basics.userAddress.trim();
    final nickname = basics.nickname.trim();
    if (address.runes.length > 12) {
      return const OnboardingActionResult.failure('称呼最多 12 个字。');
    }
    if (nickname.runes.length > 16) {
      return const OnboardingActionResult.failure('界面昵称最多 16 个字。');
    }
    final choice = PersonaRelation(
      basics.relationId,
      basics.relationCustom.trim(),
    );
    if (basics.relationId == 'custom' && !choice.valid) {
      return const OnboardingActionResult.failure('请输入 1 到 16 个字的关系名称，只写身份。');
    }

    writePref('onboarding.user-address', address);
    writePref('persona.nickname', nickname);

    if (kIsWeb) return const OnboardingActionResult.ok();
    final seed = seedRuntimeProfile();
    if (seed.targetPath == null) {
      return const OnboardingActionResult.ok();
    }

    final errors = <String>[];
    final addressResult = writeProfileConfigFieldResult(
      'persona-vars',
      'user-address',
      address,
    );
    if (!addressResult.ok) {
      errors.add(addressResult.error ?? '称呼未保存');
    }

    if (choice.valid && personaClient.packs.isNotEmpty) {
      final previous = personaClient.relation;
      if (previous.id != choice.id ||
          (choice.id == 'custom' && previous.custom != choice.custom)) {
        final result = await personaClient.setRelation(
          personaClient.active.id,
          choice,
        );
        if (!result.ok) errors.add(result.message);
      }
    }
    return errors.isEmpty
        ? const OnboardingActionResult.ok()
        : OnboardingActionResult.failure(errors.join('；'));
  }

  @override
  Future<OnboardingActionResult> saveDetails(OnboardingDetails details) async {
    writePref('onboarding.tone-level', '${details.toneLevel}');
    writePref('onboarding.reply-length', details.replyLength);
    writePref('onboarding.emotion-level', details.emotionLevel);
    writePref('onboarding.split-messages', '${details.splitMessages}');

    var profileReady = false;
    if (!kIsWeb) {
      final seed = seedRuntimeProfile();
      profileReady = seed.targetPath != null;
    }

    final errors = <String>[];
    if (profileReady) {
      final tone = writeProfileConfigFieldResult(
        'persona-vars',
        'tone-level',
        details.toneLevel,
      );
      if (!tone.ok) errors.add(tone.error ?? '人格浓度未保存');
      final rhythm = writePluginConfigFields('ondra-rhythm', {
        'enable': details.splitMessages,
      });
      if (!rhythm.ok) errors.add(rhythm.error ?? '分条回复设置未保存');
    }

    // 这两项已有设置页的真落点，走 SettingsClient 才能同步内核与偏好。
    final replyOk = await settingsClient.set(
      'dialog.replyLength',
      details.replyLength,
    );
    final emotionOk = await settingsClient.set(
      'emotion.expressLevel',
      details.emotionLevel,
    );
    if (profileReady) {
      if (!replyOk) {
        errors.add(settingsClient.errorFor('dialog.replyLength') ?? '回复长度未保存');
      }
      if (!emotionOk) {
        errors.add(
          settingsClient.errorFor('emotion.expressLevel') ?? '情绪表达未保存',
        );
      }
    }
    return errors.isEmpty
        ? const OnboardingActionResult.ok()
        : OnboardingActionResult.failure(errors.join('；'));
  }

  @override
  Future<OnboardingActionResult> selectChannel(String channelId) async {
    final channel = onboardingChannelById(channelId);
    writePref(_channelKey, channel.id);
    if (readPref(_channelKey) != channel.id) {
      return const OnboardingActionResult.failure('通道选择未保存。');
    }
    return const OnboardingActionResult.ok();
  }

  @override
  Future<OnboardingActionResult> saveConnection(
    OnboardingConnection connection,
  ) async {
    writePref('onboarding.model-mode', connection.modelMode);
    writePref(_channelKey, connection.channelId);

    final errors = <String>[];
    var note = '';

    if (connection.modelMode == 'custom') {
      try {
        final source = ModelApiConnection(
          connection.baseUrl,
          connection.modelId,
        );
        await source.save(connection.apiKey);
        writePref('onboarding.api-base', source.baseUrl);
        writePref('onboarding.api-model', source.modelId);
      } on FormatException catch (error) {
        errors.add(error.message);
      } catch (error) {
        errors.add('模型 API 未保存：$error');
      }
    } else if (!kIsWeb) {
      try {
        // 不管旧文件是否还能解析，选「自动来源」都意味着退回随包路由；
        // 直接删除自定义覆盖，避免坏文件把用户卡在这一步。
        ModelApiConnection.useAutomatic();
      } catch (error) {
        errors.add('未能恢复自动模型来源：$error');
      }
    }

    final channel = onboardingChannelById(connection.channelId);
    if (channel.external) {
      final pluginId = channel.pluginId!;
      final spec = pluginConfigCatalog[pluginId];
      if (spec == null) {
        errors.add('没有找到 ${channel.name} 的配置说明。');
      } else if (kIsWeb) {
        errors.add('浏览器预览不能保存 ${channel.name} 通道凭据，请在桌面端完成。');
      } else {
        final seed = seedRuntimeProfile();
        if (seed.targetPath == null) {
          errors.add('本机内核配置尚未就绪，暂时不能保存 ${channel.name} 通道凭据。');
        } else {
          final hasConfig = _hasChannelConfig(spec, connection);
          if (!hasConfig) {
            note = '通道选择已保存；还没有填写 ${channel.name} 凭据，可稍后在设置里补全。';
          } else {
            final result = await _saveChannelConfig(
              pluginId: pluginId,
              spec: spec,
              connection: connection,
            );
            if (!result.ok) {
              errors.add(result.message ?? '${channel.name} 通道未保存');
            } else {
              note = '${channel.name} 通道已保存，重启内核后生效。';
            }
          }
        }
      }
    }

    if (errors.isNotEmpty) {
      return OnboardingActionResult.failure(errors.join('；'));
    }

    final refreshNote = await _refreshKernel();
    if (refreshNote != null) {
      note = note.isEmpty ? refreshNote : '$note；$refreshNote';
    }
    return OnboardingActionResult.ok(note.isEmpty ? null : note);
  }

  bool _hasChannelConfig(
    PluginConfigSpec spec,
    OnboardingConnection connection,
  ) {
    for (final field in spec.fields) {
      if (field.kind == PluginValueKind.secret) {
        if ((connection.channelSecrets[field.key] ?? '').trim().isNotEmpty) {
          return true;
        }
        continue;
      }
      final value = connection.channelValues[field.key];
      if (value != null && value.trim() != '${field.initial}') return true;
    }
    return false;
  }

  Future<OnboardingActionResult> _saveChannelConfig({
    required String pluginId,
    required PluginConfigSpec spec,
    required OnboardingConnection connection,
  }) async {
    final edits = <String, Object?>{};
    final credentials = <String, String>{};
    try {
      for (final field in spec.fields) {
        if (field.kind == PluginValueKind.secret) {
          final secret = (connection.channelSecrets[field.key] ?? '').trim();
          if (secret.isEmpty) continue;
          final random = Random.secure();
          final suffix = List.generate(
            18,
            (_) => random.nextInt(256).toRadixString(16).padLeft(2, '0'),
          ).join().toUpperCase();
          final ref = 'ONDRA_PLUGIN_$suffix';
          credentials[ref] = secret;
          edits[field.key] = ref;
          if (field.key.endsWith('Ref')) {
            edits[field.key.substring(0, field.key.length - 3)] = null;
          }
          continue;
        }
        final raw = connection.channelValues[field.key] ?? '${field.initial}';
        try {
          edits[field.key] = field.parse(raw);
        } on FormatException catch (error) {
          throw FormatException('${field.label}：${error.message}');
        }
      }

      final written = <String>[];
      for (final entry in credentials.entries) {
        final result = await Keychain.write(entry.key, entry.value);
        if (!result.ok) throw FormatException(result.message);
        written.add(entry.key);
      }
      final result = writePluginConfigFields(
        pluginId,
        edits,
        allowInactive: true,
      );
      if (!result.ok) {
        throw FormatException(result.error ?? '通道配置未保存');
      }
      final enabled = await updateProfilePluginEnabled(pluginId, true);
      if (!enabled.ok) {
        return OnboardingActionResult.failure(
          '通道配置已保存，但未能启用：${enabled.error ?? pluginId}',
        );
      }
      return const OnboardingActionResult.ok();
    } catch (error) {
      for (final key in credentials.keys) {
        await Keychain.erase(key);
      }
      return OnboardingActionResult.failure(
        error is FormatException ? error.message : '通道配置未保存：$error',
      );
    }
  }

  Future<String?> _refreshKernel() async {
    if (kIsWeb) return '浏览器预览不会连接内核；桌面端启动后会应用这些设置。';
    if (dataMaintenance.locked ||
        dataMaintenance.pause == null ||
        dataMaintenance.resume == null) {
      return '设置已保存，将在下次重连或重启后生效。';
    }
    try {
      await dataMaintenance.run(() async {}, refresh: true);
      return null;
    } catch (error) {
      return '设置已保存，但内核重连失败：$error';
    }
  }

  @override
  Future<List<OnboardingPermissionInfo>> loadPermissions() async {
    final maintenance = OndraMaintenance(
      dataIsOffline: () => dataMaintenance.offline,
    );
    final raw = await maintenance.permissions();
    final out = <OnboardingPermissionInfo>[];
    for (var i = 0; i < raw.length; i++) {
      final item = raw[i];
      final id = switch (item.name) {
        final n when n.contains('文件') => 'files',
        final n when n.contains('内核') => 'kernel',
        final n when n.contains('屏幕') => 'screen',
        final n when n.contains('通知') => 'notifications',
        final n when n.contains('浏览器') => 'browser',
        _ => 'permission-$i',
      };
      final granted = item.granted;
      final required = id == 'files' || id == 'kernel';
      String? action;
      if (granted != true) {
        if (id == 'screen' && onboardingPermissionSettingsSupported('screen')) {
          action = '打开设置';
        } else if (id == 'notifications' && Notifier.supported) {
          action = '申请';
        } else if (required) {
          action = '重新检查';
        }
      }
      out.add(
        OnboardingPermissionInfo(
          id: id,
          name: item.name,
          detail: item.detail,
          granted: granted,
          requiredPermission: required,
          actionLabel: action,
        ),
      );
    }
    return out;
  }

  @override
  Future<OnboardingActionResult> handlePermission(String id) async {
    switch (id) {
      case 'files':
      case 'kernel':
        return const OnboardingActionResult.ok('已重新检查。');
      case 'screen':
        if (!onboardingPermissionSettingsSupported('screen')) {
          return const OnboardingActionResult.failure(
            '这台系统没有可直接打开的系统设置，请在系统设置里手动开启屏幕录制。',
          );
        }
        final opened = await openOnboardingPermissionSettings('screen');
        return opened
            ? const OnboardingActionResult.ok('已打开系统设置；授权后回到这里重新检查。')
            : const OnboardingActionResult.failure('没能打开系统设置，请手动前往系统权限页面。');
      case 'notifications':
        if (!Notifier.supported) {
          return const OnboardingActionResult.failure('当前平台没有接入系统通知。');
        }
        final shown = await Notifier.tryShow(
          title: '空谷',
          body: '通知权限已就绪，之后会用这里提醒你。',
          sound: false,
        );
        return shown
            ? const OnboardingActionResult.ok('已发送测试通知；如果没有出现，请在系统通知设置里允许空谷。')
            : OnboardingActionResult.failure(
                Notifier.lastError ?? '系统没有接受通知请求。',
              );
      default:
        return const OnboardingActionResult.ok();
    }
  }

  @override
  Future<OnboardingActionResult> complete({
    required bool permissionsAccepted,
  }) async {
    writePref('onboarding.permission-consent', permissionsAccepted ? '1' : '0');
    if (readPref('onboarding.permission-consent') !=
        (permissionsAccepted ? '1' : '0')) {
      return const OnboardingActionResult.failure('权限选择未保存。');
    }
    return const OnboardingActionResult.ok();
  }
}

/// 给界面用的全局默认动作。
OnboardingActions get defaultOnboardingActions =>
    const DefaultOnboardingActions();

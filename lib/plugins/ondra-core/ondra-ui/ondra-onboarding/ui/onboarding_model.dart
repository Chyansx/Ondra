/// 初始引导的数据与动作契约。
///
/// 界面只依赖这里的 [OnboardingActions]；真实实现见 `onboarding_actions.dart`，
/// 测试可以注入一份假实现，不必碰文件系统、钥匙串或内核。
library;

/// 一个可接入的聊天通道。外部通道的凭据字段来自 `ondra-plugins` 的配置目录，
/// 这里只记录展示名与对应的插件 id。
class OnboardingChannel {
  const OnboardingChannel({
    required this.id,
    required this.name,
    required this.description,
    required this.mark,
    this.pluginId,
    this.badge,
  });

  final String id;
  final String name;
  final String description;

  /// 卡片左上角的单字标记。不用设备品牌图标，避免把通道做成商标墙。
  final String mark;

  final String? pluginId;

  /// 例如「推荐」。只有本机通道有。
  final String? badge;

  bool get external => pluginId != null;
}

const List<OnboardingChannel> onboardingChannels = [
  OnboardingChannel(
    id: 'local',
    name: '本机应用',
    description: '在这台设备里直接聊天，不接外部账号',
    mark: '本',
    badge: '推荐',
  ),
  OnboardingChannel(
    id: 'bot-qq',
    name: 'QQ',
    description: '通过 OneBot 接入 QQ 机器人',
    mark: 'Q',
    pluginId: 'bot-qq',
  ),
  OnboardingChannel(
    id: 'bot-wechat-claw',
    name: '微信桥',
    description: '由本机微信桥接服务转发消息',
    mark: '微',
    pluginId: 'bot-wechat-claw',
  ),
  OnboardingChannel(
    id: 'bot-feishu',
    name: '飞书',
    description: '飞书机器人事件订阅',
    mark: '飞',
    pluginId: 'bot-feishu',
  ),
  OnboardingChannel(
    id: 'bot-wecom',
    name: '企业微信',
    description: '企业自建应用与回调',
    mark: '企',
    pluginId: 'bot-wecom',
  ),
  OnboardingChannel(
    id: 'bot-dingtalk',
    name: '钉钉',
    description: '钉钉机器人回调',
    mark: '钉',
    pluginId: 'bot-dingtalk',
  ),
];

OnboardingChannel onboardingChannelById(String id) {
  for (final channel in onboardingChannels) {
    if (channel.id == id) return channel;
  }
  return onboardingChannels.first;
}

/// 引导打开时读到的现有配置。没有配置时全部取默认值。
class OnboardingDefaults {
  const OnboardingDefaults({
    this.personaName = '',
    this.personaTagline = '',
    this.userAddress = '',
    this.nickname = '',
    this.relationId = 'skill',
    this.relationLabel = '遵循 Skill 原设定',
    this.relationCustom = '',
    this.toneLevel = 50,
    this.replyLength = '1',
    this.emotionLevel = 'subtle',
    this.splitMessages = true,
    this.channelId = 'local',
    this.apiBaseUrl = '',
    this.apiModelId = '',
    this.apiKeyConfigured = false,
    this.channelValues = const {},
    this.channelSecretsConfigured = const {},
    this.initialStep = 0,
    this.externalChannelsAvailable = true,
    this.externalChannelsUnavailableReason = '',
  });

  final String personaName;
  final String personaTagline;

  /// 人设怎么称呼用户（`{{user}}`）。
  final String userAddress;

  /// 界面自己的昵称，不影响聊天。
  final String nickname;

  final String relationId;
  final String relationLabel;
  final String relationCustom;

  final int toneLevel;

  /// `0` 简短 / `1` 适中 / `2` 详细。
  final String replyLength;

  /// `subtle` / `open`。
  final String emotionLevel;

  final bool splitMessages;

  final String channelId;

  final String apiBaseUrl;
  final String apiModelId;
  final bool apiKeyConfigured;

  /// 通道非密钥字段的现值，key 是插件配置字段名。
  final Map<String, String> channelValues;

  /// 已写入钥匙串的通道密钥字段名。
  final Set<String> channelSecretsConfigured;

  /// 上次保存到的步骤（0–4）。中途退出后再打开会回到这里。
  final int initialStep;

  /// Web 预览等环境不能保存外部通道凭据，第三步应禁用这些通道。
  final bool externalChannelsAvailable;
  final String externalChannelsUnavailableReason;
}

class OnboardingBasics {
  const OnboardingBasics({
    required this.userAddress,
    required this.nickname,
    required this.relationId,
    required this.relationCustom,
  });

  final String userAddress;
  final String nickname;
  final String relationId;
  final String relationCustom;
}

class OnboardingDetails {
  const OnboardingDetails({
    required this.toneLevel,
    required this.replyLength,
    required this.emotionLevel,
    required this.splitMessages,
  });

  final int toneLevel;
  final String replyLength;
  final String emotionLevel;
  final bool splitMessages;
}

class OnboardingConnection {
  const OnboardingConnection({
    required this.channelId,
    required this.modelMode,
    required this.baseUrl,
    required this.modelId,
    required this.apiKey,
    required this.channelValues,
    required this.channelSecrets,
  });

  final String channelId;

  /// `auto` 或 `custom`。
  final String modelMode;

  final String baseUrl;
  final String modelId;
  final String apiKey;

  final Map<String, String> channelValues;
  final Map<String, String> channelSecrets;
}

class OnboardingPermissionInfo {
  const OnboardingPermissionInfo({
    required this.id,
    required this.name,
    required this.detail,
    required this.granted,
    required this.requiredPermission,
    this.actionLabel,
  });

  final String id;
  final String name;
  final String detail;

  /// true 已授权，false 未授权，null 系统不提供查询接口。
  final bool? granted;

  /// 文件与内核是运行必需，不能靠「稍后再说」绕过。
  final bool requiredPermission;

  /// 需要用户动作时显示的文字，例如「打开设置」「申请」。
  final String? actionLabel;
}

class OnboardingActionResult {
  const OnboardingActionResult.ok([this.message]) : ok = true;
  const OnboardingActionResult.failure(this.message) : ok = false;

  final bool ok;
  final String? message;
}

/// 初始引导要读写的全部外部状态。
abstract class OnboardingActions {
  Future<OnboardingDefaults> loadDefaults();

  Future<OnboardingActionResult> saveBasics(OnboardingBasics basics);

  Future<OnboardingActionResult> saveDetails(OnboardingDetails details);

  Future<OnboardingActionResult> selectChannel(String channelId);

  Future<OnboardingActionResult> saveConnection(
    OnboardingConnection connection,
  );

  Future<List<OnboardingPermissionInfo>> loadPermissions();

  Future<OnboardingActionResult> handlePermission(
    String id, {
    String? actionLabel,
  });

  Future<OnboardingActionResult> complete({required bool permissionsAccepted});
}

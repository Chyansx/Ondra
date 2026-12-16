import '../../ondra-settings/ondra-persona/ui/persona_client.dart';

/// 正在切换时，配置里的目标与正在工作的角色不同，暂不读取任何一方的私有记忆。
String? get currentMemoryPersona =>
    personaClient.pendingPackChange || personaClient.packs.isEmpty
    ? null
    : personaClient.active.id;

/// 记忆星图和分享选择器用同一可见集，排序、计数和截断都在筛选之后。
String activeMemorySql(String personaId) {
  final key = personaId.replaceAll("'", "''");
  return '''
select f.* from v_memory_active f join v_memory_owners o on o.id = f.id
where (o.owner_key = '$key' or (o.owner_key = '@public' and o.scope = 'public'))
''';
}

const memoryViewsSql = '''
select name from sqlite_master where type='view'
and name in ('v_memory_owners', 'v_memory_versions', 'v_memory_sources')
''';

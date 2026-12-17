import 'package:flutter/foundation.dart' show Listenable;

import '../../ondra-chat/ui/chat_client.dart';
import '../../ondra-chat/ui/transport/stdio_transport.dart';
import '../../ondra-settings/ondra-persona/ui/persona_client.dart';

final memoryScopeChanges = Listenable.merge([foregroundChat, personaClient]);

/// During startup and restore the saved preference may name a different role
/// from the one that owns the session. Wait for its binding on desktop.
String? get currentMemoryPersona {
  if (personaClient.pendingPackChange || personaClient.packs.isEmpty) return null;
  final role = chatClient.desktopScope;
  if (role != null) return role.id;
  if (StdioDshTransport.supportsDesktopSessions) return null;
  return personaClient.active.id;
}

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

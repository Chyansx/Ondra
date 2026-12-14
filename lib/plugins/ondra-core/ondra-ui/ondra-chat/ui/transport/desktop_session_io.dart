import 'dart:convert';
import 'dart:io';

import '../chat_history.dart';

/// 续聊位置和气泡历史用同一个角色 ID。主动消息仍读取当前连接的指针。
class DesktopSession {
  DesktopSession(String home)
    : pointer = File('$home/desktop-session'),
      _legacy = true;

  DesktopSession._scoped(String directory, String id)
    : pointer = File('$directory/role-$id/current.txt'),
      _legacy = false;

  final File pointer;
  final bool _legacy;
  String get historyPath => '${pointer.parent.path}/history.jsonl';

  /// 1.0.4 没有标注每条历史的角色。只在首次创建角色目录时认领一次，
  /// 保留旧文件。之后没有指针就开新会话，绝不捞别人的最近会话。
  static DesktopSession forPersona({
    required String home,
    required String workspace,
    required String personaId,
    required String dataRoot,
  }) {
    if (!RegExp(r'^[a-z][a-z0-9_-]{1,63}$').hasMatch(personaId)) {
      throw const FormatException('人设 ID 无效，无法安全恢复会话。');
    }
    // 内核会检查 dsh/sessions 下所有 JSONL。界面历史另存到原有的
    // 备份树 sessions/desktop，自定义 DSH_HOME 同样使用独立目录。
    final standard =
        Directory('$dataRoot/dsh').absolute.uri == Directory(home).absolute.uri;
    final root = Directory(standard ? '$dataRoot/sessions' : home);
    final directory = Directory('${root.path}/desktop');
    final session = DesktopSession._scoped(directory.path, personaId);
    for (final folder in [root, directory, session.pointer.parent]) {
      if (FileSystemEntity.isLinkSync(folder.path)) {
        throw const FileSystemException('会话目录不能是符号链接。');
      }
    }
    if (!directory.existsSync()) {
      root.createSync(recursive: true);
      final staging = root.createTempSync('.desktop-');
      try {
        final target = DesktopSession._scoped(staging.path, personaId);
        final old = DesktopSession(home);
        // 清空数据会移走 sessions，不能再从遗留的旧指针恢复已清空的对话。
        if (Directory('$home/sessions').existsSync()) {
          final previous = old.saved(workspace);
          if (previous != null) target.select(previous);
          final file = File('$dataRoot/chat/history.jsonl');
          if (FileSystemEntity.typeSync(file.path, followLinks: false) ==
              FileSystemEntityType.file) {
            target.pointer.parent.createSync(recursive: true);
            file.copySync(target.historyPath);
          }
        }
        staging.renameSync(directory.path);
      } finally {
        if (staging.existsSync()) staging.deleteSync(recursive: true);
      }
    }
    for (final path in [
      session.pointer.path,
      session.historyPath,
      '${session.pointer.path}.inbox',
    ]) {
      if (FileSystemEntity.isLinkSync(path)) {
        throw const FileSystemException('会话记录不能是符号链接。');
      }
    }
    // 主动联系插件在内核握手前就需要写入自己的 inbox 定位文件。
    session.pointer.parent.createSync(recursive: true);
    return session;
  }

  static final _legacyId = RegExp(r'^ondra-(\d+)-\d+$');

  String? saved(String workspace) {
    if (pointer.existsSync()) {
      final id = pointer.readAsStringSync().trim();
      if (_legacyId.hasMatch(id)) return id;
    }
    if (!_legacy || !Directory(workspace).existsSync()) return null;
    // v1.0.2 created timestamped sessions but never saved the last desktop id.
    // DSH groups session directories by the canonical working directory.
    final cwd = Directory(workspace).resolveSymbolicLinksSync();
    final readable = cwd
        .replaceAll(RegExp(r'[/\\:]+'), '-')
        .codeUnits
        .map((unit) {
          final ch = String.fromCharCode(unit);
          return RegExp(r'^[A-Za-z0-9._-]$').hasMatch(ch)
              ? ch
              : '~${unit.toRadixString(16).toUpperCase().padLeft(4, '0')}';
        })
        .join()
        .replaceFirst(RegExp(r'^-+'), '');
    final name = readable.isEmpty ? 'root' : readable;
    final project = Directory(
      '${pointer.parent.path}/sessions/--${name.length > 251 ? name.substring(0, 251) : name}--',
    );
    if (!project.existsSync()) return null;
    String? latest;
    var stamp = -1;
    for (final entity
        in project.listSync(followLinks: false).whereType<Directory>()) {
      final id = entity.uri.pathSegments.where((s) => s.isNotEmpty).last;
      final match = _legacyId.firstMatch(id);
      if (match == null) continue;
      final at = int.tryParse(match[1]!) ?? -1;
      if (at > stamp &&
          entity
              .listSync(followLinks: false)
              .whereType<File>()
              .any(
                (f) =>
                    RegExp(r'^session(?:\.v\d+)?\.jsonl(?:\.zstd)?$')
                        .hasMatch(f.uri.pathSegments.last),
              )) {
        stamp = at;
        latest = id;
      }
    }
    return latest;
  }

  void select(String id) {
    pointer.parent.createSync(recursive: true);
    final temp = File('${pointer.path}.$pid.tmp');
    temp.writeAsStringSync(id, flush: true);
    temp.renameSync(pointer.path);
  }

  Iterable<ChatHistoryRecord> replay(String id) sync* {
    final locator = File('${pointer.path}.inbox');
    if (!locator.existsSync()) return;
    final file = File(locator.readAsStringSync().trim());
    if (!file.existsSync()) return;
    final contents = file.readAsStringSync();
    if (contents.trim().isEmpty) return;
    final state = jsonDecode(contents);
    if (state is! Map || state['outbox'] is! List) return;
    for (final entry in state['outbox'] as List) {
      if (entry is! Map ||
          entry['conversationId'] != id ||
          entry['desktopSegments'] is! List) {
        continue;
      }
      final record = delivery(entry, entry['desktopSegments']);
      if (record != null) yield record;
    }
  }

  static ChatHistoryRecord? delivery(Map data, Object? parts) {
    final id = data['id'];
    final text = data['text'];
    final at = data['at'];
    final sessionId = data['conversationId'];
    if (id is! String ||
        id.isEmpty ||
        sessionId is! String ||
        sessionId.isEmpty ||
        text is! String ||
        text.trim().isEmpty ||
        at is! int) {
      return null;
    }
    final segments = parts is List
        ? parts.whereType<String>().where((s) => s.isNotEmpty).toList()
        : null;
    return ChatHistoryRecord(
      role: 'assistant',
      text: text,
      at: at,
      deliveryId: id,
      sessionId: sessionId,
      segments: segments == null || segments.isEmpty ? [text] : segments,
    );
  }
}

import 'package:flutter/widgets.dart';

import '../../ondra-settings/ondra-persona/ui/persona_client.dart';
import './chat_client.dart';
import './relationship_reading.dart';

/// 聊天栏和设置页都只看当前角色。换角色期间清掉上一份读数，
/// 回复完成或重连后才重新读，避免每个流式片段都查询数据库。
class RelationshipBuilder extends StatefulWidget {
  const RelationshipBuilder({super.key, required this.builder});

  final Widget Function(BuildContext, RelationshipReading?, bool loaded)
  builder;

  @override
  State<RelationshipBuilder> createState() => _RelationshipBuilderState();
}

class _RelationshipBuilderState extends State<RelationshipBuilder> {
  RelationshipReading? _reading;
  bool _loaded = false;
  bool _busy = chatClient.busy;
  bool _connected = chatClient.connected;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    personaClient.addListener(_onPersonaChanged);
    chatClient.addListener(_onChatChanged);
    _load();
  }

  @override
  void dispose() {
    personaClient.removeListener(_onPersonaChanged);
    chatClient.removeListener(_onChatChanged);
    super.dispose();
  }

  void _onChatChanged() {
    final completed = _busy && !chatClient.busy;
    final connected = !_connected && chatClient.connected;
    _busy = chatClient.busy;
    _connected = chatClient.connected;
    if (completed || connected) _load();
  }

  void _onPersonaChanged() {
    setState(() {
      _reading = null;
      _loaded = false;
    });
    _load();
  }

  Future<void> _load() async {
    final request = ++_request;
    RelationshipReading? reading;
    try {
      reading = await relationshipLoader();
    } catch (_) {
      // 读数不可用时保持聊天可用。
    }
    if (!mounted || request != _request) return;
    setState(() {
      _reading = reading;
      _loaded = true;
    });
  }

  @override
  Widget build(BuildContext context) =>
      widget.builder(context, _reading, _loaded);
}

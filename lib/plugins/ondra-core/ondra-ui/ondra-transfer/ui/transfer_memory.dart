part of 'transfer_engine_io.dart';

// 旧库和旧文件没有归属字段，保留空值给内核的统一迁移处理。
// 只有用户有意接收的精选正文或手写条目绑定到当前角色。
Map<String, Object?>? _manualOrigin(String? owner) => owner == null
    ? null
    : {'owner_key': owner, 'scope': 'owner', 'scope_group': '', 'by': 'user'};

const _originColumns = [
  'owner_key',
  'scope',
  'scope_group',
  'by',
  'happened_at',
  'trust_score',
  'conflict_flag',
  'prior_texts',
  'source_claims',
];

Map<String, Object?> _exportOrigin(
  Map<String, Object?> row,
  List<Map<String, Object?>> versions,
  Map<String, Object?>? assignment,
) => {
  for (final key in [..._originColumns, 'status', 'kind']) key: row[key],
  'versions': versions,
  'assignment': ?assignment,
};

Map<String, Object?> _validatedOrigin(Object? value) {
  if (value is! Map) throw const FormatException('记忆归属数据不完整');
  final origin = value.cast<String, Object?>();
  final owner = origin['owner_key'];
  final scope = origin['scope'];
  if (!const {'public', 'private', 'owner', 'group'}.contains(scope) ||
      (owner != null &&
          (owner is! String ||
              owner.isEmpty ||
              (owner.startsWith('@') &&
                  !const {
                    '@public',
                    '@unclaimed',
                    '@local',
                  }.contains(owner)))) ||
      (owner != null && (scope == 'public') != (owner == '@public'))) {
    throw const FormatException('记忆归属与公开范围不一致');
  }
  final versions = origin['versions'];
  if (versions is! List || versions.any((v) => v is! Map)) {
    throw const FormatException('记忆版本记录不完整');
  }
  return origin;
}

/// 列名只取程序内的固定集合，导入文件只提供参数值。
Map<String, String> _originFields(Map<String, Object?>? origin) {
  if (origin == null) return {};
  return {
    for (final key in _originColumns)
      if (origin[key] != null) key: _q(_text(origin[key])),
  };
}

String _nullable(Object? value) => value == null ? 'null' : _q(_text(value));

void _appendVersions(StringBuffer b, TransferFact fact) {
  final versions = fact.origin?['versions'];
  if (versions is! List || versions.isEmpty) return;
  for (var i = 0; i < versions.length; i++) {
    final v = versions[i] as Map;
    final last = i == versions.length - 1;
    if (v['fact_id'] != fact.id ||
        _int(v['version']) != i + 1 ||
        (last
            ? v['superseded_by'] != null || _text(v['text']).trim() != fact.text
            : _int(v['superseded_by']) != i + 2) ||
        _text(v['id']).isEmpty ||
        _text(v['text']).isEmpty) {
      throw const FormatException('记忆内容与修改记录不一致');
    }
    final fields = [
      _q(_text(v['id'])),
      _q(fact.id),
      '${i + 1}',
      _q(_text(v['op'])),
      _q(_text(v['text'])),
      _nullable(v['summary']),
      _nullable(v['tags']),
      _nullable(v['evidence']),
      _nullable(v['source_raw_id']),
      _nullable(v['reason']),
      _q(_text(v['by'])),
      '${_int(v['replaced_at'])}',
      last ? 'null' : '${i + 2}',
    ];
    // 事实可能被目标库的规则忽略，不能留下孤立的修改记录。
    b.writeln(
      'insert into v_restore_memory_version '
      '(id, fact_id, version, op, text, summary, tags, evidence, source_raw_id, '
      'reason, by, replaced_at, superseded_by) select ${fields.join(", ")} '
      'where exists (select 1 from v_fact_all where id=${_q(fact.id)});',
    );
  }
}

/// 与原文、修改历史一起恢复。池是否合法及核心池容量由目标库中的记忆池插件校验。
void _appendPoolAssignment(StringBuffer b, TransferFact fact) {
  final entry = fact.origin?['assignment'];
  if (entry == null) return;
  if (entry is! Map ||
      entry['fact_id'] != fact.id ||
      entry['pool'] is! String ||
      entry['assigned_at'] is! int ||
      entry['source'] is! String ||
      entry['unclassified'] is! int) {
    throw const FormatException('分池信息和记忆不一致');
  }
  final values = [
    _q(fact.id),
    _q(entry['pool'] as String),
    '${entry['assigned_at']}',
    _q(entry['source'] as String),
    '${entry['unclassified']}',
    _nullable(entry['matched_label']),
    _q(_text(entry['note'])),
  ];
  b.writeln(
    'insert into v_restore_memory_pool '
    '(fact_id, pool, assigned_at, source, unclassified, matched_label, note) '
    'select ${values.join(", ")} where exists '
    '(select 1 from v_fact_all where id=${_q(fact.id)});',
  );
}

/// 同号同文也可能是两个角色说的同一句话。把对话时间、说话方和角色元数据一起比较。
/// 再次导入相同文件时沿用第一次映射好的编号。
List<Map<String, Object?>> _remapRawTexts({
  required List<Map<String, Object?>> incoming,
  required List<Map<String, Object?>> local,
  required Map<String, String> mapping,
}) {
  String signature(Map<String, Object?> raw) => jsonEncode([
    raw['text'],
    raw['role'],
    raw['turnId'],
    raw['createdAt'],
    raw['meta'],
  ]);
  final used = {for (final r in local) _text(r['id']): signature(r)};
  final out = <Map<String, Object?>>[];
  for (final raw in incoming) {
    final id = _text(raw['id']);
    if (id.isEmpty || mapping.containsKey(id)) {
      throw const FormatException('原话编号缺失或重复');
    }
    final signatureKey = signature(raw);
    var mapped = id;
    if (used.containsKey(id) && used[id] != signatureKey) {
      final prefix = '$id-import-${_factId(signatureKey).substring(2)}';
      mapped = prefix;
      var suffix = 1;
      while (used.containsKey(mapped) && used[mapped] != signatureKey) {
        mapped = '$prefix-${++suffix}';
      }
    }
    mapping[id] = mapped;
    used[mapped] = signatureKey;
    out.add({...raw, 'id': mapped});
  }
  return out;
}

String _remapEvidence(String evidence, Map<String, String> ids) {
  if (evidence.isEmpty) return evidence;
  Object? decoded;
  try {
    decoded = jsonDecode(evidence);
  } on FormatException {
    // 一些老文件只有文字备注。
    return evidence;
  }
  if (decoded is! List) return evidence;
  var changed = false;
  for (final item in decoded.whereType<Map>()) {
    final mapped = ids[item['rawId']];
    if (mapped == null || mapped == item['rawId']) continue;
    item['rawId'] = mapped;
    changed = true;
  }
  return changed ? jsonEncode(decoded) : evidence;
}

Map<String, Object?>? _remapOrigin(
  Map<String, Object?>? origin,
  Map<String, String> ids,
) {
  if (origin == null || origin['versions'] == null) return origin;
  return {
    ...origin,
    'versions': [
      for (final v in (origin['versions'] as List).cast<Map>())
        {
          ...v,
          'source_raw_id': ids[v['source_raw_id']] ?? v['source_raw_id'],
          if (v['evidence'] != null)
            'evidence': _remapEvidence(_text(v['evidence']), ids),
        },
    ],
  };
}

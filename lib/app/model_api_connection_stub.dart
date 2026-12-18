class ModelApiConnection {
  const ModelApiConnection(this.baseUrl, this.modelId);
  final String baseUrl;
  final String modelId;

  String get credentialRef => '';

  static ModelApiConnection? load([String? dshHome]) => null;
  static void useAutomatic([String? dshHome]) =>
      throw UnsupportedError('需要桌面端');
  Future<void> save(String key, {String? dshHome}) async =>
      throw UnsupportedError('需要桌面端');
}

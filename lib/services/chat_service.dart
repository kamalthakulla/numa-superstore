import 'package:http/http.dart' as http;

import 'store_api.dart';

class ChatService {
  ChatService({http.Client? client}) : _api = StoreApi(client: client);
  final StoreApi _api;
  static String get baseUrl => StoreApi.baseUrl;
  Future<String> send(String message) async {
    final result = await _api.request('/api/chat', body: {'message': message});
    final reply = result['reply'];
    if (reply is! String || reply.trim().isEmpty) {
      throw Exception('The assistant returned an empty reply.');
    }
    return result['mode'] == 'fixture'
        ? '[TEST MODE - not real AI] $reply'
        : reply;
  }

  void close() => _api.close();
}

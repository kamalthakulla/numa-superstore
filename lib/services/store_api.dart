import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

class StoreApi {
  StoreApi({http.Client? client}) : _client = client ?? http.Client();
  final http.Client _client;
  static String? token;
  static int _benchmarkSequence = 0;
  static String get baseUrl {
    const configured = String.fromEnvironment('API_BASE_URL');
    if (configured.isNotEmpty) {
      return configured.replaceFirst(RegExp(r'/$'), '');
    }
    return !kIsWeb && defaultTargetPlatform == TargetPlatform.android
        ? 'http://10.0.2.2:3000'
        : 'http://localhost:3000';
  }

  Future<Map<String, dynamic>> request(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final watch = Stopwatch()..start();
    int? metricStatus;
    dynamic metricPayload;
    var metricSuccess = false;
    final headers = {
      'Content-Type': 'application/json',
      if (token != null) 'Authorization': 'Bearer $token',
    };
    try {
      final uri = Uri.parse('$baseUrl$path');
      final response =
          await (body == null
                  ? _client.get(uri, headers: headers)
                  : _client.post(uri, headers: headers, body: jsonEncode(body)))
              .timeout(const Duration(seconds: 55));
      metricStatus = response.statusCode;
      final dynamic result;
      try {
        result = jsonDecode(response.body);
        metricPayload = result;
      } on FormatException {
        throw Exception(
          'Unexpected server response. Check the backend address.',
        );
      }
      if (result is! Map<String, dynamic>) {
        throw Exception('Unexpected server response.');
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        throw Exception(
          result['error'] is String ? result['error'] : 'The request failed.',
        );
      }
      metricSuccess = true;
      return result;
    } on TimeoutException {
      throw Exception('The server took too long. Please try again.');
    } on http.ClientException {
      throw Exception(
        'Cannot reach the backend. Check the server and connection.',
      );
    } finally {
      if (path == '/api/chat') {
        debugPrint(
          'NUMA_BENCH ${jsonEncode({'framework': 'flutter', 'completedAtEpochMs': DateTime.now().millisecondsSinceEpoch, 'requestId': ++_benchmarkSequence, 'elapsedMs': watch.elapsedMicroseconds / 1000, 'httpStatus': metricStatus, 'success': metricSuccess, 'mode': metricPayload is Map ? metricPayload['mode'] : null, 'serverDurationMs': metricPayload is Map ? metricPayload['serverDurationMs'] : null})}',
        );
      }
    }
  }

  Future<void> login(String email, String password) async {
    final result = await request(
      '/api/auth/login',
      body: {'email': email, 'password': password},
    );
    token = result['token'] as String;
  }

  Future<void> register(String name, String email, String password) async {
    final result = await request(
      '/api/auth/register',
      body: {'name': name, 'email': email, 'password': password},
    );
    token = result['token'] as String;
  }

  Future<void> logout() async {
    await request('/api/auth/logout', body: {});
    token = null;
  }

  void close() => _client.close();
}

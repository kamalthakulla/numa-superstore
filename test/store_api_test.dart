import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:numa_superstore/services/store_api.dart';

void main() {
  tearDown(() => StoreApi.token = null);
  test('Login stores a session and logout sends and clears it', () async {
    final api = StoreApi(
      client: MockClient((request) async {
        if (request.url.path == '/api/auth/login') {
          expect(jsonDecode(request.body), {
            'email': 'student@example.com',
            'password': 'test-password',
          });
          return http.Response('{"token":"session-token"}', 200);
        }
        expect(request.headers['Authorization'], 'Bearer session-token');
        return http.Response('{"success":true}', 200);
      }),
    );
    addTearDown(api.close);
    await api.login('student@example.com', 'test-password');
    expect(StoreApi.token, 'session-token');
    await api.logout();
    expect(StoreApi.token, isNull);
  });
  test('Invalid credentials never create a session', () async {
    final api = StoreApi(
      client: MockClient(
        (_) async =>
            http.Response('{"error":"Email or password is incorrect"}', 401),
      ),
    );
    addTearDown(api.close);
    await expectLater(api.login('a', 'b'), throwsException);
    expect(StoreApi.token, isNull);
  });
}

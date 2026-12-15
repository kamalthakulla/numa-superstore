import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:numa_superstore/services/chat_service.dart';

void main() {
  test('Sends the backend contract and reads a reply', () async {
    final service = ChatService(
      client: MockClient((request) async {
        expect(request.method, 'POST');
        expect(request.url.path, '/api/chat');
        expect(jsonDecode(request.body), {'message': 'Hello'});
        return http.Response('{"reply":"Welcome"}', 200);
      }),
    );
    addTearDown(service.close);
    expect(await service.send('Hello'), 'Welcome');
  });
  test('Reports server validation failures', () async {
    final service = ChatService(
      client: MockClient(
        (_) async => http.Response('{"error":"Please enter a message"}', 400),
      ),
    );
    addTearDown(service.close);
    await expectLater(
      service.send(''),
      throwsA(
        predicate((e) => e.toString().contains('Please enter a message')),
      ),
    );
  });
}

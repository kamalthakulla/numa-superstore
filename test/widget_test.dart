import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:numa_superstore/main.dart';
import 'package:numa_superstore/screens/register_page.dart';

void main() {
  testWidgets('Login blocks empty fields', (tester) async {
    await tester.pumpWidget(const NumaSuperstore());
    await tester.tap(find.widgetWithText(ElevatedButton, 'Login'));
    await tester.pumpAndSettle();
    expect(find.text('Please enter your email and password'), findsOneWidget);
  });
  testWidgets('Registration blocks empty fields', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: RegisterPage()));
    await tester.ensureVisible(find.widgetWithText(ElevatedButton, 'Create Account'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(ElevatedButton, 'Create Account'));
    await tester.pumpAndSettle();
    expect(find.text('Please fill in all fields'), findsOneWidget);
  });
}

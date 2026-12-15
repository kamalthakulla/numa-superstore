import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:numa_superstore/screens/product_details_page.dart';
import 'package:numa_superstore/widgets/product_photo.dart';

void main() {
  testWidgets(
    'Long model names and full specifications remain usable on a phone',
    (tester) async {
      tester.view.physicalSize = const Size(400, 800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final products =
          jsonDecode(File('backend/catalogue.json').readAsStringSync()) as List;
      final product = Map<String, dynamic>.from(products[1] as Map);
      ProductPhoto.images[product['name']] = product['imageKey'];
      await tester.pumpWidget(
        MaterialApp(
          home: ProductDetailsPage(
            name: product['name'],
            price: 699.99,
            category: 'Electronics',
            productIcon: Icons.laptop,
            details: product,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.text('ASUS Vivobook 15 X1504VA'), findsOneWidget);
      expect(find.text('SKU: NUMA-LAPTOP-002'), findsOneWidget);
      expect(
        find.widgetWithText(ElevatedButton, 'Add to Cart'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('Specifications'));
      await tester.pumpAndSettle();
      expect(tester.takeException(), isNull);
      await tester.ensureVisible(find.text('About this listing'));
      await tester.pumpAndSettle();
      expect(
        find.widgetWithText(ElevatedButton, 'Add to Cart'),
        findsOneWidget,
      );
      expect(tester.takeException(), isNull);
    },
  );
}

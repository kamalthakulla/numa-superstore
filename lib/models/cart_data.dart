import 'package:flutter/material.dart';

import '../services/store_api.dart';
import '../widgets/product_photo.dart';

class CartData {
  static final List<Map<String, dynamic>> items = [];
  static int revision = 0;
  static bool saving = false;
  static final ids = <String, int>{
    'Smartphone': 1,
    'Laptop': 2,
    'T-Shirt': 3,
    'Headphones': 4,
    'Coffee Maker': 5,
    'Chair': 6,
  };

  static Future<void> load() async {
    final api = StoreApi();
    try {
      final result = await api.request('/api/cart');
      final catalogue = await api.request('/api/products');
      final products = (catalogue['products'] as List)
          .cast<Map<String, dynamic>>();
      for (final product in products) {
        ids[product['name'] as String] = product['id'] as int;
        ProductPhoto.images[product['name'] as String] =
            product['imageKey'] as String;
      }
      final cart = result['cart'] as Map<String, dynamic>;
      final loaded = (cart['items'] as List).map((item) {
        final product = products.firstWhere(
          (p) => p['id'] == item['productId'],
        );
        return <String, dynamic>{
          'id': product['id'],
          'variant': product['variant'],
          'name': product['name'],
          'price': (product['price'] as num).toDouble(),
          'quantity': item['quantity'],
          'icon': Icons.shopping_bag,
        };
      }).toList();
      items
        ..clear()
        ..addAll(loaded);
      revision = cart['revision'] as int;
    } finally {
      api.close();
    }
  }

  static Future<void> save(List<Map<String, dynamic>> next) async {
    if (saving) throw Exception('Please wait for the cart to finish saving.');
    saving = true;
    final api = StoreApi();
    try {
      final result = await api.request(
        '/api/cart',
        body: {
          'revision': revision,
          'items': next
              .map(
                (item) => {
                  'productId': item['id'] ?? ids[item['name']],
                  'quantity': item['quantity'],
                },
              )
              .toList(),
        },
      );
      revision = (result['cart'] as Map)['revision'] as int;
      items
        ..clear()
        ..addAll(next);
    } catch (error) {
      try {
        await load();
      } catch (_) {}
      rethrow;
    } finally {
      saving = false;
      api.close();
    }
  }

  static Future<void> addProduct({
    required String name,
    required double price,
    required IconData icon,
    String? variant,
  }) async {
    final next = items.map((item) => Map<String, dynamic>.from(item)).toList();
    final index = next.indexWhere((item) => item['name'] == name);
    if (index < 0) {
      next.add({
        'id': ids[name],
        'variant': variant,
        'name': name,
        'price': price,
        'quantity': 1,
        'icon': icon,
      });
    } else {
      next[index]['quantity'] = (next[index]['quantity'] as int) + 1;
    }
    await save(next);
  }

  static Future<void> removeProduct(int index) async {
    final next = items.map((item) => Map<String, dynamic>.from(item)).toList();
    next.removeAt(index);
    await save(next);
  }

  static double get totalPrice => items.fold(
    0,
    (sum, item) => sum + (item['price'] as double) * (item['quantity'] as int),
  );
}

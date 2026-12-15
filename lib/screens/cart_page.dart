import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../widgets/product_photo.dart';
import '../models/cart_data.dart';
import '../services/store_api.dart';
import 'orders_page.dart';

class CartPage extends StatefulWidget {
  const CartPage({super.key});
  @override
  State<CartPage> createState() => _CartPageState();
}

class _CartPageState extends State<CartPage> {
  bool busy = true;
  bool cardEnabled = false;
  String cardMode = 'unconfigured';
  String? error;
  String? checkoutId;
  String? checkoutCart;

  @override
  void initState() {
    super.initState();
    refresh();
  }

  Future<void> run(Future<void> Function() action) async {
    setState(() {
      busy = true;
      error = null;
    });
    try {
      await action();
    } catch (e) {
      if (mounted) {
        setState(() => error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> refresh() => run(() async {
    await CartData.load();
    final api = StoreApi();
    try {
      final config = await api.request('/api/payments/config');
      cardEnabled = config['enabled'] == true;
      cardMode = config['mode'] as String;
    } finally {
      api.close();
    }
  });

  Future<void> change(int index, int? quantity) => run(() async {
    final next = CartData.items
        .map((item) => Map<String, dynamic>.from(item))
        .toList();
    if (quantity == null || quantity < 1) {
      next.removeAt(index);
    } else {
      next[index]['quantity'] = quantity;
    }
    await CartData.save(next);
  });

  Future<void> checkout(bool card) async {
    if (busy || CartData.items.isEmpty) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(card ? 'Pay by card' : 'Confirm collection order'),
        content: Text(
          card
              ? (cardMode == 'test'
                    ? 'Stripe test checkout. No real payment will be taken.'
                    : 'Continue to secure Stripe checkout. Collect your order from the store.')
              : 'Payment is due on collection.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: Text(card ? 'Continue' : 'Place order'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    await run(() async {
      final items = CartData.items
          .map(
            (item) => {
              'productId': CartData.ids[item['name']],
              'quantity': item['quantity'],
            },
          )
          .toList();
      final signature = jsonEncode([card, items, CartData.revision]);
      if (signature != checkoutCart) {
        checkoutId = null;
        checkoutCart = signature;
      }
      checkoutId ??= 'order-${DateTime.now().microsecondsSinceEpoch}';
      final api = StoreApi();
      try {
        final result = await api.request(
          card ? '/api/payments/checkout' : '/api/orders',
          body: {
            'requestId': checkoutId,
            'items': items,
            'revision': CartData.revision,
          },
        );
        if (card) {
          final url = Uri.parse(result['url'] as String);
          if (url.scheme != 'https' || url.host != 'checkout.stripe.com') {
            throw Exception('Invalid checkout address');
          }
          if (!await launchUrl(url, mode: LaunchMode.externalApplication)) {
            throw Exception(
              'Unable to open secure checkout. Resume from My orders.',
            );
          }
          if (mounted) {
            await Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const OrdersPage()),
            );
          }
        } else {
          checkoutId = null;
          await CartData.load();
          final order = result['order'] as Map;
          if (mounted) {
            await showDialog<void>(
              context: context,
              builder: (context) => AlertDialog(
                title: const Text('Order confirmed'),
                content: Text(
                  'Order #${order['id']}\nTotal £${(order['total'] as num).toStringAsFixed(2)}\nPay on collection',
                ),
                actions: [
                  TextButton(
                    onPressed: () => Navigator.pop(context),
                    child: const Text('OK'),
                  ),
                ],
              ),
            );
          }
        }
        await CartData.load();
      } finally {
        api.close();
      }
    });
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('My Shopping Cart'),
      actions: [
        IconButton(
          tooltip: 'Reload cart',
          onPressed: busy ? null : refresh,
          icon: const Icon(Icons.refresh),
        ),
        IconButton(
          tooltip: 'My orders',
          onPressed: busy
              ? null
              : () async {
                  await Navigator.push(
                    context,
                    MaterialPageRoute(builder: (_) => const OrdersPage()),
                  );
                  if (mounted) await refresh();
                },
          icon: const Icon(Icons.receipt_long),
        ),
      ],
    ),
    body: Column(
      children: [
        if (busy) const LinearProgressIndicator(),
        if (error != null)
          Padding(
            padding: const EdgeInsets.all(12),
            child: Text(error!, style: const TextStyle(color: Colors.red)),
          ),
        Expanded(
          child: CartData.items.isEmpty
              ? const Center(child: Text('Your cart is empty'))
              : ListView.builder(
                  itemCount: CartData.items.length,
                  itemBuilder: (context, index) {
                    final item = CartData.items[index];
                    final quantity = item['quantity'] as int;
                    return Card(
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Row(
                          children: [
                            ProductPhoto(
                              name: item['name'],
                              height: 60,
                              width: 60,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(item['name']),
                                  if (item['variant'] != null)
                                    Text(
                                      item['variant'],
                                      style: const TextStyle(fontSize: 12),
                                    ),
                                  Text(
                                    '£${(item['price'] as num).toStringAsFixed(2)}',
                                  ),
                                  Row(
                                    children: [
                                      IconButton(
                                        onPressed: busy
                                            ? null
                                            : () => change(index, quantity - 1),
                                        icon: const Icon(
                                          Icons.remove_circle_outline,
                                        ),
                                      ),
                                      Text('$quantity'),
                                      IconButton(
                                        onPressed: busy || quantity >= 999
                                            ? null
                                            : () => change(index, quantity + 1),
                                        icon: const Icon(
                                          Icons.add_circle_outline,
                                        ),
                                      ),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                            IconButton(
                              onPressed: busy
                                  ? null
                                  : () => change(index, null),
                              icon: const Icon(Icons.delete),
                            ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
        if (CartData.items.isNotEmpty)
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Total: £${CartData.totalPrice.toStringAsFixed(2)}',
                    style: const TextStyle(fontSize: 23),
                  ),
                  ElevatedButton(
                    onPressed: busy || !cardEnabled
                        ? null
                        : () => checkout(true),
                    child: Text(
                      cardMode == 'test' ? 'Pay by card (test)' : 'Pay by card',
                    ),
                  ),
                  if (!cardEnabled)
                    const Text(
                      'Card payments are not set up yet. Payment on collection is available.',
                    ),
                  OutlinedButton(
                    onPressed: busy ? null : () => checkout(false),
                    child: const Text('Proceed to Checkout'),
                  ),
                ],
              ),
            ),
          ),
      ],
    ),
  );
}

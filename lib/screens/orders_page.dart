import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../services/store_api.dart';

class OrdersPage extends StatefulWidget {
  const OrdersPage({super.key});
  @override
  State<OrdersPage> createState() => _OrdersPageState();
}

class _OrdersPageState extends State<OrdersPage> {
  List<dynamic> orders = [];
  bool busy = true;
  String? error;
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load([int? id]) async {
    setState(() {
      busy = true;
      error = null;
    });
    final api = StoreApi();
    try {
      if (id != null) await api.request('/api/payments/$id/refresh', body: {});
      final result = await api.request('/api/orders');
      if (mounted) setState(() => orders = result['orders'] as List);
    } catch (e) {
      if (mounted) {
        setState(() => error = e.toString().replaceFirst('Exception: ', ''));
      }
    } finally {
      api.close();
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> resume(String address) async {
    try {
      final url = Uri.parse(address);
      if (url.scheme != 'https' || url.host != 'checkout.stripe.com') {
        throw Exception('Invalid checkout address');
      }
      if (!await launchUrl(url, mode: LaunchMode.externalApplication)) {
        throw Exception('Unable to open checkout');
      }
    } catch (e) {
      if (mounted) setState(() => error = e.toString());
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('My orders'),
      actions: [
        IconButton(
          onPressed: busy ? null : () => load(),
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: Column(
      children: [
        if (busy) const LinearProgressIndicator(),
        if (error != null)
          Padding(padding: const EdgeInsets.all(12), child: Text(error!)),
        Expanded(
          child: orders.isEmpty
              ? const Center(child: Text('No orders yet'))
              : ListView(
                  children: orders
                      .map(
                        (order) => Card(
                          child: Padding(
                            padding: const EdgeInsets.all(16),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  'Order #${order['id']} · £${(order['total'] as num).toStringAsFixed(2)}',
                                  style: const TextStyle(fontSize: 20),
                                ),
                                Text(
                                  '${order['status']} · ${order['payment']}',
                                ),
                                Text(order['createdAt']),
                                ...(order['items'] as List).map(
                                  (item) => Text(
                                    '${item['name']} x ${item['quantity']}${item['variant'] != null ? ' (${item['variant']})' : ''}',
                                  ),
                                ),
                                if (order['paymentMethod'] == 'card' &&
                                    order['status'] == 'pending') ...[
                                  TextButton(
                                    onPressed: busy
                                        ? null
                                        : () => load(order['id'] as int),
                                    child: const Text('Check payment'),
                                  ),
                                  if (order['checkoutUrl'] != null)
                                    TextButton(
                                      onPressed: busy
                                          ? null
                                          : () => resume(order['checkoutUrl']),
                                      child: const Text(
                                        'Resume secure checkout',
                                      ),
                                    ),
                                ],
                              ],
                            ),
                          ),
                        ),
                      )
                      .toList(),
                ),
        ),
      ],
    ),
  );
}

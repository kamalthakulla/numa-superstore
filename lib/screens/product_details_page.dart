import 'package:flutter/material.dart';

import '../widgets/product_photo.dart';
import '../models/cart_data.dart';

class ProductDetailsPage extends StatelessWidget {
  final String name;
  final double price;
  final String category;
  final IconData productIcon;
  final Map<String, dynamic> details;

  const ProductDetailsPage({
    super.key,
    required this.name,
    required this.price,
    required this.category,
    required this.productIcon,
    this.details = const {},
  });

  Future<void> add(BuildContext context) async {
    try {
      await CartData.addProduct(name: name, price: price, icon: productIcon, variant: details['variant'] as String?);
      if (context.mounted) {
        ScaffoldMessenger.of(context)
            .showSnackBar(SnackBar(content: Text('$name added to cart')));
      }
    } catch (error) {
      if (context.mounted) {
        ScaffoldMessenger.of(context).showSnackBar(
          SnackBar(
            content: Text(error.toString().replaceFirst('Exception: ', '')),
          ),
        );
      }
    }
  }

  Widget section(String title, String value) => Padding(
    padding: const EdgeInsets.only(top: 22),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: const TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
        ),
        const SizedBox(height: 8),
        Text(value, style: const TextStyle(fontSize: 16, height: 1.45)),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final specifications = Map<String, dynamic>.from(
      details['specifications'] as Map? ?? {},
    );
    final features = (details['features'] as List? ?? [])
        .map((value) => '- $value')
        .join('\n');
    return Scaffold(
      appBar: AppBar(
        title: const Text('Product Details'),
        backgroundColor: Colors.blue,
        foregroundColor: Colors.white,
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(12),
          child: ElevatedButton.icon(
            onPressed: () => add(context),
            icon: const Icon(Icons.shopping_cart),
            label: const Text('Add to Cart'),
            style: ElevatedButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
          ),
        ),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ProductPhoto(name: name, height: 190, width: double.infinity),
            const SizedBox(height: 20),
            Text(
              name,
              style: const TextStyle(fontSize: 25, fontWeight: FontWeight.bold),
            ),
            const SizedBox(height: 8),
            Text(
              details['variant']?.toString() ?? '',
              style: const TextStyle(fontSize: 16),
            ),
            const SizedBox(height: 12),
            Text(
              '\u00a3${price.toStringAsFixed(2)}',
              style: const TextStyle(
                fontSize: 24,
                color: Colors.green,
                fontWeight: FontWeight.bold,
              ),
            ),
            const SizedBox(height: 8),
            Text('Category: $category'),
            Text('Brand: ${details['brand'] ?? ''}'),
            Text('Model: ${details['model'] ?? ''}'),
            Text('SKU: ${details['sku'] ?? ''}'),
            section(
              'Product description',
              details['description']?.toString() ?? 'Details are unavailable.',
            ),
            if (specifications.isNotEmpty) ...[
              const SizedBox(height: 22),
              const Text(
                'Specifications',
                style: TextStyle(fontSize: 19, fontWeight: FontWeight.bold),
              ),
              ...specifications.entries.map(
                (entry) => Padding(
                  padding: const EdgeInsets.symmetric(vertical: 7),
                  child: Text.rich(
                    TextSpan(
                      children: [
                        TextSpan(
                          text: '${entry.key}: ',
                          style: const TextStyle(fontWeight: FontWeight.bold),
                        ),
                        TextSpan(text: entry.value.toString()),
                      ],
                    ),
                    style: const TextStyle(fontSize: 16, height: 1.4),
                  ),
                ),
              ),
            ],
            if (features.isNotEmpty) section('Key features', features),
            section('Care and use', details['care']?.toString() ?? ''),
            section('Box contents', details['boxContents']?.toString() ?? ''),
            section(
              'About this listing',
              [
                    'priceNote',
                    'imageNote',
                    'availability',
                    'warranty',
                    'fulfilment',
                  ]
                  .map((key) => details[key]?.toString() ?? '')
                  .where((value) => value.isNotEmpty)
                  .join('\n\n'),
            ),
          ],
        ),
      ),
    );
  }
}

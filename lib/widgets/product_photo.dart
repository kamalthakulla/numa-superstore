import 'package:flutter/material.dart';

class ProductPhoto extends StatelessWidget {
  const ProductPhoto({
    super.key,
    required this.name,
    this.height = 140,
    this.width,
  });

  final String name;
  final double height;
  final double? width;

  static final images = <String, String>{
    'Smartphone': 'smartphone',
    'Laptop': 'laptop',
    'T-Shirt': 't_shirt',
    'Headphones': 'headphones',
    'Coffee Maker': 'coffee_maker',
    'Chair': 'chair',
  };

  @override
  Widget build(BuildContext context) {
    final image = images[name];
    return Image.asset(
      image == null
          ? 'assets/images/numa_logo.png'
          : 'assets/images/$image.jpg',
      height: height,
      width: width,
      fit: BoxFit.contain,
      semanticLabel: 'Product photo of $name',
    );
  }
}

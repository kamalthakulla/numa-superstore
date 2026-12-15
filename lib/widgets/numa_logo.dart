import 'package:flutter/material.dart';

class NumaLogo extends StatelessWidget {
  const NumaLogo({super.key, this.size = 80});

  final double size;

  @override
  Widget build(BuildContext context) {
    return ClipRRect(
      borderRadius: BorderRadius.circular(size * 0.2),
      child: Image.asset(
        'assets/images/numa_logo.png',
        width: size,
        height: size,
        semanticLabel: 'Numa Superstore logo',
      ),
    );
  }
}

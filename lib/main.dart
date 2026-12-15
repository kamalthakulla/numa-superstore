import 'package:flutter/material.dart';

import 'screens/welcome_page.dart';
import 'screens/login_page.dart';
import 'screens/register_page.dart';
import 'screens/home_page.dart';

void main() {
  runApp(const NumaSuperstore());
}

class NumaSuperstore extends StatelessWidget {
  const NumaSuperstore({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      debugShowCheckedModeBanner: false,
      title: 'Numa Superstore',
      theme: ThemeData(
        pageTransitionsTheme: const bool.fromEnvironment('NUMA_BENCHMARK')
            ? const PageTransitionsTheme(
                builders: {TargetPlatform.android: _StudyTransitionsBuilder()},
              )
            : const PageTransitionsTheme(),
        colorScheme: ColorScheme.fromSeed(seedColor: Colors.blue),
      ),
      initialRoute: '/login',
      routes: {
        '/welcome': (context) => const WelcomePage(),
        '/login': (context) => const LoginPage(),
        '/register': (context) => const RegisterPage(),
        '/home': (context) => const HomePage(),
      },
    );
  }
}

class _StudyTransitionsBuilder extends PageTransitionsBuilder {
  const _StudyTransitionsBuilder();

  @override
  Duration get transitionDuration => Duration.zero;

  @override
  Duration get reverseTransitionDuration => Duration.zero;

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) {
    return child;
  }
}

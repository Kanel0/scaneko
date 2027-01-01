import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import 'api_client.dart';
import 'app_state.dart';
import 'biometric.dart';
import 'config.dart';
import 'screens/home_screen.dart';
import 'theme.dart';
import 'widgets.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  final api = ApiClient(baseUrl: AppConfig.apiBaseUrl);
  final state = AppState(api);
  runApp(
    ChangeNotifierProvider<AppState>.value(
      value: state,
      child: const ScanMoneyApp(),
    ),
  );
}

class ScanMoneyApp extends StatefulWidget {
  const ScanMoneyApp({super.key});

  @override
  State<ScanMoneyApp> createState() => _ScanMoneyAppState();
}

class _ScanMoneyAppState extends State<ScanMoneyApp> {
  bool _minSplashElapsed = false;
  Timer? _splashTimer;

  @override
  void initState() {
    super.initState();
    // ignore: discarded_futures
    context.read<AppState>().init();
    _splashTimer = Timer(const Duration(milliseconds: 1200), () {
      if (mounted) setState(() => _minSplashElapsed = true);
    });
  }

  @override
  void dispose() {
    _splashTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final showLoading = state.initializing || !_minSplashElapsed;
    final Widget screen = showLoading
        ? const LoadingPage(key: ValueKey('loading'))
        : state.user == null
            ? const _ConnectScreen(key: ValueKey('connect'))
            : state.locked
                ? const _BiometricLockScreen(key: ValueKey('locked'))
                : const HomeScreen(key: ValueKey('home'));
    return MaterialApp(
      title: 'ScanMoney',
      debugShowCheckedModeBanner: false,
      theme: buildAppTheme(),
      builder: (ctx, child) {
        return Listener(
          behavior: HitTestBehavior.translucent,
          onPointerDown: (_) => ctx.read<AppState>().resetActivity(),
          onPointerSignal: (_) => ctx.read<AppState>().resetActivity(),
          child: child ?? const SizedBox.shrink(),
        );
      },
      home: AnimatedSwitcher(
        duration: const Duration(milliseconds: 450),
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        transitionBuilder: (child, animation) {
          final scale = Tween<double>(begin: 0.96, end: 1).animate(animation);
          return FadeTransition(
            opacity: animation,
            child: ScaleTransition(scale: scale, child: child),
          );
        },
        child: screen,
      ),
    );
  }
}

class _ConnectScreen extends StatelessWidget {
  const _ConnectScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: FadeSlideIn(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  ClipRRect(
                    borderRadius: BorderRadius.circular(24),
                    child: Image.asset('assets/logo.png', width: 96, height: 96, fit: BoxFit.cover),
                  ),
                  const SizedBox(height: 16),
                  Text(state.t('appName'), style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 16),
                  if (state.authError != null) ...[
                    Text(state.authError!, textAlign: TextAlign.center, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    const SizedBox(height: 16),
                  ],
                  FilledButton.icon(
                    onPressed: () => state.connectDemo(),
                    icon: const Icon(Icons.refresh),
                    label: Text(state.t('retry')),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _BiometricLockScreen extends StatefulWidget {
  const _BiometricLockScreen({super.key});

  @override
  State<_BiometricLockScreen> createState() => _BiometricLockScreenState();
}

class _BiometricLockScreenState extends State<_BiometricLockScreen> {
  bool _busy = false;
  String? _error;

  Future<void> _unlock() async {
    final state = context.read<AppState>();
    setState(() {
      _busy = true;
      _error = null;
    });
    final ok = await BiometricService.authenticate(state.t('loginWithBiometric'));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) {
      state.unlock();
    } else {
      setState(() => _error = state.t('biometricUnavailable'));
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: FadeSlideIn(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(Icons.fingerprint, size: 88, color: appGreen),
                  const SizedBox(height: 16),
                  Text(state.t('appName'), style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800)),
                  const SizedBox(height: 8),
                  Text(state.user?.fullName ?? '', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 24),
                  if (_error != null) ...[
                    Text(_error!, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    const SizedBox(height: 12),
                  ],
                  FilledButton.icon(
                    onPressed: _busy ? null : _unlock,
                    icon: const Icon(Icons.fingerprint),
                    label: Text(state.t('loginWithBiometric')),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

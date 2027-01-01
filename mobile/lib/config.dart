import 'package:flutter/foundation.dart' show kIsWeb;

/// Configuration de l'application.
///
/// L'URL de l'API peut être surchargée au build :
///   flutter run --dart-define=API_BASE_URL=http://192.168.1.10:4000
class AppConfig {
  /// URL de l'API.
  /// Sur le web, le serveur local est sur `localhost`.
  /// Sur l'émulateur Android, l'hôte est `10.0.2.2`.
  static String get apiBaseUrl {
    const fromEnv = String.fromEnvironment('API_BASE_URL');
    if (fromEnv.isNotEmpty) return fromEnv;
    return kIsWeb ? 'http://localhost:4000' : 'http://10.0.2.2:4000';
  }

  static const int inactivitySeconds = 120;

  /// Compte de démonstration utilisé pour la connexion automatique.
  static const String demoPhone = '+261340000001';
  static const String demoPin = '123456';
}

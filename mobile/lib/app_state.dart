import 'dart:async';

import 'package:flutter/foundation.dart';

import 'api_client.dart';
import 'config.dart';
import 'l10n.dart';
import 'models.dart';
import 'phone_utils.dart';
import 'storage.dart';

/// État global de l'application : session, opérateurs, langue, inactivité.
class AppState extends ChangeNotifier {
  final ApiClient api;
  AppState(this.api) {
    api.onSessionExpired = () async {
      await localLogout();
    };
  }

  AppUser? user;
  List<OperatorInfo> operators = [];
  Map<String, int> limits = {};
  String lang = 'fr';
  bool initializing = true;
  bool locked = false;
  bool offline = false;
  String? authError;

  Timer? _inactivityTimer;

  String t(String key) => Translations.tr(lang, key);
  String statusLabel(String status) => Translations.statusLabel(lang, status);

  String operatorName(String code) {
    for (final op in operators) {
      if (op.code == code) return op.serviceName;
    }
    switch (code) {
      case 'orange':
        return 'Orange Money';
      case 'airtel':
        return 'Airtel Money';
      case 'telma':
        return 'MVola';
      default:
        return code;
    }
  }

  /// Détecte l'opérateur hors ligne à partir des préfixes configurés.
  String? detectOperatorCode(String phone) {
    final normalized = PhoneUtils.normalize(phone);
    if (normalized == null) return null;
    final prefix = normalized.substring(4, 6);
    for (final op in operators) {
      if (op.prefixes.contains(prefix)) return op.code;
    }
    const fallback = {
      '32': 'orange',
      '37': 'orange',
      '33': 'airtel',
      '34': 'telma',
      '38': 'telma',
    };
    return fallback[prefix];
  }

  Future<void> init() async {
    api.deviceId = await SecureStore.deviceId();
    lang = await Prefs.language();
    await _loadSession();
    initializing = false;
    notifyListeners();
  }

  /// Recharge les données locales (utilisé par l'écran de reconnexion).
  Future<void> connectDemo() async {
    authError = null;
    notifyListeners();
    await _loadSession();
    notifyListeners();
  }

  Future<void> _loadSession() async {
    try {
      final data = await api.me();
      user = AppUser.fromJson(Map<String, dynamic>.from(data['user'] as Map));
      final limitsRaw = Map<String, dynamic>.from((data['limits'] as Map?) ?? const {});
      limits = limitsRaw.map((k, v) => MapEntry(k, (v as num).toInt()));
      await SecureStore.saveUser(user!);
      offline = false;
      if (user!.biometricEnabled) locked = true;
      await loadOperators();
    } catch (_) {
      offline = true;
      authError = 'Impossible de charger les données locales.';
    }
    if (user != null && !locked) _armInactivityTimer();
  }

  Future<void> loadOperators() async {
    operators = await api.getOperators();
  }

  Future<void> refreshProfile() async {
    if (user == null) return;
    final data = await api.me();
    user = AppUser.fromJson(Map<String, dynamic>.from(data['user'] as Map));
    final limitsRaw = Map<String, dynamic>.from((data['limits'] as Map?) ?? const {});
    limits = limitsRaw.map((k, v) => MapEntry(k, (v as num).toInt()));
    await SecureStore.saveUser(user!);
    notifyListeners();
  }

  Future<void> completeLogin(Map<String, dynamic> tokens) async {
    final rawUser = tokens['user'];
    if (rawUser is Map) {
      user = AppUser.fromJson(Map<String, dynamic>.from(rawUser));
      await SecureStore.saveUser(user!);
    }
    locked = false;
    await _loadSession();
    notifyListeners();
  }

  Future<void> setLanguage(String newLang) async {
    lang = newLang;
    await Prefs.setLanguage(newLang);
    notifyListeners();
  }

  void setBiometricEnabledLocal(bool enabled) {
    if (user == null) return;
    user = AppUser(
      id: user!.id,
      phone: user!.phone,
      fullName: user!.fullName,
      role: user!.role,
      status: user!.status,
      biometricEnabled: enabled,
    );
    SecureStore.saveUser(user!);
    notifyListeners();
  }

  void updateUserLocal(AppUser updated) {
    user = updated;
    SecureStore.saveUser(updated);
    notifyListeners();
  }

  void unlock() {
    locked = false;
    resetActivity();
    notifyListeners();
  }

  Future<void> localLogout() async {
    _inactivityTimer?.cancel();
    await SecureStore.clearSession();
    api.setTokens(null, null);
    user = null;
    locked = false;
    limits = {};
    notifyListeners();
  }

  Future<void> logout() async {
    await api.logout();
    await localLogout();
  }

  /// Appelé à chaque interaction : prolonge la session de 2 minutes.
  void resetActivity() {
    if (user == null || locked) return;
    _armInactivityTimer();
  }

  void _armInactivityTimer() {
    _inactivityTimer?.cancel();
    _inactivityTimer = Timer(const Duration(seconds: AppConfig.inactivitySeconds), () {
      if (user != null) {
        localLogout();
      }
    });
  }

  @override
  void dispose() {
    _inactivityTimer?.cancel();
    super.dispose();
  }
}

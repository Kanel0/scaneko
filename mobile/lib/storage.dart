import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'models.dart';

/// Stockage sécurisé : jetons et identité de l'appareil dans le coffre du téléphone.
class SecureStore {
  static const _storage = FlutterSecureStorage();

  static Future<String?> read(String key) => _storage.read(key: key);
  static Future<void> write(String key, String value) => _storage.write(key: key, value: value);
  static Future<void> delete(String key) => _storage.delete(key: key);

  static Future<String> deviceId() async {
    var id = await _storage.read(key: 'device_id');
    if (id == null || id.isEmpty) {
      id = 'dev-${DateTime.now().microsecondsSinceEpoch}-${DateTime.now().millisecond}';
      await _storage.write(key: 'device_id', value: id);
    }
    return id;
  }

  static Future<void> saveUser(AppUser user) =>
      _storage.write(key: 'user', value: jsonEncode(user.toJson()));

  static Future<AppUser?> readUser() async {
    final raw = await _storage.read(key: 'user');
    if (raw == null) return null;
    try {
      return AppUser.fromJson(jsonDecode(raw) as Map<String, dynamic>);
    } catch (_) {
      return null;
    }
  }

  static Future<void> clearSession() async {
    await _storage.delete(key: 'access_token');
    await _storage.delete(key: 'refresh_token');
    await _storage.delete(key: 'user');
  }
}

/// Préférences non sensibles (langue).
class Prefs {
  static Future<String> language() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString('language') ?? 'fr';
  }

  static Future<void> setLanguage(String lang) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString('language', lang);
  }
}

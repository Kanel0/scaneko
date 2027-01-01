import 'dart:convert';
import 'dart:typed_data';

import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;
import 'package:shared_preferences/shared_preferences.dart';
import 'package:uuid/uuid.dart';

import 'config.dart';
import 'models.dart';
import 'phone_utils.dart';

class ApiException implements Exception {
  final String code;
  final String message;
  final int status;
  final Map<String, dynamic>? details;

  ApiException(this.code, this.message, [this.status = 0, this.details]);

  @override
  String toString() => message;
}

const List<Map<String, dynamic>> _operators = [
  {
    'code': 'orange',
    'name': 'Orange',
    'serviceName': 'Orange Money',
    'prefixes': ['32', '37'],
    'mode': 'local',
  },
  {
    'code': 'airtel',
    'name': 'Airtel',
    'serviceName': 'Airtel Money',
    'prefixes': ['33'],
    'mode': 'local',
  },
  {
    'code': 'telma',
    'name': 'Telma',
    'serviceName': 'MVola',
    'prefixes': ['34', '38'],
    'mode': 'local',
  },
];

/// Barème de frais : [min, max, frais fixes, pourcentage].
const Map<String, List<List<num>>> _feeTiers = {
  'orange': [
    [0, 10000, 200, 1.0],
    [10001, 100000, 500, 0.8],
    [100001, 500000, 1000, 0.5],
    [500001, 2000000, 2000, 0.3],
  ],
  'airtel': [
    [0, 10000, 150, 1.2],
    [10001, 100000, 400, 1.0],
    [100001, 500000, 800, 0.6],
    [500001, 2000000, 1500, 0.35],
  ],
  'telma': [
    [0, 10000, 100, 1.0],
    [10001, 100000, 300, 0.9],
    [100001, 500000, 700, 0.55],
    [500001, 2000000, 1200, 0.3],
  ],
};

const Map<String, Map<String, int>> _limitsByRole = {
  'client': {'transaction': 2000000, 'daily': 5000000, 'monthly': 20000000},
  'agent': {'transaction': 5000000, 'daily': 20000000, 'monthly': 100000000},
  'admin': {'transaction': 10000000, 'daily': 50000000, 'monthly': 500000000},
};

const Map<String, String> _statusLabels = {
  'pending': 'En attente',
  'processing': 'En cours',
  'success': 'Réussi',
  'failed': 'Échoué',
  'cancelled': 'Annulé',
  'ussd_pending': 'Code USSD à composer',
};

String _isoNow() => DateTime.now().toUtc().toIso8601String();

String _formatDate(String? iso) {
  if (iso == null) return '';
  final dt = DateTime.tryParse(iso)?.toLocal();
  if (dt == null) return iso;
  String two(int n) => n.toString().padLeft(2, '0');
  return '${two(dt.day)}/${two(dt.month)}/${dt.year} ${two(dt.hour)}:${two(dt.minute)}';
}

/// Client de données hors ligne.
/// Toutes les données sont enregistrées sur le téléphone : aucun serveur n'est appelé.
class ApiClient {
  static const _prefsKey = 'scanmoney_db_v1';

  final String baseUrl;
  String? accessToken;
  String? refreshToken;
  String deviceId = '';
  Future<void> Function()? onSessionExpired;

  SharedPreferences? _prefs;
  Map<String, dynamic>? _db;
  Future<void>? _ready;

  ApiClient({String? baseUrl}) : baseUrl = baseUrl ?? AppConfig.apiBaseUrl;

  void setTokens(String? access, String? refresh) {
    accessToken = access;
    refreshToken = refresh;
  }

  Future<void> ensureReady() => _ready ??= _load();

  Future<void> _load() async {
    _prefs = await SharedPreferences.getInstance();
    final raw = _prefs!.getString(_prefsKey);
    Map<String, dynamic>? parsed;
    if (raw != null) {
      try {
        parsed = Map<String, dynamic>.from(jsonDecode(raw) as Map);
      } catch (_) {
        parsed = null;
      }
    }
    final db = parsed ?? {};
    db.putIfAbsent('user', () => {
          'id': 'local-client',
          'phone': AppConfig.demoPhone,
          'fullName': 'Client Démo',
          'role': 'client',
          'status': 'active',
          'biometricEnabled': false,
        });
    db.putIfAbsent('pin', () => AppConfig.demoPin);
    db.putIfAbsent('transactions', () => <dynamic>[]);
    db.putIfAbsent('favorites', () => <dynamic>[]);
    db.putIfAbsent('notifications', () => <dynamic>[]);
    _db = db;
    await _save();
  }

  Future<Map<String, dynamic>> _data() async {
    await ensureReady();
    return _db!;
  }

  Future<void> _save() async {
    if (_prefs == null || _db == null) return;
    await _prefs!.setString(_prefsKey, jsonEncode(_db));
  }

  Map<String, dynamic> _user(Map<String, dynamic> db) =>
      Map<String, dynamic>.from(db['user'] as Map);

  Map<String, int> _limitsForRole(String role) {
    final raw = _limitsByRole[role] ?? _limitsByRole['client']!;
    return raw.map((k, v) => MapEntry(k, v));
  }

  List<Map<String, dynamic>> _txList(Map<String, dynamic> db) =>
      (db['transactions'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();

  Map<String, dynamic>? _findOperator(String code) {
    for (final op in _operators) {
      if (op['code'] == code) return op;
    }
    return null;
  }

  void _requirePin(Map<String, dynamic> db, String? pin) {
    if (pin == null || pin.isEmpty) return;
    if (pin != db['pin']) {
      throw ApiException('INVALID_PIN', 'Code PIN incorrect');
    }
  }

  // ---------- Authentification locale ----------

  Future<Map<String, dynamic>> login(String phone, String pin) async {
    final db = await _data();
    _requirePin(db, pin);
    return {
      'accessToken': 'local',
      'refreshToken': 'local',
      'user': _user(db),
    };
  }

  Future<Map<String, dynamic>> me() async {
    final db = await _data();
    final user = _user(db);
    return {'user': user, 'limits': _limitsForRole((user['role'] ?? 'client') as String)};
  }

  Future<AppUser> patchMe({String? fullName, bool? biometricEnabled}) async {
    final db = await _data();
    final user = _user(db);
    if (fullName != null) user['fullName'] = fullName;
    if (biometricEnabled != null) user['biometricEnabled'] = biometricEnabled;
    db['user'] = user;
    await _save();
    return AppUser.fromJson(user);
  }

  Future<Map<String, dynamic>> changePin(String currentPin, String newPin) async {
    final db = await _data();
    if (currentPin != db['pin']) {
      throw ApiException('INVALID_PIN', 'Code PIN actuel incorrect');
    }
    if (newPin.length != 4 && newPin.length != 6) {
      throw ApiException('INVALID_PIN_FORMAT', 'Le PIN doit contenir 4 ou 6 chiffres');
    }
    db['pin'] = newPin;
    await _save();
    return {
      'accessToken': 'local',
      'refreshToken': 'local',
      'user': _user(db),
    };
  }

  Future<String> biometricApproval() async => 'local-approval';

  Future<void> logout() async {}

  // ---------- Opérateurs ----------

  Future<List<OperatorInfo>> getOperators() async {
    await _data();
    return _operators.map((e) => OperatorInfo.fromJson(Map<String, dynamic>.from(e))).toList();
  }

  Future<Map<String, dynamic>> detectOperator(String phone) async {
    final normalized = PhoneUtils.normalize(phone);
    if (normalized == null) {
      throw ApiException('INVALID_NUMBER', 'Numéro malgache invalide (ex. 034 12 345 67)');
    }
    Map<String, dynamic>? found;
    final prefix = normalized.substring(4, 6);
    for (final op in _operators) {
      if ((op['prefixes'] as List).contains(prefix)) {
        found = op;
        break;
      }
    }
    return {
      'phone': normalized,
      'localPhone': '0${normalized.substring(4)}',
      'operator': found == null ? null : Map<String, dynamic>.from(found),
      'needsManualSelection': found == null,
      'note': 'La détection par préfixe est indicative ; l’opérateur peut être corrigé manuellement.',
    };
  }

  // ---------- Retraits ----------

  int _computeFee(String operatorCode, int amount) {
    final tiers = _feeTiers[operatorCode];
    if (tiers == null) throw ApiException('AMOUNT_OUT_OF_RANGE', 'Montant hors des limites configurées');
    List<num>? tier;
    for (final t in tiers) {
      if (amount >= t[0] && amount <= t[1]) {
        tier = t;
        break;
      }
    }
    if (tier == null) throw ApiException('AMOUNT_OUT_OF_RANGE', 'Montant hors des limites configurées');
    final raw = tier[2] + (amount * tier[3]) / 100;
    final rounded = (raw / 100).ceil() * 100;
    return rounded < 100 ? 100 : rounded;
  }

  Future<QuoteInfo> quote(String operatorCode, int amount) async {
    final db = await _data();
    final op = _findOperator(operatorCode);
    if (op == null) throw ApiException('INVALID_OPERATOR', 'Opérateur inconnu ou désactivé');
    final fee = _computeFee(operatorCode, amount);
    final user = _user(db);
    return QuoteInfo.fromJson({
      'operatorCode': operatorCode,
      'operatorName': op['serviceName'],
      'amount': amount,
      'fee': fee,
      'total': amount + fee,
      'limits': _limitsForRole((user['role'] ?? 'client') as String),
    });
  }

  Future<Map<String, dynamic>> createWithdrawal({
    required String phone,
    required String operatorCode,
    required int amount,
    String? pin,
    String? approvalToken,
    required String idempotencyKey,
  }) async {
    final db = await _data();
    final txs = _txList(db);
    for (final t in txs) {
      if (t['idempotencyKey'] == idempotencyKey) {
        return {'transaction': t, 'replayed': true};
      }
    }
    _requirePin(db, pin);
    final op = _findOperator(operatorCode);
    if (op == null) throw ApiException('INVALID_OPERATOR', 'Opérateur inconnu ou désactivé');
    final normalized = PhoneUtils.normalize(phone);
    if (normalized == null) {
      throw ApiException('INVALID_NUMBER', 'Numéro malgache invalide');
    }

    final user = _user(db);
    final role = (user['role'] ?? 'client') as String;
    final limits = _limitsByRole[role] ?? _limitsByRole['client']!;
    if (amount > limits['transaction']!) {
      throw ApiException('LIMIT_EXCEEDED', 'Plafond par opération dépassé (max ${limits['transaction']} Ar)');
    }
    final now = DateTime.now().toUtc();
    int usedSince(DateTime start) {
      var sum = 0;
      for (final t in txs) {
        final status = t['status'] as String? ?? '';
        if (!['pending', 'processing', 'success', 'ussd_pending'].contains(status)) continue;
        final created = DateTime.tryParse((t['createdAt'] ?? '') as String)?.toUtc();
        if (created != null && !created.isBefore(start)) {
          sum += ((t['amount'] as num?) ?? 0).toInt();
        }
      }
      return sum;
    }

    final usedToday = usedSince(DateTime.utc(now.year, now.month, now.day));
    if (usedToday + amount > limits['daily']!) {
      throw ApiException('LIMIT_EXCEEDED', 'Plafond journalier dépassé (max ${limits['daily']} Ar)');
    }
    final usedMonth = usedSince(DateTime.utc(now.year, now.month, 1));
    if (usedMonth + amount > limits['monthly']!) {
      throw ApiException('LIMIT_EXCEEDED', 'Plafond mensuel dépassé (max ${limits['monthly']} Ar)');
    }

    final fee = _computeFee(operatorCode, amount);
    final id = const Uuid().v4();
    final nowIso = now.toIso8601String();
    final y = now.year.toString().padLeft(4, '0');
    final m = now.month.toString().padLeft(2, '0');
    final d = now.day.toString().padLeft(2, '0');
    final rand = const Uuid().v4().replaceAll('-', '').substring(0, 6).toUpperCase();
    final reference = 'SM-$y$m$d-$rand';

    String status;
    String? failureCode;
    String? failureMessage;
    String message;
    final lastTwo = amount % 100;
    if (lastTwo == 13) {
      status = 'failed';
      failureCode = 'INSUFFICIENT_BALANCE';
      failureMessage = 'Solde insuffisant';
      message = failureMessage;
    } else if (lastTwo == 99) {
      status = 'failed';
      failureCode = 'PROVIDER_TIMEOUT';
      failureMessage = 'Délai dépassé chez l’opérateur';
      message = failureMessage;
    } else {
      status = 'success';
      message = 'Retrait effectué avec succès';
    }

    final tx = <String, dynamic>{
      'id': id,
      'reference': reference,
      'userId': user['id'],
      'clientPhone': normalized,
      'operatorCode': operatorCode,
      'amount': amount,
      'fee': fee,
      'total': amount + fee,
      'status': status,
      'failureCode': failureCode,
      'failureMessage': failureMessage,
      'ussdCode': null,
      'providerRef': 'LOCAL-$reference',
      'createdAt': nowIso,
      'updatedAt': nowIso,
      'completedAt': nowIso,
      'idempotencyKey': idempotencyKey,
      'events': [
        {
          'id': 1,
          'status': 'pending',
          'message': 'Demande de retrait créée',
          'createdAt': nowIso,
        },
        {
          'id': 2,
          'status': status,
          'message': message,
          'createdAt': nowIso,
        },
      ],
    };
    txs.insert(0, tx);
    db['transactions'] = txs;

    final notifs = (db['notifications'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    notifs.insert(0, {
      'id': const Uuid().v4(),
      'transactionId': id,
      'channel': 'push',
      'title': status == 'success' ? 'Retrait réussi' : 'Retrait échoué',
      'body': '${PhoneUtils.ariary(amount + fee)} vers ${PhoneUtils.formatDisplay(normalized)}',
      'createdAt': nowIso,
    });
    db['notifications'] = notifs;
    await _save();
    return {'transaction': tx, 'replayed': false};
  }

  Future<Map<String, dynamic>> listTransactions({
    int page = 1,
    int limit = 20,
    String? status,
    String? operatorCode,
    String? dateFrom,
    String? dateTo,
    int? minAmount,
    int? maxAmount,
  }) async {
    final db = await _data();
    final from = dateFrom == null ? null : DateTime.tryParse(dateFrom)?.toUtc();
    final to = dateTo == null ? null : DateTime.tryParse(dateTo)?.toUtc();
    final all = _txList(db).where((t) {
      if (status != null && status.isNotEmpty && t['status'] != status) return false;
      if (operatorCode != null && operatorCode.isNotEmpty && t['operatorCode'] != operatorCode) return false;
      final amount = ((t['amount'] as num?) ?? 0).toInt();
      if (minAmount != null && amount < minAmount) return false;
      if (maxAmount != null && amount > maxAmount) return false;
      final created = DateTime.tryParse((t['createdAt'] ?? '') as String)?.toUtc();
      if (from != null && created != null && created.isBefore(from)) return false;
      if (to != null && created != null && created.isAfter(to)) return false;
      return true;
    }).toList()
      ..sort((a, b) => ((b['createdAt'] ?? '') as String).compareTo((a['createdAt'] ?? '') as String));
    final safeLimit = limit.clamp(1, 100);
    final start = ((page < 1 ? 1 : page) - 1) * safeLimit;
    final items = start >= all.length ? <Map<String, dynamic>>[] : all.sublist(start, (start + safeLimit).clamp(0, all.length));
    return {'items': items, 'total': all.length, 'page': page, 'limit': safeLimit};
  }

  Future<TransactionInfo> getTransaction(String id) async {
    final db = await _data();
    for (final t in _txList(db)) {
      if (t['id'] == id) return TransactionInfo.fromJson(t);
    }
    throw ApiException('TRANSACTION_NOT_FOUND', 'Transaction introuvable', 404);
  }

  Future<TransactionInfo> cancelTransaction(String id) async {
    final db = await _data();
    final txs = _txList(db);
    final index = txs.indexWhere((t) => t['id'] == id);
    if (index < 0) throw ApiException('TRANSACTION_NOT_FOUND', 'Transaction introuvable', 404);
    final tx = txs[index];
    final status = tx['status'] as String? ?? '';
    if (!['pending', 'processing', 'ussd_pending'].contains(status)) {
      throw ApiException('CANNOT_CANCEL', 'Impossible d’annuler une opération au statut $status');
    }
    tx['status'] = 'cancelled';
    tx['updatedAt'] = _isoNow();
    tx['completedAt'] = _isoNow();
    final events = (tx['events'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    events.add({
      'id': events.length + 1,
      'status': 'cancelled',
      'message': 'Annulé par l’utilisateur',
      'createdAt': tx['updatedAt'],
    });
    tx['events'] = events;
    txs[index] = tx;
    db['transactions'] = txs;
    await _save();
    return TransactionInfo.fromJson(tx);
  }

  Future<TransactionInfo> confirmUssd(String id, bool confirmed) async {
    final db = await _data();
    final txs = _txList(db);
    final index = txs.indexWhere((t) => t['id'] == id);
    if (index < 0) throw ApiException('TRANSACTION_NOT_FOUND', 'Transaction introuvable', 404);
    final tx = txs[index];
    if (tx['status'] != 'ussd_pending') {
      throw ApiException('INVALID_STATE', 'Cette opération n’attend pas de confirmation USSD');
    }
    final status = confirmed ? 'success' : 'failed';
    tx['status'] = status;
    tx['updatedAt'] = _isoNow();
    tx['completedAt'] = _isoNow();
    if (!confirmed) {
      tx['failureCode'] = 'USSD_DECLINED';
      tx['failureMessage'] = 'Retrait USSD non confirmé';
    }
    final events = (tx['events'] as List? ?? []).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    events.add({
      'id': events.length + 1,
      'status': status,
      'message': confirmed ? 'Retrait confirmé après code USSD' : 'Retrait USSD non confirmé',
      'createdAt': tx['updatedAt'],
    });
    tx['events'] = events;
    txs[index] = tx;
    db['transactions'] = txs;
    await _save();
    return TransactionInfo.fromJson(tx);
  }

  // ---------- Fichiers PDF / CSV ----------

  Future<Uint8List> receiptPdf(String id) async {
    final tx = await getTransaction(id);
    final op = _findOperator(tx.operatorCode);
    final doc = pw.Document();
    doc.addPage(
      pw.Page(
        pageFormat: PdfPageFormat.a4,
        build: (ctx) => pw.Column(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Text('ScanMoney', style: pw.TextStyle(fontSize: 24, fontWeight: pw.FontWeight.bold)),
            pw.SizedBox(height: 4),
            pw.Text('Reçu de retrait Mobile Money'),
            pw.Divider(),
            _pdfRow('Référence', tx.reference),
            _pdfRow('Statut', _statusLabels[tx.status] ?? tx.status),
            _pdfRow('Opérateur', (op?['serviceName'] ?? tx.operatorCode).toString()),
            _pdfRow('Bénéficiaire', PhoneUtils.formatDisplay(tx.clientPhone)),
            _pdfRow('Montant', PhoneUtils.ariary(tx.amount)),
            _pdfRow('Frais', PhoneUtils.ariary(tx.fee)),
            _pdfRow('Total', PhoneUtils.ariary(tx.total)),
            _pdfRow('Date', _formatDate(tx.createdAt)),
            if (tx.failureMessage != null && tx.failureMessage!.isNotEmpty)
              _pdfRow('Erreur', tx.failureMessage!),
            pw.SizedBox(height: 16),
            pw.Text('Généré le ${_formatDate(_isoNow())}', style: const pw.TextStyle(fontSize: 10)),
          ],
        ),
      ),
    );
    return doc.save();
  }

  Future<Uint8List> exportHistory({
    required String format,
    String? status,
    String? operatorCode,
    String? dateFrom,
    String? dateTo,
    int? minAmount,
    int? maxAmount,
  }) async {
    final data = await listTransactions(
      page: 1,
      limit: 100,
      status: status,
      operatorCode: operatorCode,
      dateFrom: dateFrom,
      dateTo: dateTo,
      minAmount: minAmount,
      maxAmount: maxAmount,
    );
    final items = (data['items'] as List).map((e) => TransactionInfo.fromJson(Map<String, dynamic>.from(e as Map))).toList();
    if (format == 'csv') return _buildCsv(items);
    return _buildHistoryPdf(items);
  }

  Uint8List _buildCsv(List<TransactionInfo> items) {
    String esc(String v) => '"${v.replaceAll('"', '""')}"';
    final buffer = StringBuffer('\uFEFF');
    buffer.writeln('reference,date,telephone,operateur,montant,frais,total,statut');
    for (final tx in items) {
      buffer.writeln([
        esc(tx.reference),
        esc(_formatDate(tx.createdAt)),
        esc(tx.clientPhone),
        esc(tx.operatorCode),
        tx.amount,
        tx.fee,
        tx.total,
        esc(tx.status),
      ].join(','));
    }
    return Uint8List.fromList(utf8.encode(buffer.toString()));
  }

  Future<Uint8List> _buildHistoryPdf(List<TransactionInfo> items) async {
    final doc = pw.Document();
    doc.addPage(
      pw.MultiPage(
        pageFormat: PdfPageFormat.a4,
        build: (ctx) => [
          pw.Text('ScanMoney — Historique', style: pw.TextStyle(fontSize: 20, fontWeight: pw.FontWeight.bold)),
          pw.SizedBox(height: 8),
          pw.TableHelper.fromTextArray(
            headers: ['Référence', 'Date', 'Téléphone', 'Opérateur', 'Montant', 'Total', 'Statut'],
            data: items
                .map((tx) => [
                      tx.reference,
                      _formatDate(tx.createdAt),
                      PhoneUtils.formatDisplay(tx.clientPhone),
                      _findOperator(tx.operatorCode)?['serviceName'] ?? tx.operatorCode,
                      PhoneUtils.ariary(tx.amount),
                      PhoneUtils.ariary(tx.total),
                      _statusLabels[tx.status] ?? tx.status,
                    ])
                .toList(),
            cellStyle: const pw.TextStyle(fontSize: 8),
            headerStyle: pw.TextStyle(fontSize: 8, fontWeight: pw.FontWeight.bold),
          ),
        ],
      ),
    );
    return doc.save();
  }

  pw.Widget _pdfRow(String label, String value) => pw.Padding(
        padding: const pw.EdgeInsets.symmetric(vertical: 3),
        child: pw.Row(
          children: [
            pw.SizedBox(width: 120, child: pw.Text(label)),
            pw.Expanded(child: pw.Text(value, style: pw.TextStyle(fontWeight: pw.FontWeight.bold))),
          ],
        ),
      );

  // ---------- Favoris & notifications ----------

  Future<List<FavoriteInfo>> getFavorites() async {
    final db = await _data();
    final list = (db['favorites'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList()
      ..sort((a, b) => ((a['label'] ?? '') as String).compareTo((b['label'] ?? '') as String));
    return list.map(FavoriteInfo.fromJson).toList();
  }

  Future<FavoriteInfo> addFavorite(String label, String phone) async {
    final db = await _data();
    final normalized = PhoneUtils.normalize(phone);
    if (normalized == null) throw ApiException('INVALID_NUMBER', 'Numéro malgache invalide');
    final prefix = normalized.substring(4, 6);
    String? operatorCode;
    for (final op in _operators) {
      if ((op['prefixes'] as List).contains(prefix)) {
        operatorCode = op['code'] as String;
        break;
      }
    }
    final list = (db['favorites'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList();
    final existingIndex = list.indexWhere((f) => f['phone'] == normalized);
    Map<String, dynamic> fav;
    if (existingIndex >= 0) {
      fav = {'id': list[existingIndex]['id'], 'label': label, 'phone': normalized, 'operatorCode': operatorCode};
      list[existingIndex] = fav;
    } else {
      fav = {'id': const Uuid().v4(), 'label': label, 'phone': normalized, 'operatorCode': operatorCode};
      list.add(fav);
    }
    db['favorites'] = list;
    await _save();
    return FavoriteInfo.fromJson(fav);
  }

  Future<void> deleteFavorite(String id) async {
    final db = await _data();
    final list = (db['favorites'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList()
      ..removeWhere((f) => f['id'] == id);
    db['favorites'] = list;
    await _save();
  }

  Future<List<NotificationInfo>> getNotifications() async {
    final db = await _data();
    final list = (db['notifications'] as List).map((e) => Map<String, dynamic>.from(e as Map)).toList()
      ..sort((a, b) => ((b['createdAt'] ?? '') as String).compareTo((a['createdAt'] ?? '') as String));
    return list.map(NotificationInfo.fromJson).toList();
  }
}

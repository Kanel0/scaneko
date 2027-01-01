/// Résultat d'un scan : numéro, opérateur et montant éventuels.
class ScanParseResult {
  final String? phone;
  final String? operatorCode;
  final int? amount;

  const ScanParseResult({this.phone, this.operatorCode, this.amount});

  bool get hasPhone => phone != null;
}

/// Résultat d'un scan de carte de recharge (crédit).
class ScratchParseResult {
  final String? operatorCode;
  final String? code;
  final String? ussd;

  const ScratchParseResult({this.operatorCode, this.code, this.ussd});

  bool get hasCode => code != null;
}

/// Utilitaires de numéro de téléphone malgache (fonctionnent hors ligne).
class PhoneUtils {
  static const List<String> validPrefixes = ['32', '33', '34', '37', '38'];
  static final RegExp _validRegex = RegExp(r'^\+261(32|33|34|37|38)\d{7}$');

  /// Normalise vers +261XXXXXXXXX. Retourne null si invalide.
  static String? normalize(String? input) {
    if (input == null) return null;
    var raw = input.trim();
    if (raw.isEmpty) return null;
    raw = raw.replaceAll(RegExp(r'[\s.\-()\u00A0\u202F]'), '');
    if (raw.startsWith('00261')) raw = '+${raw.substring(2)}';
    String digits;
    if (raw.startsWith('+261')) {
      digits = raw.substring(4);
    } else if (raw.startsWith('261')) {
      digits = raw.substring(3);
    } else if (raw.startsWith('0')) {
      digits = raw.substring(1);
    } else if (RegExp(r'^\d{9}$').hasMatch(raw)) {
      digits = raw;
    } else {
      return null;
    }
    if (!RegExp(r'^\d{9}$').hasMatch(digits)) return null;
    if (!validPrefixes.contains(digits.substring(0, 2))) return null;
    final normalized = '+261$digits';
    return _validRegex.hasMatch(normalized) ? normalized : null;
  }

  /// Formate +261341234567 en 034 12 345 67 (affichage).
  static String formatDisplay(String? phone) {
    final n = normalize(phone);
    if (n == null) return phone ?? '';
    final local = '0${n.substring(4)}';
    return '${local.substring(0, 3)} ${local.substring(3, 5)} ${local.substring(5, 8)} ${local.substring(8, 10)}';
  }

  /// Numéro local 0XXXXXXXXX (pour USSD).
  static String? local(String? phone) {
    final n = normalize(phone);
    if (n == null) return null;
    return '0${n.substring(4)}';
  }

  /// Extrait tous les numéros malgaches valides d'un texte OCR.
  static List<String> extractNumbers(String? text) {
    if (text == null || text.isEmpty) return [];
    final found = <String>{};
    final compact = text.replaceAll('\u00A0', ' ');
    final withSep =
        RegExp(r'(?:\+?261|0)[\s.\-]?(?:32|33|34|37|38)(?:[\s.\-]?\d){7}');
    for (final m in withSep.allMatches(compact)) {
      final n = normalize(m.group(0));
      if (n != null) found.add(n);
    }
    final bare = RegExp(r'\b(?:32|33|34|37|38)(?:[\s.\-]?\d){7}\b');
    for (final m in bare.allMatches(compact)) {
      final n = normalize(m.group(0));
      if (n != null) found.add(n);
    }
    return found.toList();
  }

  static String? extractFirst(String? text) {
    final list = extractNumbers(text);
    return list.isEmpty ? null : list.first;
  }

  /// Analyse un texte scanné (QR, OCR ou saisie manuelle) :
  /// numéro, opérateur (méthode de retrait) et montant éventuel.
  ///
  /// Le montant vient du code USSD (ex. #144*1*0341234567*50000#)
  /// ou d'un nombre placé après le mot « montant » ou « vola ».
  static ScanParseResult parseScan(String? raw) {
    if (raw == null) return const ScanParseResult();
    var text = raw
        .replaceAll('\u00A0', ' ')
        .replaceAll('%23', '#')
        .replaceAll('%2A', '*')
        .replaceAll('%2a', '*')
        .trim();
    if (text.isEmpty) return const ScanParseResult();

    String? phone;
    final numbers = extractNumbers(text);
    if (numbers.isNotEmpty) {
      phone = numbers.first;
    } else {
      phone = normalize(text);
    }

    final operatorCode = _operatorFromText(text);
    final amount = _ussdAmount(text, phone) ?? _keywordAmount(text, phone);
    return ScanParseResult(phone: phone, operatorCode: operatorCode, amount: amount);
  }

  static String? _operatorFromText(String text) {
    if (RegExp(r'(?:#|\*)144(?:\*|#)').hasMatch(text)) return 'orange';
    if (RegExp(r'(?:#|\*)436(?:\*|#)').hasMatch(text)) return 'airtel';
    if (RegExp(r'(?:#|\*)111(?:\*|#)').hasMatch(text)) return 'telma';
    final lower = text.toLowerCase();
    if (lower.contains('orange')) return 'orange';
    if (lower.contains('airtel')) return 'airtel';
    if (lower.contains('yas') || lower.contains('mvola') || lower.contains('telma')) return 'telma';
    return null;
  }

  /// Analyse une carte de recharge grattée (OCR ou QR) :
  /// opérateur (Orange, Airtel, Yas) et code de recharge.
  static ScratchParseResult parseScratch(String? raw) {
    if (raw == null) return const ScratchParseResult();
    var text = raw
        .replaceAll('\u00A0', ' ')
        .replaceAll('%23', '#')
        .replaceAll('%2A', '*')
        .replaceAll('%2a', '*')
        .trim();
    if (text.isEmpty) return const ScratchParseResult();

    final operatorCode = _operatorFromText(text);
    String? code;
    String? ussd;

    // Code USSD complet (ex. *144*123456789012#).
    if (text.contains('*') || text.contains('#')) {
      final parts = text.split(RegExp(r'[#*]'));
      final candidates = <String>[];
      for (final p in parts) {
        final digits = p.replaceAll(RegExp(r'[^0-9]'), '');
        if (digits.length >= 8 && normalize(digits) == null) {
          candidates.add(digits);
        }
      }
      if (candidates.isNotEmpty) {
        candidates.sort((a, b) => b.length.compareTo(a.length));
        code = candidates.first;
      }
      final trimmed = text.trim();
      if (code != null &&
          (trimmed.startsWith('*') || trimmed.startsWith('#')) &&
          (trimmed.endsWith('*') || trimmed.endsWith('#'))) {
        ussd = trimmed;
      }
    }

    code ??= _codeAfterKeyword(text);
    code ??= _longestCodeCandidate(text);
    return ScratchParseResult(operatorCode: operatorCode, code: code, ussd: ussd);
  }

  /// Code écrit après un mot comme « code » ou « recharge ».
  static String? _codeAfterKeyword(String text) {
    final re = RegExp(
      r'(?:code(?:\s+de\s+recharge)?|recharge|cr[eé]dit|karatra)[^0-9]{0,30}?(\d(?:[ \t\-]?\d){7,19})',
      caseSensitive: false,
    );
    final m = re.firstMatch(text);
    if (m == null) return null;
    final digits = m.group(1)!.replaceAll(RegExp(r'[^0-9]'), '');
    if (normalize(digits) != null) return null;
    return digits;
  }

  /// Plus longue suite de chiffres qui n'est pas un numéro de téléphone.
  static String? _longestCodeCandidate(String text) {
    final re = RegExp(r'\d(?:[ \t\-]?\d){7,19}');
    final found = <String>[];
    for (final m in re.allMatches(text)) {
      final digits = m.group(0)!.replaceAll(RegExp(r'[^0-9]'), '');
      if (digits.length >= 8 && normalize(digits) == null) found.add(digits);
    }
    if (found.isEmpty) return null;
    found.sort((a, b) => b.length.compareTo(a.length));
    return found.first;
  }

  /// Montant lu dans un code USSD : groupe de chiffres après le numéro.
  static int? _ussdAmount(String text, String? phone) {
    if (!text.contains('*') && !text.contains('#')) return null;
    final parts = text.split(RegExp(r'[#*]'));
    if (phone != null) {
      for (var i = 0; i < parts.length; i++) {
        if (normalize(parts[i]) == phone) {
          for (var j = i + 1; j < parts.length; j++) {
            final digits = parts[j].replaceAll(RegExp(r'[^0-9]'), '');
            if (digits.isEmpty) continue;
            final value = int.tryParse(digits);
            if (value != null && value >= 100) return value;
            break;
          }
          break;
        }
      }
    }
    return null;
  }

  /// Montant écrit après « montant » ou « vola » (ex. « vola 50 000 Ar »).
  static int? _keywordAmount(String text, String? phone) {
    final re = RegExp(
      r'\b(?:montant|vola)\b[^0-9]{0,12}?(\d{1,3}(?:[ .,]\d{3})+|\d+)',
      caseSensitive: false,
    );
    final m = re.firstMatch(text);
    if (m == null) return null;
    final digits = m.group(1)!.replaceAll(RegExp(r'[^0-9]'), '');
    final value = int.tryParse(digits);
    if (value == null || value < 100) return null;
    // Ne confond pas le montant avec le numéro de téléphone.
    if (phone != null && normalize(digits) == phone) return null;
    return value;
  }

  /// Détecte l'opérateur à partir du préfixe (hors ligne).
  static String? detectOperatorCode(String? phone, List<String> prefixes) {
    final n = normalize(phone);
    if (n == null) return null;
    final prefix = n.substring(4, 6);
    return prefixes.contains(prefix) ? prefix : null;
  }

  /// Formate un montant en Ariary : 12 500 Ar.
  static String ariary(num amount) {
    final s = amount.toInt().toString();
    final buf = StringBuffer();
    for (var i = 0; i < s.length; i++) {
      final fromEnd = s.length - i;
      buf.write(s[i]);
      if (fromEnd > 1 && fromEnd % 3 == 1) buf.write(' ');
    }
    return '${buf.toString()} Ar';
  }
}

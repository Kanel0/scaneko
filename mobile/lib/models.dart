class AppUser {
  final String id;
  final String phone;
  final String fullName;
  final String role;
  final String status;
  final bool biometricEnabled;

  const AppUser({
    required this.id,
    required this.phone,
    required this.fullName,
    required this.role,
    required this.status,
    required this.biometricEnabled,
  });

  factory AppUser.fromJson(Map<String, dynamic> json) => AppUser(
        id: json['id'] as String,
        phone: json['phone'] as String,
        fullName: (json['fullName'] ?? '') as String,
        role: (json['role'] ?? 'client') as String,
        status: (json['status'] ?? 'active') as String,
        biometricEnabled: (json['biometricEnabled'] ?? false) as bool,
      );

  Map<String, dynamic> toJson() => {
        'id': id,
        'phone': phone,
        'fullName': fullName,
        'role': role,
        'status': status,
        'biometricEnabled': biometricEnabled,
      };
}

class OperatorInfo {
  final String code;
  final String name;
  final String serviceName;
  final List<String> prefixes;
  final String mode;

  const OperatorInfo({
    required this.code,
    required this.name,
    required this.serviceName,
    required this.prefixes,
    required this.mode,
  });

  factory OperatorInfo.fromJson(Map<String, dynamic> json) => OperatorInfo(
        code: json['code'] as String,
        name: (json['name'] ?? json['code']) as String,
        serviceName: (json['serviceName'] ?? json['name'] ?? json['code']) as String,
        prefixes: ((json['prefixes'] as List?) ?? const [])
            .map((e) => e.toString())
            .toList(),
        mode: (json['mode'] ?? 'mock') as String,
      );
}

class TransactionEvent {
  final int id;
  final String status;
  final String? message;
  final String? createdAt;

  const TransactionEvent({
    required this.id,
    required this.status,
    this.message,
    this.createdAt,
  });

  factory TransactionEvent.fromJson(Map<String, dynamic> json) => TransactionEvent(
        id: (json['id'] as num).toInt(),
        status: json['status'] as String,
        message: json['message'] as String?,
        createdAt: json['createdAt'] as String?,
      );
}

class TransactionInfo {
  final String id;
  final String reference;
  final String clientPhone;
  final String operatorCode;
  final int amount;
  final int fee;
  final int total;
  final String status;
  final String? failureCode;
  final String? failureMessage;
  final String? ussdCode;
  final String? providerRef;
  final String? createdAt;
  final String? updatedAt;
  final String? completedAt;
  final List<TransactionEvent> events;

  const TransactionInfo({
    required this.id,
    required this.reference,
    required this.clientPhone,
    required this.operatorCode,
    required this.amount,
    required this.fee,
    required this.total,
    required this.status,
    this.failureCode,
    this.failureMessage,
    this.ussdCode,
    this.providerRef,
    this.createdAt,
    this.updatedAt,
    this.completedAt,
    this.events = const [],
  });

  bool get isTerminal => status == 'success' || status == 'failed' || status == 'cancelled';
  bool get isActive => !isTerminal;

  factory TransactionInfo.fromJson(Map<String, dynamic> json) => TransactionInfo(
        id: json['id'] as String,
        reference: json['reference'] as String,
        clientPhone: (json['clientPhone'] ?? '') as String,
        operatorCode: (json['operatorCode'] ?? '') as String,
        amount: (json['amount'] as num).toInt(),
        fee: (json['fee'] as num?)?.toInt() ?? 0,
        total: (json['total'] as num).toInt(),
        status: (json['status'] ?? 'pending') as String,
        failureCode: json['failureCode'] as String?,
        failureMessage: json['failureMessage'] as String?,
        ussdCode: json['ussdCode'] as String?,
        providerRef: json['providerRef'] as String?,
        createdAt: json['createdAt'] as String?,
        updatedAt: json['updatedAt'] as String?,
        completedAt: json['completedAt'] as String?,
        events: ((json['events'] as List?) ?? const [])
            .map((e) => TransactionEvent.fromJson(Map<String, dynamic>.from(e as Map)))
            .toList(),
      );
}

class FavoriteInfo {
  final String id;
  final String label;
  final String phone;
  final String? operatorCode;

  const FavoriteInfo({
    required this.id,
    required this.label,
    required this.phone,
    this.operatorCode,
  });

  factory FavoriteInfo.fromJson(Map<String, dynamic> json) => FavoriteInfo(
        id: json['id'] as String,
        label: (json['label'] ?? '') as String,
        phone: json['phone'] as String,
        operatorCode: json['operatorCode'] as String?,
      );
}

class NotificationInfo {
  final String id;
  final String? transactionId;
  final String channel;
  final String title;
  final String body;
  final String? createdAt;

  const NotificationInfo({
    required this.id,
    this.transactionId,
    required this.channel,
    required this.title,
    required this.body,
    this.createdAt,
  });

  factory NotificationInfo.fromJson(Map<String, dynamic> json) => NotificationInfo(
        id: json['id'] as String,
        transactionId: json['transactionId'] as String?,
        channel: (json['channel'] ?? 'push') as String,
        title: (json['title'] ?? '') as String,
        body: (json['body'] ?? '') as String,
        createdAt: json['createdAt'] as String?,
      );
}

class QuoteInfo {
  final String operatorCode;
  final String operatorName;
  final int amount;
  final int fee;
  final int total;
  final Map<String, int> limits;

  const QuoteInfo({
    required this.operatorCode,
    required this.operatorName,
    required this.amount,
    required this.fee,
    required this.total,
    required this.limits,
  });

  factory QuoteInfo.fromJson(Map<String, dynamic> json) {
    final q = Map<String, dynamic>.from(json);
    final limitsRaw = (q['limits'] as Map?) ?? const {};
    return QuoteInfo(
      operatorCode: q['operatorCode'] as String,
      operatorName: (q['operatorName'] ?? q['operatorCode']) as String,
      amount: (q['amount'] as num).toInt(),
      fee: (q['fee'] as num).toInt(),
      total: (q['total'] as num).toInt(),
      limits: limitsRaw.map((k, v) => MapEntry(k.toString(), (v as num).toInt())),
    );
  }
}

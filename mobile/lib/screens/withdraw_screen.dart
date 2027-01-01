import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:uuid/uuid.dart';

import '../app_state.dart';
import '../biometric.dart';
import '../models.dart';
import '../phone_utils.dart';
import '../widgets.dart';
import 'transaction_detail_screen.dart';

class WithdrawScreen extends StatefulWidget {
  final String phone;
  final String operatorCode;
  final int? initialAmount;
  const WithdrawScreen({
    super.key,
    required this.phone,
    required this.operatorCode,
    this.initialAmount,
  });

  @override
  State<WithdrawScreen> createState() => _WithdrawScreenState();
}

class _WithdrawScreenState extends State<WithdrawScreen> {
  late String _operatorCode;
  final _amount = TextEditingController();
  QuoteInfo? _quote;
  bool _quoting = false;
  bool _submitting = false;
  String? _error;
  String? _idempotencyKey;

  @override
  void initState() {
    super.initState();
    _operatorCode = widget.operatorCode;
    if (widget.initialAmount != null && widget.initialAmount! > 0) {
      _amount.text = widget.initialAmount.toString();
    }
  }

  @override
  void dispose() {
    _amount.dispose();
    super.dispose();
  }

  void _onEdited() {
    setState(() {
      _quote = null;
      _error = null;
      _idempotencyKey = null;
    });
  }

  int? get _amountValue {
    final cleaned = _amount.text.replaceAll(RegExp(r'[^0-9]'), '');
    return int.tryParse(cleaned);
  }

  Future<void> _computeQuote() async {
    final state = context.read<AppState>();
    final amount = _amountValue;
    if (amount == null || amount < 100) {
      setState(() => _error = state.t('amountAr'));
      return;
    }
    setState(() {
      _quoting = true;
      _error = null;
    });
    try {
      final q = await state.api.quote(_operatorCode, amount);
      if (!mounted) return;
      setState(() {
        _quote = q;
        _idempotencyKey = null;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _quoting = false);
    }
  }

  Future<void> _validate() async {
    final state = context.read<AppState>();
    if (_quote == null) {
      setState(() => _error = state.t('computeFees'));
      return;
    }
    if (_idempotencyKey == null) {
      _idempotencyKey = const Uuid().v4();
    }
    final user = state.user;
    final canBiometric = (user?.biometricEnabled ?? false) && await BiometricService.isAvailable();

    if (!mounted) return;
    final choice = canBiometric
        ? await showModalBottomSheet<String>(
            context: context,
            builder: (ctx) => SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(20),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(ctx.read<AppState>().t('validate'), style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: () => Navigator.pop(ctx, 'biometric'),
                      icon: const Icon(Icons.fingerprint),
                      label: Text(ctx.read<AppState>().t('confirmWithBiometric')),
                    ),
                    const SizedBox(height: 10),
                    OutlinedButton.icon(
                      onPressed: () => Navigator.pop(ctx, 'pin'),
                      icon: const Icon(Icons.pin_outlined),
                      label: Text(ctx.read<AppState>().t('confirmWithPin')),
                    ),
                    const SizedBox(height: 8),
                    TextButton(onPressed: () => Navigator.pop(ctx), child: Text(ctx.read<AppState>().t('cancel'))),
                  ],
                ),
              ),
            ),
          )
        : 'pin';

    if (choice == null || !mounted) return;

    String? pin;
    String? approvalToken;
    if (choice == 'biometric') {
      final ok = await BiometricService.authenticate(state.t('confirmWithBiometric'));
      if (!ok) {
        if (mounted) showAppMessage(context, state.t('biometricUnavailable'), error: true);
        return;
      }
      try {
        approvalToken = await state.api.biometricApproval();
      } catch (e) {
        if (mounted) setState(() => _error = e.toString());
        return;
      }
    } else {
      pin = await askPin(context, state.t('confirmWithPin'), state.t('enterPinToConfirm'));
      if (pin == null || pin.isEmpty) return;
      if (pin.length != 4 && pin.length != 6) {
        if (mounted) setState(() => _error = state.t('pinInvalid'));
        return;
      }
    }

    if (!mounted) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final res = await state.api.createWithdrawal(
        phone: widget.phone,
        operatorCode: _operatorCode,
        amount: _quote!.amount,
        pin: pin,
        approvalToken: approvalToken,
        idempotencyKey: _idempotencyKey!,
      );
      final tx = TransactionInfo.fromJson(Map<String, dynamic>.from(res['transaction'] as Map));
      if (!mounted) return;
      Navigator.of(context).pushReplacement(
        MaterialPageRoute(builder: (_) => TransactionDetailScreen(transactionId: tx.id, initial: tx)),
      );
    } catch (e) {
      if (!mounted) return;
      setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final ops = state.operators;
    final quote = _quote;
    final limits = quote?.limits ?? state.limits;
    return Scaffold(
      appBar: AppBar(title: Text(state.t('withdrawTitle'))),
      body: Stack(
        fit: StackFit.expand,
        children: [
          SafeArea(
            child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionCard(
                title: state.t('recipient'),
                child: Column(
                  children: [
                    KeyValueRow(
                      label: PhoneUtils.formatDisplay(widget.phone),
                      value: state.operatorName(_operatorCode),
                      strong: true,
                    ),
                    const Divider(height: 20),
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: ops.map<Widget>((op) {
                        final selected = op.code == _operatorCode;
                        return ChoiceChip(
                          label: Text(op.serviceName),
                          selected: selected,
                          onSelected: _submitting
                              ? null
                              : (_) {
                                  setState(() {
                                    _operatorCode = op.code;
                                    _quote = null;
                                    _idempotencyKey = null;
                                  });
                                },
                        );
                      }).toList(),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              SectionCard(
                title: state.t('amount'),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextField(
                      controller: _amount,
                      keyboardType: TextInputType.number,
                      enabled: !_submitting,
                      onChanged: (_) => _onEdited(),
                      decoration: InputDecoration(
                        labelText: state.t('amountAr'),
                        suffixText: 'Ar',
                        prefixIcon: const Icon(Icons.payments_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton.icon(
                      onPressed: _quoting || _submitting ? null : _computeQuote,
                      icon: _quoting
                          ? const SizedBox(height: 18, width: 18, child: CircularProgressIndicator(strokeWidth: 2))
                          : const Icon(Icons.calculate_outlined),
                      label: Text(state.t('computeFees')),
                    ),
                  ],
                ),
              ),
              if (quote != null) ...[
                const SizedBox(height: 16),
                SectionCard(
                  title: state.t('fee'),
                  child: Column(
                    children: [
                      KeyValueRow(label: state.t('amount'), value: PhoneUtils.ariary(quote.amount)),
                      KeyValueRow(label: state.t('fee'), value: PhoneUtils.ariary(quote.fee)),
                      const Divider(height: 16),
                      KeyValueRow(label: state.t('total'), value: PhoneUtils.ariary(quote.total), strong: true),
                    ],
                  ),
                ),
              ],
              if (limits.isNotEmpty) ...[
                const SizedBox(height: 16),
                SectionCard(
                  title: state.t('limits'),
                  child: Column(
                    children: [
                      if (limits['transaction'] != null)
                        KeyValueRow(label: state.t('transactionLimit'), value: PhoneUtils.ariary(limits['transaction']!)),
                      if (limits['daily'] != null)
                        KeyValueRow(label: state.t('dailyLimit'), value: PhoneUtils.ariary(limits['daily']!)),
                      if (limits['monthly'] != null)
                        KeyValueRow(label: state.t('monthlyLimit'), value: PhoneUtils.ariary(limits['monthly']!)),
                    ],
                  ),
                ),
              ],
              if (_error != null) ...[
                const SizedBox(height: 14),
                ErrorBanner(_error),
              ],
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: _submitting || _quoting ? null : _validate,
                icon: _submitting
                    ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.lock_open),
                label: Text(state.t('validate')),
              ),
              const SizedBox(height: 10),
              Text(
                state.t('operatorNote'),
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.outline),
              ),
            ],
          ),
            ),
          ),
          Positioned.fill(
            child: LoadingOverlay(visible: _submitting, message: state.t('loading')),
          ),
        ],
      ),
    );
  }
}

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../app_state.dart';
import '../models.dart';
import '../phone_utils.dart';
import '../widgets.dart';
import 'withdraw_screen.dart';

class ConfirmNumberScreen extends StatefulWidget {
  final String? initialPhone;
  final String? initialOperatorCode;
  final int? initialAmount;
  const ConfirmNumberScreen({
    super.key,
    this.initialPhone,
    this.initialOperatorCode,
    this.initialAmount,
  });

  @override
  State<ConfirmNumberScreen> createState() => _ConfirmNumberScreenState();
}

class _ConfirmNumberScreenState extends State<ConfirmNumberScreen> {
  late final TextEditingController _phone;
  String? _operatorCode;
  bool _detecting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    final normalized = PhoneUtils.normalize(widget.initialPhone);
    _phone = TextEditingController(text: normalized ?? widget.initialPhone ?? '');
    _operatorCode = widget.initialOperatorCode ?? _localDetect();
    if (normalized != null && widget.initialOperatorCode == null) _detectOnline(normalized);
  }

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  String? _localDetect() {
    final state = context.read<AppState>();
    return state.detectOperatorCode(_phone.text);
  }

  Future<void> _detectOnline(String phone) async {
    final state = context.read<AppState>();
    setState(() => _detecting = true);
    try {
      final res = await state.api.detectOperator(phone);
      if (!mounted) return;
      final op = res['operator'];
      if (op is Map) {
        final code = op['code'] as String?;
        if (code != null) setState(() => _operatorCode = code);
      }
    } catch (_) {
      // La détection hors ligne reste valable.
    } finally {
      if (mounted) setState(() => _detecting = false);
    }
  }

  void _onPhoneChanged(String value) {
    final detected = _localDetect();
    setState(() {
      _operatorCode = detected ?? _operatorCode;
      _error = null;
    });
  }

  void _continue() {
    final state = context.read<AppState>();
    final normalized = PhoneUtils.normalize(_phone.text);
    if (normalized == null) {
      setState(() => _error = state.t('invalidNumber'));
      return;
    }
    if (_operatorCode == null) {
      setState(() => _error = state.t('operatorManual'));
      return;
    }
    setState(() => _error = null);
    Navigator.of(context).push(
      MaterialPageRoute(
        builder: (_) => WithdrawScreen(
          phone: normalized,
          operatorCode: _operatorCode!,
          initialAmount: widget.initialAmount,
        ),
      ),
    );
  }

  Future<void> _addFavorite() async {
    final state = context.read<AppState>();
    final normalized = PhoneUtils.normalize(_phone.text);
    if (normalized == null) {
      setState(() => _error = state.t('invalidNumber'));
      return;
    }
    final controller = TextEditingController(text: PhoneUtils.formatDisplay(normalized));
    final label = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(state.t('addFavorite')),
        content: TextField(
          controller: controller,
          decoration: InputDecoration(labelText: state.t('label')),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(state.t('cancel'))),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, controller.text.trim()),
            child: Text(state.t('save')),
          ),
        ],
      ),
    );
    if (label == null || label.isEmpty) return;
    try {
      await state.api.addFavorite(label, normalized);
      if (mounted) showAppMessage(context, state.t('saved'));
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final ops = state.operators;
    final normalized = PhoneUtils.normalize(_phone.text);
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('confirmNumber')),
        actions: [
          IconButton(
            onPressed: _addFavorite,
            icon: const Icon(Icons.star_outline),
            tooltip: state.t('addFavorite'),
          ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionCard(
                title: state.t('detectedNumber'),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (normalized != null)
                      Text(
                        PhoneUtils.formatDisplay(normalized),
                        textAlign: TextAlign.center,
                        style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800, letterSpacing: 1),
                      ),
                    const SizedBox(height: 14),
                    TextField(
                      controller: _phone,
                      keyboardType: TextInputType.phone,
                      onChanged: _onPhoneChanged,
                      decoration: InputDecoration(
                        labelText: state.t('correctNumber'),
                        hintText: state.t('phoneHint'),
                        prefixIcon: const Icon(Icons.edit_outlined),
                      ),
                    ),
                    if (normalized != null) ...[
                      const SizedBox(height: 6),
                      Text(
                        normalized,
                        textAlign: TextAlign.center,
                        style: TextStyle(color: Theme.of(context).colorScheme.outline, fontSize: 13),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 16),
              SectionCard(
                title: _operatorCode != null ? state.t('operatorDetected') : state.t('operatorManual'),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_detecting) const LinearProgressIndicator(),
                    Wrap(
                      spacing: 10,
                      runSpacing: 10,
                      children: ops.map<Widget>((op) {
                        final selected = op.code == _operatorCode;
                        return ChoiceChip(
                          label: Text(op.serviceName),
                          selected: selected,
                          onSelected: (_) => setState(() => _operatorCode = op.code),
                        );
                      }).toList(),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      state.t('operatorNote'),
                      style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.outline),
                    ),
                  ],
                ),
              ),
              if (_error != null) ...[const SizedBox(height: 12), ErrorBanner(_error)],
              if (widget.initialAmount != null) ...[
                const SizedBox(height: 12),
                SectionCard(
                  title: state.t('detectedAmount'),
                  child: KeyValueRow(
                    label: state.t('amount'),
                    value: PhoneUtils.ariary(widget.initialAmount!),
                    strong: true,
                  ),
                ),
              ],
              const SizedBox(height: 20),
              FilledButton.icon(
                onPressed: _continue,
                icon: const Icon(Icons.arrow_forward),
                label: Text(state.t('continue')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Ouvre l'écran de confirmation pour un numéro ou un texte OCR/QR.
void openConfirmFromText(BuildContext context, String rawText, {bool fromQr = false}) {
  final parsed = PhoneUtils.parseScan(rawText);
  if (parsed.phone == null) {
    final state = context.read<AppState>();
    showAppMessage(context, state.t('noNumberFound'), error: true);
    return;
  }
  Navigator.of(context).push(
    MaterialPageRoute(
      builder: (_) => ConfirmNumberScreen(
        initialPhone: parsed.phone,
        initialOperatorCode: parsed.operatorCode,
        initialAmount: parsed.amount,
      ),
    ),
  );
}

List<OperatorInfo> withOperatorPrefix(List<OperatorInfo> ops, String code) =>
    ops.where((o) => o.code == code).toList();

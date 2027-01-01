import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../widgets.dart';

/// Carte de recharge (crédit) : code lu par scan, modifiable et copiable.
class ScratchCardScreen extends StatefulWidget {
  final String? initialOperatorCode;
  final String? initialCode;
  final String? ussd;
  const ScratchCardScreen({
    super.key,
    this.initialOperatorCode,
    this.initialCode,
    this.ussd,
  });

  @override
  State<ScratchCardScreen> createState() => _ScratchCardScreenState();
}

class _ScratchCardScreenState extends State<ScratchCardScreen> {
  static const List<Map<String, String>> _operators = [
    {'code': 'orange', 'label': 'Orange'},
    {'code': 'airtel', 'label': 'Airtel'},
    {'code': 'telma', 'label': 'Yas'},
  ];

  late final TextEditingController _code;
  String? _operatorCode;
  String? _error;

  @override
  void initState() {
    super.initState();
    _operatorCode = widget.initialOperatorCode;
    _code = TextEditingController(text: widget.initialCode ?? '');
  }

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  String get _cleanCode => _code.text.replaceAll(RegExp(r'[^0-9]'), '');

  Future<void> _copy() async {
    final state = context.read<AppState>();
    if (_cleanCode.isEmpty) {
      setState(() => _error = state.t('codeRequired'));
      return;
    }
    setState(() => _error = null);
    await Clipboard.setData(ClipboardData(text: _cleanCode));
    if (mounted) showAppMessage(context, state.t('copied'));
  }

  Future<void> _dialUssd(String rawUssd) async {
    final state = context.read<AppState>();
    var ussd = rawUssd.replaceAll('CODE', _cleanCode);
    final original = widget.initialCode;
    if (original != null && original.isNotEmpty && original != _cleanCode) {
      ussd = ussd.replaceAll(original, _cleanCode);
    }
    final uri = Uri.parse('tel:${Uri.encodeComponent(ussd)}');
    try {
      final ok = await launchUrl(uri);
      if (!ok) throw Exception('dial');
    } catch (_) {
      await Clipboard.setData(ClipboardData(text: ussd));
      if (mounted) showAppMessage(context, '${state.t('copied')} : $ussd');
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final ussd = widget.ussd;
    final canDial = ussd != null && ussd.isNotEmpty && _cleanCode.isNotEmpty;
    return Scaffold(
      appBar: AppBar(title: Text(state.t('scratchTitle'))),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionCard(
                title: state.t('operator'),
                child: Wrap(
                  spacing: 10,
                  runSpacing: 10,
                  children: _operators.map<Widget>((op) {
                    final selected = op['code'] == _operatorCode;
                    return ChoiceChip(
                      label: Text(op['label']!),
                      selected: selected,
                      onSelected: (_) => setState(() => _operatorCode = op['code']),
                    );
                  }).toList(),
                ),
              ),
              const SizedBox(height: 16),
              SectionCard(
                title: state.t('rechargeCode'),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextField(
                      controller: _code,
                      keyboardType: TextInputType.number,
                      onChanged: (_) => setState(() => _error = null),
                      style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, letterSpacing: 1),
                      decoration: InputDecoration(
                        labelText: state.t('rechargeCode'),
                        prefixIcon: const Icon(Icons.confirmation_number_outlined),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      state.t('scratchInstruction'),
                      style: TextStyle(fontSize: 12, color: Theme.of(context).colorScheme.outline),
                    ),
                  ],
                ),
              ),
              if (_error != null) ...[const SizedBox(height: 12), ErrorBanner(_error)],
              const SizedBox(height: 20),
              if (canDial) ...[
                FilledButton.icon(
                  onPressed: () => _dialUssd(ussd),
                  icon: const Icon(Icons.dialpad),
                  label: Text(state.t('dialScratchCode')),
                ),
                const SizedBox(height: 10),
              ],
              OutlinedButton.icon(
                onPressed: _copy,
                icon: const Icon(Icons.copy),
                label: Text(state.t('copyCode')),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

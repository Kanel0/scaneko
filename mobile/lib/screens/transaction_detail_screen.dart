import 'dart:async';
import 'dart:typed_data';

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../app_state.dart';
import '../models.dart';
import '../phone_utils.dart';
import '../widgets.dart';

class TransactionDetailScreen extends StatefulWidget {
  final String transactionId;
  final TransactionInfo? initial;
  const TransactionDetailScreen({super.key, required this.transactionId, this.initial});

  @override
  State<TransactionDetailScreen> createState() => _TransactionDetailScreenState();
}

class _TransactionDetailScreenState extends State<TransactionDetailScreen> {
  TransactionInfo? _tx;
  Timer? _timer;
  bool _loading = false;
  bool _actionBusy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tx = widget.initial;
    _load();
    _timer = Timer.periodic(const Duration(seconds: 2), (_) {
      if (_tx != null && _tx!.isActive) _load(silent: true);
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  Future<void> _load({bool silent = false}) async {
    final state = context.read<AppState>();
    if (!silent) setState(() => _loading = true);
    try {
      final tx = await state.api.getTransaction(widget.transactionId);
      if (!mounted) return;
      setState(() {
        _tx = tx;
        _error = null;
      });
      if (tx.isTerminal) _timer?.cancel();
    } catch (e) {
      if (!mounted) return;
      if (!silent) setState(() => _error = e.toString());
    } finally {
      if (mounted && !silent) setState(() => _loading = false);
    }
  }

  Future<void> _cancel() async {
    final state = context.read<AppState>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(state.t('cancelTransaction')),
        content: Text(state.t('cancel')),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(state.t('close'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(state.t('ok'))),
        ],
      ),
    );
    if (ok != true || !mounted) return;
    setState(() => _actionBusy = true);
    try {
      final tx = await state.api.cancelTransaction(widget.transactionId);
      if (!mounted) return;
      setState(() => _tx = tx);
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _confirmUssd(bool confirmed) async {
    final state = context.read<AppState>();
    setState(() => _actionBusy = true);
    try {
      final tx = await state.api.confirmUssd(widget.transactionId, confirmed);
      if (!mounted) return;
      setState(() => _tx = tx);
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _shareReceipt(TransactionInfo tx) async {
    final state = context.read<AppState>();
    setState(() => _actionBusy = true);
    try {
      final Uint8List bytes = await state.api.receiptPdf(tx.id);
      await SharePlus.instance.share(
        ShareParams(
          files: [
            XFile.fromData(
              bytes,
              mimeType: 'application/pdf',
              name: 'recu-${tx.reference}.pdf',
            ),
          ],
          text: '${state.t('receipt')} ${tx.reference} - ${PhoneUtils.ariary(tx.total)}',
          subject: 'Reçu ${tx.reference}',
        ),
      );
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _actionBusy = false);
    }
  }

  Future<void> _dialUssd(String code) async {
    final state = context.read<AppState>();
    final uri = Uri.parse('tel:${Uri.encodeComponent(code)}');
    try {
      final ok = await launchUrl(uri);
      if (!ok) throw Exception('dial');
    } catch (_) {
      await Clipboard.setData(ClipboardData(text: code));
      if (mounted) showAppMessage(context, '${state.t('copied')} : $code');
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final tx = _tx;
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('transactionDetail')),
        actions: [
          IconButton(
            onPressed: _loading ? null : () => _load(),
            icon: const Icon(Icons.refresh),
            tooltip: state.t('refresh'),
          ),
        ],
      ),
      body: SafeArea(
        child: tx == null
            ? Center(
                child: _error != null
                    ? Padding(
                        padding: const EdgeInsets.all(20),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            ErrorBanner(_error),
                            const SizedBox(height: 12),
                            FilledButton(onPressed: () => _load(), child: Text(state.t('retry'))),
                          ],
                        ),
                      )
                    : const CircularProgressIndicator(),
              )
            : RefreshIndicator(
                onRefresh: () => _load(),
                child: ListView(
                  padding: const EdgeInsets.all(20),
                  children: [
                    Column(
                      children: [
                        StatusChip(status: tx.status, label: state.statusLabel(tx.status), large: true),
                        const SizedBox(height: 12),
                        Text(
                          PhoneUtils.ariary(tx.total),
                          style: Theme.of(context).textTheme.headlineMedium?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          state.operatorName(tx.operatorCode),
                          style: TextStyle(color: Theme.of(context).colorScheme.onSurfaceVariant),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),
                    SectionCard(
                      title: state.t('reference'),
                      child: Column(
                        children: [
                          KeyValueRow(label: state.t('reference'), value: tx.reference, strong: true),
                          KeyValueRow(label: state.t('recipient'), value: PhoneUtils.formatDisplay(tx.clientPhone)),
                          KeyValueRow(label: state.t('amount'), value: PhoneUtils.ariary(tx.amount)),
                          KeyValueRow(label: state.t('fee'), value: PhoneUtils.ariary(tx.fee)),
                          KeyValueRow(label: state.t('total'), value: PhoneUtils.ariary(tx.total), strong: true),
                          KeyValueRow(label: state.t('date'), value: formatDate(tx.createdAt)),
                        ],
                      ),
                    ),
                    if (tx.failureMessage != null && tx.failureMessage!.isNotEmpty) ...[
                      const SizedBox(height: 14),
                      ErrorBanner(tx.failureMessage),
                    ],
                    if (tx.status == 'ussd_pending' && tx.ussdCode != null) ...[
                      const SizedBox(height: 16),
                      SectionCard(
                        title: state.t('ussdCode'),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            SelectableText(
                              tx.ussdCode!,
                              textAlign: TextAlign.center,
                              style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, letterSpacing: 1),
                            ),
                            const SizedBox(height: 12),
                            FilledButton.icon(
                              onPressed: () => _dialUssd(tx.ussdCode!),
                              icon: const Icon(Icons.dialpad),
                              label: Text(state.t('dialUssd')),
                            ),
                            const SizedBox(height: 10),
                            Row(
                              children: [
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: _actionBusy ? null : () => _confirmUssd(true),
                                    child: Text(state.t('confirmUssd')),
                                  ),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: OutlinedButton(
                                    onPressed: _actionBusy ? null : () => _confirmUssd(false),
                                    child: Text(state.t('ussdDeclined')),
                                  ),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                    if (tx.isActive) ...[
                      const SizedBox(height: 16),
                      OutlinedButton.icon(
                        onPressed: _actionBusy ? null : _cancel,
                        icon: const Icon(Icons.cancel_outlined),
                        label: Text(state.t('cancelTransaction')),
                      ),
                    ],
                    const SizedBox(height: 16),
                    FilledButton.icon(
                      onPressed: _actionBusy ? null : () => _shareReceipt(tx),
                      icon: const Icon(Icons.picture_as_pdf_outlined),
                      label: Text(state.t('shareReceipt')),
                    ),
                    if (tx.events.isNotEmpty) ...[
                      const SizedBox(height: 20),
                      SectionCard(
                        title: state.t('timeline'),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: tx.events.map((e) => _EventRow(event: e, label: state.statusLabel(e.status))).toList(),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
      ),
    );
  }
}

class _EventRow extends StatelessWidget {
  final TransactionEvent event;
  final String label;
  const _EventRow({required this.event, required this.label});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            margin: const EdgeInsets.only(top: 4),
            width: 10,
            height: 10,
            decoration: BoxDecoration(color: Theme.of(context).colorScheme.primary, shape: BoxShape.circle),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(fontWeight: FontWeight.w700)),
                if (event.message != null && event.message!.isNotEmpty)
                  Text(event.message!, style: TextStyle(fontSize: 13, color: Theme.of(context).colorScheme.onSurfaceVariant)),
              ],
            ),
          ),
          Text(formatDate(event.createdAt), style: TextStyle(fontSize: 11, color: Theme.of(context).colorScheme.outline)),
        ],
      ),
    );
  }
}

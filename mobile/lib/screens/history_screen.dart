import 'dart:typed_data';

import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';
import 'package:share_plus/share_plus.dart';

import '../app_state.dart';
import '../models.dart';
import '../phone_utils.dart';
import '../widgets.dart';
import 'transaction_detail_screen.dart';

class HistoryScreen extends StatefulWidget {
  const HistoryScreen({super.key});

  @override
  State<HistoryScreen> createState() => _HistoryScreenState();
}

class _HistoryScreenState extends State<HistoryScreen> {
  final List<TransactionInfo> _items = [];
  bool _loading = false;
  bool _loadingMore = false;
  bool _exporting = false;
  bool _showFilters = false;
  String? _error;
  int _page = 1;
  int _total = 0;

  String _status = '';
  String _operatorCode = '';
  DateTime? _dateFrom;
  DateTime? _dateTo;
  final _minAmount = TextEditingController();
  final _maxAmount = TextEditingController();

  @override
  void initState() {
    super.initState();
    _load(reset: true);
  }

  @override
  void dispose() {
    _minAmount.dispose();
    _maxAmount.dispose();
    super.dispose();
  }

  Map<String, String> _queryParams() {
    final from = _dateFrom == null
        ? null
        : DateTime(_dateFrom!.year, _dateFrom!.month, _dateFrom!.day, 0, 0, 0).toIso8601String();
    final to = _dateTo == null
        ? null
        : DateTime(_dateTo!.year, _dateTo!.month, _dateTo!.day, 23, 59, 59).toIso8601String();
    final min = int.tryParse(_minAmount.text.trim());
    final max = int.tryParse(_maxAmount.text.trim());
    return {
      if (_status.isNotEmpty) 'status': _status,
      if (_operatorCode.isNotEmpty) 'operatorCode': _operatorCode,
      if (from != null) 'dateFrom': from,
      if (to != null) 'dateTo': to,
      if (min != null) 'minAmount': '$min',
      if (max != null) 'maxAmount': '$max',
    };
  }

  Future<void> _load({bool reset = false}) async {
    final state = context.read<AppState>();
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
        _page = 1;
      });
    } else {
      setState(() => _loadingMore = true);
    }
    try {
      final params = _queryParams();
      final data = await state.api.listTransactions(
        page: reset ? 1 : _page + 1,
        limit: 20,
        status: params['status'],
        operatorCode: params['operatorCode'],
        dateFrom: params['dateFrom'],
        dateTo: params['dateTo'],
        minAmount: int.tryParse(params['minAmount'] ?? ''),
        maxAmount: int.tryParse(params['maxAmount'] ?? ''),
      );
      final list = (data['items'] as List)
          .map((e) => TransactionInfo.fromJson(Map<String, dynamic>.from(e as Map)))
          .toList();
      if (!mounted) return;
      setState(() {
        if (reset) {
          _items
            ..clear()
            ..addAll(list);
          _page = 1;
        } else {
          _items.addAll(list);
          _page += 1;
        }
        _total = (data['total'] as num?)?.toInt() ?? _items.length;
        _error = null;
      });
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  Future<void> _export(String format) async {
    final state = context.read<AppState>();
    setState(() => _exporting = true);
    try {
      final params = _queryParams();
      final Uint8List bytes = await state.api.exportHistory(
        format: format,
        status: params['status'],
        operatorCode: params['operatorCode'],
        dateFrom: params['dateFrom'],
        dateTo: params['dateTo'],
        minAmount: int.tryParse(params['minAmount'] ?? ''),
        maxAmount: int.tryParse(params['maxAmount'] ?? ''),
      );
      final stamp = DateTime.now().toIso8601String().substring(0, 10);
      final mime = format == 'pdf' ? 'application/pdf' : 'text/csv';
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile.fromData(bytes, mimeType: mime, name: 'scanmoney-historique-$stamp.$format')],
          subject: '${state.t('historyTitle')} ScanMoney',
          text: '${state.t('historyTitle')} ScanMoney',
        ),
      );
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  Future<void> _pickDate(bool from) async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: (from ? _dateFrom : _dateTo) ?? now,
      firstDate: DateTime(2020),
      lastDate: DateTime(now.year + 1),
    );
    if (picked == null) return;
    setState(() {
      if (from) {
        _dateFrom = picked;
      } else {
        _dateTo = picked;
      }
    });
  }

  void _resetFilters() {
    setState(() {
      _status = '';
      _operatorCode = '';
      _dateFrom = null;
      _dateTo = null;
      _minAmount.clear();
      _maxAmount.clear();
    });
    _load(reset: true);
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final statuses = ['', 'pending', 'processing', 'success', 'failed', 'cancelled', 'ussd_pending'];
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('historyTitle')),
        actions: [
          IconButton(
            tooltip: state.t('filter'),
            onPressed: () => setState(() => _showFilters = !_showFilters),
            icon: Icon(_showFilters ? Icons.filter_alt : Icons.filter_alt_outlined),
          ),
          IconButton(
            tooltip: state.t('refresh'),
            onPressed: _loading ? null : () => _load(reset: true),
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: Stack(
        children: [
          Column(
            children: [
              AnimatedCrossFade(
                duration: const Duration(milliseconds: 280),
                sizeCurve: Curves.easeOutCubic,
                crossFadeState: _showFilters ? CrossFadeState.showSecond : CrossFadeState.showFirst,
                firstChild: const SizedBox.shrink(),
                secondChild: Container(
                  color: Colors.white,
                  padding: const EdgeInsets.fromLTRB(16, 12, 16, 16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _status,
                          decoration: InputDecoration(labelText: state.t('status'), isDense: true),
                          items: statuses
                              .map((s) => DropdownMenuItem(
                                    value: s,
                                    child: Text(s.isEmpty ? state.t('all') : state.statusLabel(s)),
                                  ))
                              .toList(),
                          onChanged: (v) => setState(() => _status = v ?? ''),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: DropdownButtonFormField<String>(
                          initialValue: _operatorCode,
                          decoration: InputDecoration(labelText: state.t('operator'), isDense: true),
                          items: [
                            DropdownMenuItem(value: '', child: Text(state.t('all'))),
                            ...state.operators.map(
                              (op) => DropdownMenuItem(value: op.code, child: Text(op.serviceName)),
                            ),
                          ],
                          onChanged: (v) => setState(() => _operatorCode = v ?? ''),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pickDate(true),
                          icon: const Icon(Icons.calendar_today, size: 18),
                          label: Text(_dateFrom == null ? state.t('fromDate') : formatDate(_dateFrom!.toIso8601String()).split(' ').first),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: () => _pickDate(false),
                          icon: const Icon(Icons.calendar_today, size: 18),
                          label: Text(_dateTo == null ? state.t('toDate') : formatDate(_dateTo!.toIso8601String()).split(' ').first),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: _minAmount,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(labelText: state.t('minAmount'), isDense: true),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: _maxAmount,
                          keyboardType: TextInputType.number,
                          decoration: InputDecoration(labelText: state.t('maxAmount'), isDense: true),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: FilledButton(
                          onPressed: () {
                            setState(() => _showFilters = false);
                            _load(reset: true);
                          },
                          child: Text(state.t('apply')),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: OutlinedButton(
                          onPressed: _resetFilters,
                          child: Text(state.t('reset')),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            ),
          Expanded(
            child: AnimatedSwitcher(
              duration: const Duration(milliseconds: 300),
              child: _loading
                  ? LoadingState(key: const ValueKey('loading'), message: state.t('loading'))
                  : _items.isEmpty
                      ? EmptyState(
                          key: const ValueKey('empty'),
                          icon: Icons.receipt_long_outlined,
                          message: _error ?? state.t('noTransactions'),
                        )
                      : RefreshIndicator(
                          key: const ValueKey('list'),
                          onRefresh: () => _load(reset: true),
                          child: ListView.separated(
                            padding: const EdgeInsets.all(16),
                            itemCount: _items.length + 1,
                            separatorBuilder: (_, __) => const SizedBox(height: 10),
                            itemBuilder: (context, index) {
                              if (index == _items.length) {
                                return Padding(
                                  padding: const EdgeInsets.only(top: 6),
                                  child: Column(
                                    children: [
                                      Text('${_items.length} / $_total ${state.t('operations')}',
                                          style: TextStyle(color: Theme.of(context).colorScheme.outline, fontSize: 12)),
                                      if (_items.length < _total) ...[
                                        const SizedBox(height: 8),
                                        OutlinedButton(
                                          onPressed: _loadingMore ? null : () => _load(),
                                          child: _loadingMore
                                              ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                                              : Text(state.t('loadMore')),
                                        ),
                                      ],
                                    ],
                                  ),
                                );
                              }
                              final tx = _items[index];
                              return FadeSlideIn(
                                key: ValueKey(tx.id),
                                delay: Duration(milliseconds: index.clamp(0, 8) * 35),
                                child: _TransactionCard(transaction: tx, onTap: () => _openDetail(tx)),
                              );
                            },
                          ),
                        ),
            ),
          ),
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
            child: SafeArea(
              top: false,
              child: Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _exporting ? null : () => _export('csv'),
                      icon: const Icon(Icons.table_chart_outlined, size: 18),
                      label: Text(state.t('exportCsv')),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: _exporting ? null : () => _export('pdf'),
                      icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                      label: Text(state.t('exportPdf')),
                    ),
                  ),
                ],
              ),
            ),
          ),
            ],
          ),
          Positioned.fill(
            child: LoadingOverlay(visible: _exporting, message: state.t('loading')),
          ),
        ],
      ),
    );
  }

  Future<void> _openDetail(TransactionInfo tx) async {
    await Navigator.of(context).push(
      MaterialPageRoute(builder: (_) => TransactionDetailScreen(transactionId: tx.id, initial: tx)),
    );
    if (mounted) _load(reset: true);
  }
}

class _TransactionCard extends StatelessWidget {
  final TransactionInfo transaction;
  final VoidCallback onTap;
  const _TransactionCard({required this.transaction, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final scheme = Theme.of(context).colorScheme;
    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(14),
          child: Row(
            children: [
              CircleAvatar(
                backgroundColor: scheme.primaryContainer,
                child: Icon(Icons.money, color: scheme.onPrimaryContainer),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(PhoneUtils.ariary(transaction.total),
                        style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 16)),
                    const SizedBox(height: 2),
                    Text('${state.operatorName(transaction.operatorCode)} · ${PhoneUtils.formatDisplay(transaction.clientPhone)}',
                        style: TextStyle(fontSize: 12, color: scheme.onSurfaceVariant)),
                    const SizedBox(height: 2),
                    Text('${transaction.reference} · ${formatDate(transaction.createdAt)}',
                        style: TextStyle(fontSize: 11, color: scheme.outline)),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              StatusChip(status: transaction.status, label: state.statusLabel(transaction.status)),
            ],
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_contacts/flutter_contacts.dart';
import 'package:google_mlkit_text_recognition/google_mlkit_text_recognition.dart';
import 'package:image_picker/image_picker.dart';
import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';
import 'package:provider/provider.dart';

import '../app_state.dart';
import '../phone_utils.dart';
import '../widgets.dart';
import 'confirm_number_screen.dart';
import 'scratch_card_screen.dart';

class ScannerScreen extends StatefulWidget {
  const ScannerScreen({super.key});

  @override
  State<ScannerScreen> createState() => _ScannerScreenState();
}

class _ScannerScreenState extends State<ScannerScreen> {
  final MobileScannerController _controller = MobileScannerController(
    detectionSpeed: DetectionSpeed.noDuplicates,
  );
  bool _busy = false;
  bool _qrHandled = false;
  bool _torchOn = false;
  String? _status;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    final scheme = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('scanTitle')),
        actions: [
          IconButton(
            tooltip: state.t('torch'),
            onPressed: () async {
              await _controller.toggleTorch();
              setState(() => _torchOn = !_torchOn);
            },
            icon: Icon(_torchOn ? Icons.flash_on : Icons.flash_off),
          ),
        ],
      ),
      body: Column(
        children: [
          Expanded(
            child: Stack(
              fit: StackFit.expand,
              children: [
                MobileScanner(
                  controller: _controller,
                  onDetect: (capture) {
                    if (_qrHandled || _busy) return;
                    for (final barcode in capture.barcodes) {
                      final raw = barcode.rawValue;
                      if (raw != null && raw.trim().isNotEmpty) {
                        _onQr(raw);
                        break;
                      }
                    }
                  },
                ),
                // Cadre de visée
                IgnorePointer(
                  child: Center(
                    child: Container(
                      width: 280,
                      height: 170,
                      decoration: BoxDecoration(
                        border: Border.all(color: Colors.white, width: 3),
                        borderRadius: BorderRadius.circular(16),
                      ),
                    ),
                  ),
                ),
                Positioned(
                  left: 16,
                  right: 16,
                  bottom: 12,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: Colors.black54,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      _status ?? state.t('scanHint'),
                      textAlign: TextAlign.center,
                      style: const TextStyle(color: Colors.white, fontSize: 13),
                    ),
                  ),
                ),
                if (_busy)
                  LoadingOverlay(visible: true, message: state.t('ocrProgress')),
              ],
            ),
          ),
          Container(
            color: Colors.white,
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 16),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: _ActionTile(
                          icon: Icons.document_scanner_outlined,
                          label: state.t('scanText'),
                          color: scheme.primary,
                          onTap: _busy ? null : () => _runOcr(ImageSource.camera),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _ActionTile(
                          icon: Icons.photo_library_outlined,
                          label: state.t('importImage'),
                          color: scheme.primary,
                          onTap: _busy ? null : () => _runOcr(ImageSource.gallery),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _ActionTile(
                          icon: Icons.keyboard_outlined,
                          label: state.t('manualEntry'),
                          color: scheme.secondary,
                          onTap: _busy ? null : _manualEntry,
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: _ActionTile(
                          icon: Icons.contacts_outlined,
                          label: state.t('fromContacts'),
                          color: scheme.secondary,
                          onTap: _busy ? null : _pickContact,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: _ActionTile(
                          icon: Icons.confirmation_number_outlined,
                          label: state.t('scanScratchCard'),
                          color: scheme.primary,
                          onTap: _busy ? null : () => _runOcr(ImageSource.camera, scratch: true),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }

  Future<void> _onQr(String raw) async {
    _qrHandled = true;
    final parsed = PhoneUtils.parseScan(raw);
    final number = parsed.phone;
    if (!mounted) return;
    if (number != null) {
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ConfirmNumberScreen(
            initialPhone: number,
            initialOperatorCode: parsed.operatorCode,
            initialAmount: parsed.amount,
          ),
        ),
      );
      _qrHandled = false;
      return;
    }
    final card = PhoneUtils.parseScratch(raw);
    if (card.hasCode) {
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => ScratchCardScreen(
            initialOperatorCode: card.operatorCode,
            initialCode: card.code,
            ussd: card.ussd,
          ),
        ),
      );
      _qrHandled = false;
      return;
    }
    final state = context.read<AppState>();
    showAppMessage(context, state.t('noNumberFound'), error: true);
    await Future.delayed(const Duration(seconds: 2));
    _qrHandled = false;
  }

  Future<void> _runOcr(ImageSource source, {bool scratch = false}) async {
    final state = context.read<AppState>();
    // La reconnaissance de texte (ML Kit) n'existe pas sur navigateur.
    if (kIsWeb) {
      showAppMessage(context, state.t('webUnsupported'), error: true);
      return;
    }
    setState(() {
      _busy = true;
      _status = null;
    });
    // Libère la caméra avant d'ouvrir l'appareil photo de l'OCR.
    try {
      await _controller.stop();
    } catch (_) {}
    final picker = ImagePicker();
    String? path;
    try {
      final file = await picker.pickImage(source: source, imageQuality: 95);
      path = file?.path;
    } catch (_) {
      path = null;
    }
    if (path == null) {
      if (mounted) {
        setState(() => _busy = false);
        _restartCamera();
      }
      return;
    }
    final recognizer = TextRecognizer(script: TextRecognitionScript.latin);
    try {
      final input = InputImage.fromFilePath(path);
      final result = await recognizer.processImage(input);
      if (!mounted) return;
      setState(() => _busy = false);

      if (scratch) {
        final card = PhoneUtils.parseScratch(result.text);
        if (!card.hasCode) {
          setState(() => _status = state.t('noScratchCode'));
          showAppMessage(context, state.t('noScratchCode'), error: true);
          _restartCamera();
          return;
        }
        await _restartCamera();
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => ScratchCardScreen(
              initialOperatorCode: card.operatorCode,
              initialCode: card.code,
              ussd: card.ussd,
            ),
          ),
        );
        return;
      }

      final parsed = PhoneUtils.parseScan(result.text);
      if (parsed.phone != null) {
        await _restartCamera();
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => ConfirmNumberScreen(
              initialPhone: parsed.phone,
              initialOperatorCode: parsed.operatorCode,
              initialAmount: parsed.amount,
            ),
          ),
        );
        return;
      }
      final card = PhoneUtils.parseScratch(result.text);
      if (card.hasCode) {
        await _restartCamera();
        if (!mounted) return;
        await Navigator.of(context).push(
          MaterialPageRoute(
            builder: (_) => ScratchCardScreen(
              initialOperatorCode: card.operatorCode,
              initialCode: card.code,
              ussd: card.ussd,
            ),
          ),
        );
        return;
      }
      setState(() => _status = state.t('noNumberFound'));
      showAppMessage(context, state.t('noNumberFound'), error: true);
      _restartCamera();
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showAppMessage(context, e.toString(), error: true);
        _restartCamera();
      }
    } finally {
      await recognizer.close();
    }
  }

  Future<void> _restartCamera() async {
    try {
      await _controller.start();
    } catch (_) {}
  }

  Future<void> _manualEntry() async {
    final state = context.read<AppState>();
    final controller = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(state.t('manualEntry')),
        content: TextField(
          controller: controller,
          autofocus: true,
          keyboardType: TextInputType.phone,
          decoration: InputDecoration(
            labelText: state.t('phone'),
            hintText: state.t('phoneHint'),
          ),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: Text(state.t('cancel'))),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: Text(state.t('continue')),
          ),
        ],
      ),
    );
    if (result == null || result.trim().isEmpty) return;
    if (!mounted) return;
    openConfirmFromText(context, result);
  }

  Future<void> _pickContact() async {
    final state = context.read<AppState>();
    // Les contacts du téléphone ne sont pas accessibles depuis un navigateur.
    if (kIsWeb) {
      showAppMessage(context, state.t('webUnsupported'), error: true);
      return;
    }
    try {
      final status = await FlutterContacts.permissions.request(PermissionType.read);
      if (status != PermissionStatus.granted && status != PermissionStatus.limited) {
        if (mounted) showAppMessage(context, state.t('contactsDenied'), error: true);
        return;
      }
      final contacts = await FlutterContacts.getAll(
        properties: {ContactProperty.name, ContactProperty.phone},
      );
      final entries = <_ContactNumber>[];
      for (final c in contacts) {
        final name = c.displayName?.trim().isNotEmpty == true
            ? c.displayName!
            : '${c.name?.first ?? ''} ${c.name?.last ?? ''}'.trim();
        for (final p in c.phones) {
          final normalized = PhoneUtils.normalize(p.number);
          if (normalized != null) {
            entries.add(_ContactNumber(
              label: name.isEmpty ? PhoneUtils.formatDisplay(normalized) : name,
              phone: normalized,
            ));
          }
        }
      }
      if (!mounted) return;
      if (entries.isEmpty) {
        showAppMessage(context, state.t('noContactNumbers'));
        return;
      }
      entries.sort((a, b) => a.label.toLowerCase().compareTo(b.label.toLowerCase()));
      final chosen = await showModalBottomSheet<_ContactNumber>(
        context: context,
        isScrollControlled: true,
        builder: (ctx) {
          return DraggableScrollableSheet(
            expand: false,
            initialChildSize: 0.75,
            maxChildSize: 0.95,
            builder: (_, scrollController) {
              return Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Text(state.t('pickContact'), style: Theme.of(ctx).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                  ),
                  Expanded(
                    child: ListView.separated(
                      controller: scrollController,
                      itemCount: entries.length,
                      separatorBuilder: (_, __) => const Divider(height: 1),
                      itemBuilder: (_, i) {
                        final e = entries[i];
                        return ListTile(
                          leading: const Icon(Icons.person_outline),
                          title: Text(e.label),
                          subtitle: Text(PhoneUtils.formatDisplay(e.phone)),
                          onTap: () => Navigator.pop(ctx, e),
                        );
                      },
                    ),
                  ),
                ],
              );
            },
          );
        },
      );
      if (chosen == null || !mounted) return;
      await Navigator.of(context).push(
        MaterialPageRoute(builder: (_) => ConfirmNumberScreen(initialPhone: chosen.phone)),
      );
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    }
  }
}

class _ContactNumber {
  final String label;
  final String phone;
  const _ContactNumber({required this.label, required this.phone});
}

class _ActionTile extends StatelessWidget {
  final IconData icon;
  final String label;
  final Color color;
  final VoidCallback? onTap;
  const _ActionTile({required this.icon, required this.label, required this.color, this.onTap});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(14),
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 8),
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.08),
          borderRadius: BorderRadius.circular(14),
          border: Border.all(color: color.withValues(alpha: 0.25)),
        ),
        child: Column(
          children: [
            Icon(icon, color: color, size: 26),
            const SizedBox(height: 6),
            Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: color),
            ),
          ],
        ),
      ),
    );
  }
}

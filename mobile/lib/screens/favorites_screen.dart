import 'package:material_ui/material_ui.dart';
import 'package:provider/provider.dart';

import '../app_state.dart';
import '../models.dart';
import '../phone_utils.dart';
import '../widgets.dart';
import 'confirm_number_screen.dart';

class FavoritesScreen extends StatefulWidget {
  const FavoritesScreen({super.key});

  @override
  State<FavoritesScreen> createState() => _FavoritesScreenState();
}

class _FavoritesScreenState extends State<FavoritesScreen> {
  List<FavoriteInfo> _favorites = [];
  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final state = context.read<AppState>();
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final list = await state.api.getFavorites();
      if (!mounted) return;
      setState(() => _favorites = list);
    } catch (e) {
      if (mounted) setState(() => _error = e.toString());
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _add() async {
    final state = context.read<AppState>();
    final label = TextEditingController();
    final phone = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(state.t('addFavorite')),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            TextField(
              controller: label,
              decoration: InputDecoration(labelText: state.t('label')),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: phone,
              keyboardType: TextInputType.phone,
              decoration: InputDecoration(
                labelText: state.t('phone'),
                hintText: state.t('phoneHint'),
              ),
            ),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(state.t('cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(state.t('save'))),
        ],
      ),
    );
    if (saved != true) return;
    final normalized = PhoneUtils.normalize(phone.text);
    if (normalized == null) {
      if (mounted) showAppMessage(context, state.t('invalidNumber'), error: true);
      return;
    }
    final name = label.text.trim().isEmpty ? PhoneUtils.formatDisplay(normalized) : label.text.trim();
    try {
      await state.api.addFavorite(name, normalized);
      if (!mounted) return;
      await _load();
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    }
  }

  Future<void> _delete(FavoriteInfo fav) async {
    final state = context.read<AppState>();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text(state.t('delete')),
        content: Text(fav.label),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(state.t('cancel'))),
          FilledButton(onPressed: () => Navigator.pop(ctx, true), child: Text(state.t('ok'))),
        ],
      ),
    );
    if (ok != true) return;
    try {
      await state.api.deleteFavorite(fav.id);
      if (!mounted) return;
      setState(() => _favorites.removeWhere((f) => f.id == fav.id));
    } catch (e) {
      if (mounted) showAppMessage(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = context.watch<AppState>();
    return Scaffold(
      appBar: AppBar(
        title: Text(state.t('favoritesTitle')),
        actions: [
          IconButton(
            onPressed: _add,
            icon: const Icon(Icons.add),
            tooltip: state.t('addFavorite'),
          ),
        ],
      ),
      body: _loading
          ? LoadingState(message: state.t('loading'))
          : _favorites.isEmpty
              ? EmptyState(icon: Icons.star_outline, message: _error ?? state.t('noFavorites'))
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.all(16),
                    itemCount: _favorites.length,
                    separatorBuilder: (_, __) => const SizedBox(height: 10),
                    itemBuilder: (context, i) {
                      final fav = _favorites[i];
                      final op = fav.operatorCode ?? state.detectOperatorCode(fav.phone);
                      return FadeSlideIn(
                        key: ValueKey(fav.id),
                        delay: Duration(milliseconds: i.clamp(0, 8) * 35),
                        child: Card(
                          child: ListTile(
                          leading: const CircleAvatar(child: Icon(Icons.star)),
                          title: Text(fav.label, style: const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: Text(
                            '${PhoneUtils.formatDisplay(fav.phone)}${op != null ? ' · ${state.operatorName(op)}' : ''}',
                          ),
                          trailing: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              IconButton(
                                tooltip: state.t('use'),
                                icon: const Icon(Icons.arrow_forward),
                                onPressed: () => Navigator.of(context).push(
                                  MaterialPageRoute(builder: (_) => ConfirmNumberScreen(initialPhone: fav.phone)),
                                ),
                              ),
                              IconButton(
                                tooltip: state.t('delete'),
                                icon: Icon(Icons.delete_outline, color: Theme.of(context).colorScheme.error),
                                onPressed: () => _delete(fav),
                              ),
                            ],
                          ),
                        ),
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}

import { Fragment, useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import {
  STATUS_LABELS, ROLE_LABELS, SCOPE_LABELS, SEVERITY_LABELS, ALERT_TYPE_LABELS,
  formatAr, formatDate, statusBadge, severityBadge, errorMessage,
} from './utils.jsx';

export function ErrorBanner({ error }) {
  if (!error) return null;
  return <div className="alert alert-error">{typeof error === 'string' ? error : errorMessage(error)}</div>;
}

function SuccessBanner({ message }) {
  if (!message) return null;
  return <div className="alert alert-success">{message}</div>;
}

function Spinner() {
  return <div className="loading">Chargement…</div>;
}

function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={`modal ${wide ? 'modal-wide' : ''}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Fermer">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

function Pagination({ page, limit, total, onPage }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <div className="pagination">
      <button type="button" className="btn btn-ghost" disabled={page <= 1} onClick={() => onPage(page - 1)}>← Précédent</button>
      <span>Page {page} / {pages} — {total} résultat(s)</span>
      <button type="button" className="btn btn-ghost" disabled={page >= pages} onClick={() => onPage(page + 1)}>Suivant →</button>
    </div>
  );
}

// ----------------------------------------------------------------------------
export function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      setError('');
      setData(await api('/api/admin/dashboard'));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (!data && !error) return <Spinner />;
  if (!data) return <ErrorBanner error={error} />;
  const s = data.stats;
  const cards = [
    { label: 'Utilisateurs actifs', value: `${s.usersActive} / ${s.usersTotal}`, tone: 'blue' },
    { label: 'Transactions aujourd’hui', value: s.transactionsToday, sub: `${s.successCountToday} réussies · ${s.failedCountToday} échouées`, tone: 'indigo' },
    { label: 'Montant retiré aujourd’hui', value: formatAr(s.successAmountToday), tone: 'green' },
    { label: 'Frais encaissés aujourd’hui', value: formatAr(s.feesToday), tone: 'teal' },
    { label: 'En attente', value: s.pendingToday, tone: 'amber' },
    { label: 'Alertes de fraude ouvertes', value: s.openAlerts, tone: s.openAlerts ? 'red' : 'green' },
  ];
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h2>Tableau de bord</h2>
          <p className="muted">Vue d’ensemble des opérations Mobile Money</p>
        </div>
        <button type="button" className="btn" onClick={load}>Actualiser</button>
      </div>
      <ErrorBanner error={error} />
      <div className="stat-grid">
        {cards.map((c) => (
          <div key={c.label} className={`stat-card tone-${c.tone}`}>
            <div className="stat-label">{c.label}</div>
            <div className="stat-value">{c.value}</div>
            {c.sub && <div className="stat-sub">{c.sub}</div>}
          </div>
        ))}
      </div>
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Dernières transactions</h3></div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Référence</th><th>Client</th><th>Opérateur</th><th>Montant</th><th>Statut</th></tr>
              </thead>
              <tbody>
                {data.recentTransactions.map((t) => (
                  <tr key={t.id}>
                    <td>{formatDate(t.createdAt)}</td>
                    <td className="mono">{t.reference}</td>
                    <td>{t.clientPhone}<div className="muted small">{t.userFullName}</div></td>
                    <td>{t.operatorCode}</td>
                    <td className="right">{formatAr(t.amount)}</td>
                    <td>{statusBadge(t.status)}</td>
                  </tr>
                ))}
                {data.recentTransactions.length === 0 && <tr><td colSpan="6" className="empty">Aucune transaction</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
        <section className="card">
          <div className="card-head"><h3>Alertes de fraude récentes</h3></div>
          <div className="alert-list">
            {data.recentAlerts.map((a) => (
              <div className="alert-item" key={a.id}>
                <div>
                  <strong>{ALERT_TYPE_LABELS[a.alertType] || a.alertType}</strong>
                  <div className="muted small">{a.userPhone} · {formatDate(a.createdAt)}</div>
                  {a.transactionReference && <div className="muted small mono">{a.transactionReference}</div>}
                </div>
                {severityBadge(a.severity)}
              </div>
            ))}
            {data.recentAlerts.length === 0 && <div className="empty">Aucune alerte ouverte</div>}
          </div>
        </section>
      </div>
    </div>
  );
}

// ----------------------------------------------------------------------------
export function TransactionsPage() {
  const [draft, setDraft] = useState({ search: '', status: '', operatorCode: '', dateFrom: '', dateTo: '' });
  const [filters, setFilters] = useState({ search: '', status: '', operatorCode: '', dateFrom: '', dateTo: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);
  const [detailError, setDetailError] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (filters.search) params.set('search', filters.search);
      if (filters.status) params.set('status', filters.status);
      if (filters.operatorCode) params.set('operatorCode', filters.operatorCode);
      if (filters.dateFrom) params.set('dateFrom', new Date(`${filters.dateFrom}T00:00:00`).toISOString());
      if (filters.dateTo) params.set('dateTo', new Date(`${filters.dateTo}T23:59:59`).toISOString());
      setData(await api(`/api/admin/transactions?${params}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  const openDetail = async (id) => {
    try {
      setDetailError('');
      setDetail(await api(`/api/admin/transactions/${id}`));
    } catch (e) {
      setDetailError(errorMessage(e));
    }
  };

  const submit = (e) => {
    e.preventDefault();
    setPage(1);
    setFilters({ ...draft });
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Transactions</h2><p className="muted">Suivi et audit des opérations de retrait</p></div>
        <button type="button" className="btn" onClick={load}>Actualiser</button>
      </div>
      <ErrorBanner error={error} />
      {detailError && <ErrorBanner error={detailError} />}
      <form className="filters card" onSubmit={submit}>
        <input placeholder="Référence, téléphone, nom…" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={draft.operatorCode} onChange={(e) => setDraft({ ...draft, operatorCode: e.target.value })}>
          <option value="">Tous les opérateurs</option>
          <option value="orange">Orange Money</option>
          <option value="airtel">Airtel Money</option>
          <option value="telma">MVola</option>
        </select>
        <label className="inline-label">Du <input type="date" value={draft.dateFrom} onChange={(e) => setDraft({ ...draft, dateFrom: e.target.value })} /></label>
        <label className="inline-label">Au <input type="date" value={draft.dateTo} onChange={(e) => setDraft({ ...draft, dateTo: e.target.value })} /></label>
        <button type="submit" className="btn btn-primary">Filtrer</button>
        <button type="button" className="btn btn-ghost" onClick={() => { setDraft({ search: '', status: '', operatorCode: '', dateFrom: '', dateTo: '' }); setFilters({ search: '', status: '', operatorCode: '', dateFrom: '', dateTo: '' }); setPage(1); }}>Réinitialiser</button>
      </form>

      {!data ? <Spinner /> : (
        <section className="card">
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>Date</th><th>Référence</th><th>Client</th><th>Opérateur</th><th>Montant</th><th>Frais</th><th>Total</th><th>Statut</th><th></th></tr>
              </thead>
              <tbody>
                {data.items.map((t) => (
                  <tr key={t.id}>
                    <td>{formatDate(t.createdAt)}</td>
                    <td className="mono">{t.reference}</td>
                    <td>{t.clientPhone}<div className="muted small">{t.userFullName} · {ROLE_LABELS[t.userRole] || t.userRole}</div></td>
                    <td>{t.operatorCode}</td>
                    <td className="right">{formatAr(t.amount)}</td>
                    <td className="right">{formatAr(t.fee)}</td>
                    <td className="right"><strong>{formatAr(t.total)}</strong></td>
                    <td>{statusBadge(t.status)}</td>
                    <td><button type="button" className="btn btn-small" onClick={() => openDetail(t.id)}>Détail</button></td>
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td colSpan="9" className="empty">Aucune transaction</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </section>
      )}

      {detail && (
        <Modal title={`Transaction ${detail.transaction.reference}`} onClose={() => setDetail(null)} wide>
          <div className="detail-grid">
            <div><span className="muted">Statut</span><div>{statusBadge(detail.transaction.status)}</div></div>
            <div><span className="muted">Montant</span><div>{formatAr(detail.transaction.amount)}</div></div>
            <div><span className="muted">Frais</span><div>{formatAr(detail.transaction.fee)}</div></div>
            <div><span className="muted">Total</span><div><strong>{formatAr(detail.transaction.total)}</strong></div></div>
            <div><span className="muted">Opérateur</span><div>{detail.operator?.service_name || detail.transaction.operatorCode}</div></div>
            <div><span className="muted">Téléphone client</span><div>{detail.transaction.clientPhone}</div></div>
            <div><span className="muted">Réf. opérateur</span><div className="mono">{detail.transaction.providerRef || '—'}</div></div>
            <div><span className="muted">Utilisateur</span><div>{detail.user?.full_name} ({detail.user?.phone}) — {ROLE_LABELS[detail.user?.role] || detail.user?.role}</div></div>
            <div><span className="muted">Créée le</span><div>{formatDate(detail.transaction.createdAt)}</div></div>
            <div><span className="muted">Terminée le</span><div>{formatDate(detail.transaction.completedAt)}</div></div>
          </div>
          {detail.transaction.failureMessage && <div className="alert alert-error">Échec : {detail.transaction.failureMessage} ({detail.transaction.failureCode})</div>}
          {detail.transaction.ussdCode && <div className="alert alert-info">Code USSD : <span className="mono">{detail.transaction.ussdCode}</span></div>}
          <h4>Journal des événements</h4>
          <ul className="timeline">
            {detail.transaction.events?.map((ev) => (
              <li key={ev.id}><span className="mono">{formatDate(ev.createdAt)}</span> — <strong>{STATUS_LABELS[ev.status] || ev.status}</strong> {ev.message ? `— ${ev.message}` : ''}</li>
            ))}
          </ul>
          {detail.fraudAlerts?.length > 0 && (
            <>
              <h4>Alertes de fraude liées</h4>
              <div className="alert-list">
                {detail.fraudAlerts.map((a) => (
                  <div className="alert-item" key={a.id}>
                    <div><strong>{ALERT_TYPE_LABELS[a.alertType] || a.alertType}</strong><div className="muted small">{JSON.stringify(a.details)}</div></div>
                    <div>{severityBadge(a.severity)} <span className="badge">{a.status}</span></div>
                  </div>
                ))}
              </div>
            </>
          )}
          <h4>Métadonnées</h4>
          <pre className="json">{JSON.stringify(detail.transaction.metadata, null, 2)}</pre>
        </Modal>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
export function UsersPage() {
  const [draft, setDraft] = useState({ search: '', role: '', status: '' });
  const [filters, setFilters] = useState({ search: '', role: '', status: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [newUser, setNewUser] = useState({ fullName: '', phone: '', role: 'agent', pin: '' });

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (filters.search) params.set('search', filters.search);
      if (filters.role) params.set('role', filters.role);
      if (filters.status) params.set('status', filters.status);
      setData(await api(`/api/admin/users?${params}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  const patch = async (id, body, okMessage) => {
    try {
      setError('');
      setMessage('');
      await api(`/api/admin/users/${id}`, { method: 'PATCH', body });
      setMessage(okMessage || 'Utilisateur mis à jour');
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const createUser = async (e) => {
    e.preventDefault();
    try {
      setError('');
      await api('/api/admin/users', { method: 'POST', body: newUser });
      setMessage('Utilisateur créé');
      setShowCreate(false);
      setNewUser({ fullName: '', phone: '', role: 'agent', pin: '' });
      await load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Utilisateurs & rôles</h2><p className="muted">Gestion des clients, agents et administrateurs</p></div>
        <button type="button" className="btn btn-primary" onClick={() => setShowCreate(true)}>+ Créer un utilisateur</button>
      </div>
      <ErrorBanner error={error} />
      <SuccessBanner message={message} />
      <form className="filters card" onSubmit={(e) => { e.preventDefault(); setPage(1); setFilters({ ...draft }); }}>
        <input placeholder="Nom ou téléphone…" value={draft.search} onChange={(e) => setDraft({ ...draft, search: e.target.value })} />
        <select value={draft.role} onChange={(e) => setDraft({ ...draft, role: e.target.value })}>
          <option value="">Tous les rôles</option>
          {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select value={draft.status} onChange={(e) => setDraft({ ...draft, status: e.target.value })}>
          <option value="">Tous les statuts</option>
          <option value="active">Actif</option>
          <option value="pending">En attente</option>
          <option value="suspended">Suspendu</option>
        </select>
        <button type="submit" className="btn btn-primary">Filtrer</button>
      </form>

      {!data ? <Spinner /> : (
        <section className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Nom</th><th>Téléphone</th><th>Rôle</th><th>Statut</th><th>PIN / verrou</th><th>Créé le</th><th>Actions</th></tr></thead>
              <tbody>
                {data.items.map((u) => {
                  const isLocked = u.lockedUntil && new Date(u.lockedUntil) > new Date();
                  return (
                    <tr key={u.id}>
                      <td><strong>{u.fullName}</strong></td>
                      <td className="mono">{u.phone}</td>
                      <td>
                        <select value={u.role} onChange={(e) => patch(u.id, { role: e.target.value }, 'Rôle modifié')}>
                          {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                        </select>
                      </td>
                      <td><span className={`badge status-${u.status}`}>{u.status === 'active' ? 'Actif' : u.status === 'pending' ? 'En attente' : 'Suspendu'}</span></td>
                      <td>{u.pinAttempts} échec(s){isLocked ? ` · verrouillé jusqu’à ${formatDate(u.lockedUntil)}` : ''}</td>
                      <td>{formatDate(u.createdAt)}</td>
                      <td className="actions">
                        {(isLocked || u.pinAttempts > 0) && <button type="button" className="btn btn-small" onClick={() => patch(u.id, { unlock: true }, 'Compte déverrouillé')}>Déverrouiller</button>}
                        {u.status !== 'suspended'
                          ? <button type="button" className="btn btn-small btn-danger" onClick={() => patch(u.id, { status: 'suspended' }, 'Compte suspendu')}>Suspendre</button>
                          : <button type="button" className="btn btn-small" onClick={() => patch(u.id, { status: 'active' }, 'Compte réactivé')}>Réactiver</button>}
                      </td>
                    </tr>
                  );
                })}
                {data.items.length === 0 && <tr><td colSpan="7" className="empty">Aucun utilisateur</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </section>
      )}

      {showCreate && (
        <Modal title="Créer un utilisateur" onClose={() => setShowCreate(false)}>
          <form className="form-stack" onSubmit={createUser}>
            <label>Nom complet<input required value={newUser.fullName} onChange={(e) => setNewUser({ ...newUser, fullName: e.target.value })} /></label>
            <label>Téléphone (ex. 034 12 345 67)<input required value={newUser.phone} onChange={(e) => setNewUser({ ...newUser, phone: e.target.value })} /></label>
            <label>Rôle
              <select value={newUser.role} onChange={(e) => setNewUser({ ...newUser, role: e.target.value })}>
                {Object.entries(ROLE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </label>
            <label>PIN initial (4 ou 6 chiffres)<input required type="password" inputMode="numeric" value={newUser.pin} onChange={(e) => setNewUser({ ...newUser, pin: e.target.value })} /></label>
            <div className="form-actions">
              <button type="button" className="btn btn-ghost" onClick={() => setShowCreate(false)}>Annuler</button>
              <button type="submit" className="btn btn-primary">Créer</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

// ----------------------------------------------------------------------------
function OperatorCard({ op, onSaved }) {
  const [form, setForm] = useState(null);
  const [tiers, setTiers] = useState([]);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    setForm({
      name: op.name,
      serviceName: op.serviceName,
      prefixes: op.prefixes.join(', '),
      enabled: op.enabled,
      mode: op.mode,
      ussdTemplate: op.ussdTemplate || '',
    });
    setTiers(op.tiers.map((t) => ({
      minAmount: String(t.minAmount), maxAmount: String(t.maxAmount),
      fixedFee: String(t.fixedFee), percent: String(t.percent),
    })));
  }, [op]);

  if (!form) return null;

  const saveOperator = async (e) => {
    e.preventDefault();
    try {
      setError(''); setMessage('');
      await api(`/api/admin/operators/${op.code}`, {
        method: 'PATCH',
        body: {
          name: form.name,
          serviceName: form.serviceName,
          prefixes: form.prefixes.split(',').map((p) => p.trim()).filter(Boolean),
          enabled: form.enabled,
          mode: form.mode,
          ussdTemplate: form.ussdTemplate,
        },
      });
      setMessage('Opérateur enregistré');
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const saveTiers = async () => {
    try {
      setError(''); setMessage('');
      await api(`/api/admin/fees/${op.code}`, {
        method: 'PUT',
        body: {
          tiers: tiers.map((t) => ({
            minAmount: Number(t.minAmount), maxAmount: Number(t.maxAmount),
            fixedFee: Number(t.fixedFee), percent: Number(t.percent),
          })),
        },
      });
      setMessage('Barème enregistré');
      await onSaved();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const updateTier = (idx, key, value) => {
    setTiers(tiers.map((t, i) => (i === idx ? { ...t, [key]: value } : t)));
  };

  return (
    <section className="card operator-card">
      <div className="card-head">
        <h3>{op.serviceName} <span className="muted small">({op.code})</span></h3>
        <span className={`badge ${op.enabled ? 'status-active' : 'status-suspended'}`}>{op.enabled ? 'Activé' : 'Désactivé'}</span>
      </div>
      <ErrorBanner error={error} />
      <SuccessBanner message={message} />
      <form className="operator-form" onSubmit={saveOperator}>
        <label>Nom du service<input value={form.serviceName} onChange={(e) => setForm({ ...form, serviceName: e.target.value })} /></label>
        <label>Préfixes (séparés par virgule)<input value={form.prefixes} onChange={(e) => setForm({ ...form, prefixes: e.target.value })} /></label>
        <label>Mode
          <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
            <option value="mock">Simulateur (mock)</option>
            <option value="ussd">Repli USSD</option>
            <option value="api">API opérateur (à brancher)</option>
          </select>
        </label>
        <label className="checkbox-label"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm({ ...form, enabled: e.target.checked })} /> Service activé</label>
        <label className="span-2">Modèle USSD<input value={form.ussdTemplate} onChange={(e) => setForm({ ...form, ussdTemplate: e.target.value })} placeholder="#111*1*{local_phone}*{amount}#" /></label>
        <div className="form-actions span-2"><button type="submit" className="btn btn-primary">Enregistrer l’opérateur</button></div>
      </form>
      <h4>Barème des frais</h4>
      <div className="table-wrap">
        <table className="compact">
          <thead><tr><th>Montant min (Ar)</th><th>Montant max (Ar)</th><th>Frais fixe (Ar)</th><th>Pourcentage (%)</th><th></th></tr></thead>
          <tbody>
            {tiers.map((t, idx) => (
              <tr key={idx}>
                {['minAmount', 'maxAmount', 'fixedFee', 'percent'].map((key) => (
                  <td key={key}><input type="number" min="0" step={key === 'percent' ? '0.01' : '1'} value={t[key]} onChange={(e) => updateTier(idx, key, e.target.value)} /></td>
                ))}
                <td><button type="button" className="btn btn-small btn-danger" onClick={() => setTiers(tiers.filter((_, i) => i !== idx))}>Supprimer</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="form-actions">
        <button type="button" className="btn btn-ghost" onClick={() => setTiers([...tiers, { minAmount: '0', maxAmount: '100000', fixedFee: '500', percent: '0.5' }])}>+ Ajouter une tranche</button>
        <button type="button" className="btn btn-primary" onClick={saveTiers}>Enregistrer les frais</button>
      </div>
    </section>
  );
}

export function ConfigPage() {
  const [limits, setLimits] = useState(null);
  const [operators, setOperators] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    try {
      setError('');
      const [l, o] = await Promise.all([api('/api/admin/limits'), api('/api/admin/operators')]);
      setLimits(l.limits);
      setOperators(o.operators);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const updateLimitValue = (role, scope, value) => {
    setLimits(limits.map((l) => (l.role === role && l.scope === scope ? { ...l, maxAmount: value } : l)));
  };

  const saveLimit = async (l) => {
    try {
      setError(''); setMessage('');
      await api('/api/admin/limits', { method: 'PUT', body: { role: l.role, scope: l.scope, maxAmount: Number(l.maxAmount) } });
      setMessage(`Plafond ${ROLE_LABELS[l.role]} / ${SCOPE_LABELS[l.scope]} enregistré`);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  if (!limits || !operators) return <div className="page"><Spinner /><ErrorBanner error={error} /></div>;

  const roles = ['client', 'agent', 'admin'];
  const scopes = ['transaction', 'daily', 'monthly'];

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Plafonds, opérateurs & frais</h2><p className="muted">Paramétrage à chaud des limites et des barèmes</p></div>
        <button type="button" className="btn" onClick={load}>Actualiser</button>
      </div>
      <ErrorBanner error={error} />
      <SuccessBanner message={message} />

      <section className="card">
        <div className="card-head"><h3>Plafonds par rôle</h3></div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>Rôle</th><th>Portée</th><th>Montant maximum (Ar)</th><th>Mis à jour</th><th></th></tr></thead>
            <tbody>
              {roles.flatMap((role) => scopes.map((scope) => {
                const l = limits.find((x) => x.role === role && x.scope === scope) || { role, scope, maxAmount: '', updatedAt: null };
                return (
                  <tr key={`${role}-${scope}`}>
                    <td>{ROLE_LABELS[role]}</td>
                    <td>{SCOPE_LABELS[scope]}</td>
                    <td><input type="number" min="1" value={l.maxAmount} onChange={(e) => updateLimitValue(role, scope, e.target.value)} /></td>
                    <td>{formatDate(l.updatedAt)}</td>
                    <td><button type="button" className="btn btn-small btn-primary" onClick={() => saveLimit(l)}>Enregistrer</button></td>
                  </tr>
                );
              }))}
            </tbody>
          </table>
        </div>
      </section>

      <h3 className="section-title">Opérateurs</h3>
      {operators.map((op) => <OperatorCard key={op.code} op={op} onSaved={load} />)}
    </div>
  );
}

// ----------------------------------------------------------------------------
export function AlertsPage() {
  const [filters, setFilters] = useState({ status: 'open', severity: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [detail, setDetail] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ page: String(page), limit: '20' });
      if (filters.status) params.set('status', filters.status);
      if (filters.severity) params.set('severity', filters.severity);
      setData(await api(`/api/admin/fraud-alerts?${params}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  const resolve = async (id, status) => {
    try {
      await api(`/api/admin/fraud-alerts/${id}`, { method: 'PATCH', body: { status } });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Alertes de fraude</h2><p className="muted">Détection : vélocité, appareils multiples, montants élevés, échecs répétés</p></div>
        <button type="button" className="btn" onClick={load}>Actualiser</button>
      </div>
      <ErrorBanner error={error} />
      <div className="filters card">
        <select value={filters.status} onChange={(e) => { setPage(1); setFilters({ ...filters, status: e.target.value }); }}>
          <option value="">Tous les statuts</option>
          <option value="open">Ouvertes</option>
          <option value="resolved">Résolues</option>
          <option value="dismissed">Écartées</option>
        </select>
        <select value={filters.severity} onChange={(e) => { setPage(1); setFilters({ ...filters, severity: e.target.value }); }}>
          <option value="">Toutes sévérités</option>
          {Object.entries(SEVERITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {!data ? <Spinner /> : (
        <section className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Utilisateur</th><th>Type</th><th>Sévérité</th><th>Détails</th><th>Transaction</th><th>Statut</th><th>Actions</th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <tr key={a.id}>
                    <td>{formatDate(a.createdAt)}</td>
                    <td>{a.userPhone || '—'}<div className="muted small">{a.userFullName}</div></td>
                    <td>{ALERT_TYPE_LABELS[a.alertType] || a.alertType}</td>
                    <td>{severityBadge(a.severity)}</td>
                    <td><code className="small">{JSON.stringify(a.details)}</code></td>
                    <td className="mono">{a.transactionReference || '—'}</td>
                    <td><span className="badge">{a.status}</span></td>
                    <td className="actions">
                      {a.status !== 'resolved' && <button type="button" className="btn btn-small" onClick={() => resolve(a.id, 'resolved')}>Résoudre</button>}
                      {a.status !== 'dismissed' && <button type="button" className="btn btn-small btn-ghost" onClick={() => resolve(a.id, 'dismissed')}>Écarter</button>}
                    </td>
                  </tr>
                ))}
                {data.items.length === 0 && <tr><td colSpan="8" className="empty">Aucune alerte</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </section>
      )}
      {detail && <Modal title="Alerte" onClose={() => setDetail(null)}><pre className="json">{JSON.stringify(detail, null, 2)}</pre></Modal>}
    </div>
  );
}

// ----------------------------------------------------------------------------
const CSV_EXAMPLE = `provider_ref,client_phone,amount,fee,status,settled_at
MOCK-SM-20261224-ABC123,0341234567,50000,800,success,2026-12-24T10:00:00Z
EXT-UNKNOWN-001,0331111111,5000,200,success,2026-12-24T10:05:00Z`;

export function ReconciliationPage() {
  const [operators, setOperators] = useState([]);
  const [statementRef, setStatementRef] = useState('');
  const [operatorCode, setOperatorCode] = useState('telma');
  const [csv, setCsv] = useState(CSV_EXAMPLE);
  const [importResult, setImportResult] = useState(null);
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/api/admin/operators').then((d) => setOperators(d.operators)).catch((e) => setError(errorMessage(e)));
  }, []);

  const doImport = async (e) => {
    e.preventDefault();
    try {
      setError(''); setBusy(true); setImportResult(null);
      const res = await api('/api/admin/reconciliation/import', {
        method: 'POST', body: { statementRef, operatorCode, csv },
      });
      setImportResult(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const doReport = async (withStatement = true) => {
    try {
      setError(''); setBusy(true);
      const params = new URLSearchParams();
      if (withStatement && statementRef) params.set('statementRef', statementRef);
      if (operatorCode) params.set('operatorCode', operatorCode);
      setReport(await api(`/api/admin/reconciliation/report?${params}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Rapprochement comptable</h2><p className="muted">Comparaison des relevés opérateurs avec les transactions de l’application</p></div>
      </div>
      <ErrorBanner error={error} />
      <div className="grid-2">
        <section className="card">
          <div className="card-head"><h3>Importer un relevé (CSV)</h3></div>
          <form className="form-stack" onSubmit={doImport}>
            <label>Référence du relevé<input required placeholder="ex. TELMA-2026-12" value={statementRef} onChange={(e) => setStatementRef(e.target.value)} /></label>
            <label>Opérateur
              <select value={operatorCode} onChange={(e) => setOperatorCode(e.target.value)}>
                {operators.map((o) => <option key={o.code} value={o.code}>{o.serviceName}</option>)}
              </select>
            </label>
            <label>Contenu CSV<textarea rows="9" className="mono" value={csv} onChange={(e) => setCsv(e.target.value)} /></label>
            <div className="form-actions">
              <button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Traitement…' : 'Importer'}</button>
              <button type="button" className="btn" disabled={busy} onClick={() => doReport(false)}>Rapport global (30 j)</button>
              <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => doReport(true)}>Rapport du relevé</button>
            </div>
          </form>
          {importResult && <div className="alert alert-success">Import : {importResult.rows} ligne(s), {importResult.imported} importée(s), {importResult.skipped} ignorée(s) (doublons ou invalides).</div>}
        </section>
        <section className="card">
          <div className="card-head"><h3>Résultat du rapprochement</h3></div>
          {!report ? <div className="empty">Lancez un rapport pour afficher les écarts.</div> : (
            <>
              <div className="detail-grid">
                <div><span className="muted">Lignes relevé</span><div>{report.summary.settlements}</div></div>
                <div><span className="muted">Transactions app</span><div>{report.summary.appTransactions}</div></div>
                <div><span className="muted">Conciliées</span><div>{report.summary.matched}</div></div>
                <div><span className="muted">Écarts</span><div>{report.summary.discrepancies}</div></div>
              </div>
              <div className="muted small">Période analysée : {formatDate(report.summary.range.from)} → {formatDate(report.summary.range.to)}</div>
            </>
          )}
        </section>
      </div>
      {report && (
        <section className="card">
          <div className="card-head"><h3>Écarts détectés ({report.discrepancies.length})</h3></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Type</th><th>Opérateur</th><th>Réf. opérateur</th><th>Réf. app</th><th>Montant relevé</th><th>Montant app</th><th>Statuts</th></tr></thead>
              <tbody>
                {report.discrepancies.map((d, i) => (
                  <tr key={i}>
                    <td><span className="badge sev-high">{d.type}</span></td>
                    <td>{d.operatorCode}</td>
                    <td className="mono">{d.providerRef}</td>
                    <td className="mono">{d.transactionReference || '—'}</td>
                    <td className="right">{d.settlementAmount !== undefined ? formatAr(d.settlementAmount) : '—'}</td>
                    <td className="right">{d.appAmount !== undefined ? formatAr(d.appAmount) : '—'}</td>
                    <td>{d.settlementStatus || '—'} / {d.appStatus || '—'}</td>
                  </tr>
                ))}
                {report.discrepancies.length === 0 && <tr><td colSpan="7" className="empty">Aucun écart détecté</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className="card">
        <div className="card-head"><h3>Format attendu</h3></div>
        <p className="muted">Colonnes : <code>provider_ref, client_phone, amount, fee, status, settled_at</code> — séparateur virgule ou point-virgule, en-tête optionnel. Types d’écarts : <code>missing_in_app</code>, <code>missing_in_provider</code>, <code>amount_mismatch</code>, <code>status_mismatch</code>.</p>
      </section>
    </div>
  );
}

// ----------------------------------------------------------------------------
export function AuditPage() {
  const [draft, setDraft] = useState({ action: '', entity: '' });
  const [filters, setFilters] = useState({ action: '', entity: '' });
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [expanded, setExpanded] = useState(null);

  const load = useCallback(async () => {
    try {
      setError('');
      const params = new URLSearchParams({ page: String(page), limit: '30' });
      if (filters.action) params.set('action', filters.action);
      if (filters.entity) params.set('entity', filters.entity);
      setData(await api(`/api/admin/audit?${params}`));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [filters, page]);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="page">
      <div className="page-head">
        <div><h2>Journal d’audit</h2><p className="muted">Traçabilité horodatée et inaltérable (append-only) des actions sensibles</p></div>
        <button type="button" className="btn" onClick={load}>Actualiser</button>
      </div>
      <ErrorBanner error={error} />
      <div className="alert alert-info">Le journal est en lecture seule : toute tentative de modification ou suppression est bloquée au niveau de la base (trigger PostgreSQL).</div>
      <form className="filters card" onSubmit={(e) => { e.preventDefault(); setPage(1); setFilters({ ...draft }); }}>
        <input placeholder="Action (ex. withdrawal, admin, auth)…" value={draft.action} onChange={(e) => setDraft({ ...draft, action: e.target.value })} />
        <select value={draft.entity} onChange={(e) => setDraft({ ...draft, entity: e.target.value })}>
          <option value="">Toutes les entités</option>
          {['user', 'transaction', 'favorite', 'limit', 'operator', 'fee_tiers', 'fraud_alert', 'provider_settlement'].map((x) => <option key={x} value={x}>{x}</option>)}
        </select>
        <button type="submit" className="btn btn-primary">Filtrer</button>
      </form>
      {!data ? <Spinner /> : (
        <section className="card">
          <div className="table-wrap">
            <table>
              <thead><tr><th>Date</th><th>Acteur</th><th>Action</th><th>Entité</th><th>ID entité</th><th>IP</th><th></th></tr></thead>
              <tbody>
                {data.items.map((a) => (
                  <Fragment key={a.id}>
                    <tr className={expanded === a.id ? 'row-active' : ''}>
                      <td>{formatDate(a.createdAt)}</td>
                      <td>{a.actorName || 'Système'}<div className="muted small">{a.actorPhone || '—'}</div></td>
                      <td className="mono">{a.action}</td>
                      <td>{a.entity}</td>
                      <td className="mono small">{a.entityId || '—'}</td>
                      <td className="mono small">{a.ip || '—'}</td>
                      <td><button type="button" className="btn btn-small" onClick={() => setExpanded(expanded === a.id ? null : a.id)}>{expanded === a.id ? 'Masquer' : 'Détails'}</button></td>
                    </tr>
                    {expanded === a.id && (
                      <tr>
                        <td colSpan="7"><pre className="json">{JSON.stringify(a.details, null, 2)}</pre></td>
                      </tr>
                    )}
                  </Fragment>
                ))}
                {data.items.length === 0 && <tr><td colSpan="7" className="empty">Aucune entrée d’audit</td></tr>}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </section>
      )}
    </div>
  );
}

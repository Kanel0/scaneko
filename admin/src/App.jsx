import { useEffect, useState } from 'react';
import { api, clearSession, getStoredUser, loginAdmin, logout } from './api.js';
import {
  Dashboard, TransactionsPage, UsersPage, ConfigPage, AlertsPage, ReconciliationPage, AuditPage,
} from './pages.jsx';

const NAV = [
  { key: 'dashboard', label: 'Tableau de bord', icon: '◫', component: Dashboard },
  { key: 'transactions', label: 'Transactions', icon: '⇄', component: TransactionsPage },
  { key: 'users', label: 'Utilisateurs', icon: '◎', component: UsersPage },
  { key: 'config', label: 'Plafonds & frais', icon: '⚙', component: ConfigPage },
  { key: 'alerts', label: 'Alertes fraude', icon: '⚠', component: AlertsPage },
  { key: 'reconciliation', label: 'Rapprochement', icon: '≡', component: ReconciliationPage },
  { key: 'audit', label: 'Journal d’audit', icon: '✓', component: AuditPage },
];

function Login({ onLogin }) {
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    try {
      setError('');
      setLoading(true);
      const data = await loginAdmin(phone, pin);
      onLogin(data.user);
    } catch (err) {
      setError(err.message || 'Connexion impossible');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="brand-mark">SM</div>
        <h1>ScanMoney <span>Admin</span></h1>
        <p className="muted">Back-office d’administration Mobile Money — Madagascar</p>
        <form className="form-stack" onSubmit={submit}>
          <label>Téléphone administrateur
            <input required autoFocus placeholder="+261 32 000 00 01" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
          <label>Code PIN
            <input required type="password" inputMode="numeric" placeholder="••••••" value={pin} onChange={(e) => setPin(e.target.value)} />
          </label>
          {error && <div className="alert alert-error">{error}</div>}
          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            {loading ? 'Connexion…' : 'Se connecter'}
          </button>
        </form>
        <div className="login-hint">
          Compte de démonstration : <code>+261320000001</code> / PIN <code>123456</code>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(getStoredUser());
  const [booting, setBooting] = useState(Boolean(getStoredUser()));
  const [page, setPage] = useState('dashboard');

  useEffect(() => {
    if (!getStoredUser()) return undefined;
    let alive = true;
    (async () => {
      try {
        const me = await api('/api/auth/me');
        if (alive) {
          if (me.user.role !== 'admin') {
            clearSession();
            setUser(null);
          } else {
            setUser(me.user);
          }
        }
      } catch {
        clearSession();
        if (alive) setUser(null);
      } finally {
        if (alive) setBooting(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const handleLogout = async () => {
    await logout();
    setUser(null);
    setPage('dashboard');
  };

  if (booting) {
    return <div className="login-page"><div className="loading">Vérification de la session…</div></div>;
  }
  if (!user) {
    return <Login onLogin={(u) => setUser(u)} />;
  }

  const active = NAV.find((n) => n.key === page) || NAV[0];
  const ActiveComponent = active.component;

  return (
    <div className="layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="brand-mark small">SM</div>
          <div>
            <strong>ScanMoney</strong>
            <div className="sidebar-sub">Administration</div>
          </div>
        </div>
        <nav className="nav">
          {NAV.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`nav-item ${page === item.key ? 'active' : ''}`}
              onClick={() => setPage(item.key)}
            >
              <span className="nav-icon">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </nav>
        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="avatar">{user.fullName?.slice(0, 1).toUpperCase() || 'A'}</div>
            <div>
              <div className="user-name">{user.fullName}</div>
              <div className="sidebar-sub">{user.phone}</div>
            </div>
          </div>
          <button type="button" className="btn btn-dark btn-block" onClick={handleLogout}>Déconnexion</button>
        </div>
      </aside>
      <main className="main">
        <ActiveComponent />
      </main>
    </div>
  );
}

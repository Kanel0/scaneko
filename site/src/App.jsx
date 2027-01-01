import { useMemo, useState } from 'react';
import {
  APP_NAME,
  APP_VERSION,
  DEMO_PHONE,
  DEMO_PIN,
  GUIDE_URL,
  GITHUB_REPO_URL,
  ISSUES_URL,
  LATEST_RELEASE_URL,
  MIN_ANDROID,
  RELEASES_URL,
  appDownloadUrl,
} from './config.js';

const FEATURES = [
  {
    icon: 'scan',
    title: 'Scan QR, OCR et contacts',
    text: 'Scannez un QR code, lisez un numéro par OCR depuis la caméra ou la galerie, saisissez-le ou choisissez un contact.',
    color: 'green',
  },
  {
    icon: 'phone',
    title: 'Numéros malgaches',
    text: 'Normalisation au format +261, détection des préfixes Orange, Airtel et Telma, correction manuelle de l’opérateur.',
    color: 'blue',
  },
  {
    icon: 'wallet',
    title: 'Retraits Mobile Money',
    text: 'Calcul des frais par tranche, plafonds, idempotence et validation par PIN. Les retraits sont simulés localement.',
    color: 'orange',
  },
  {
    icon: 'history',
    title: 'Historique complet',
    text: 'Filtrez par statut, opérateur, date ou montant, consultez le détail et exportez en CSV ou PDF.',
    color: 'violet',
  },
  {
    icon: 'card',
    title: 'Cartes de recharge',
    text: 'Scannez une carte de recharge, récupérez le code, copiez-le ou composez directement le code USSD détecté.',
    color: 'pink',
  },
  {
    icon: 'offline',
    title: '100 % hors ligne',
    text: 'Vos données restent sur le téléphone. Aucun serveur, aucun compte en ligne et aucun transfert d’argent réel.',
    color: 'teal',
  },
];

const STEPS = [
  {
    title: 'Téléchargez l’APK',
    text: 'Récupérez l’application Android Scaneko directement depuis ce site ou depuis les releases GitHub.',
  },
  {
    title: 'Autorisez l’installation',
    text: 'Si Android le demande, autorisez l’installation depuis une source inconnue pour votre navigateur.',
  },
  {
    title: 'Ouvrez l’application',
    text: `Un profil local de démonstration est chargé automatiquement (${DEMO_PHONE}, PIN ${DEMO_PIN}).`,
  },
];

const NAV_LINKS = [
  { href: '#fonctionnalites', label: 'Fonctionnalités' },
  { href: '#fonctionnement', label: 'Fonctionnement' },
  { href: '#telecharger', label: 'Télécharger' },
  { href: GUIDE_URL, label: 'Guide', external: true },
  { href: GITHUB_REPO_URL, label: 'GitHub', external: true },
];

function Icon({ name, size = 22 }) {
  const common = {
    viewBox: '0 0 24 24',
    width: size,
    height: size,
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
  };

  switch (name) {
    case 'download':
      return (
        <svg {...common}>
          <path d="M12 3v12" />
          <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path d="M5 20h14" />
        </svg>
      );
    case 'scan':
      return (
        <svg {...common}>
          <path d="M4 8V5a1 1 0 0 1 1-1h3" />
          <path d="M16 4h3a1 1 0 0 1 1 1v3" />
          <path d="M20 16v3a1 1 0 0 1-1 1h-3" />
          <path d="M8 20H5a1 1 0 0 1-1-1v-3" />
          <path d="M4 12h16" />
        </svg>
      );
    case 'phone':
      return (
        <svg {...common}>
          <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
          <path d="M10 5.5h4" />
          <path d="M11 18.5h2" />
        </svg>
      );
    case 'wallet':
      return (
        <svg {...common}>
          <path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6.5A2.5 2.5 0 0 1 4 17.5z" />
          <path d="M4 8h14.5A1.5 1.5 0 0 1 20 9.5v4A1.5 1.5 0 0 1 18.5 15H15a3 3 0 0 1 0-6h5.5" />
          <circle cx="15.5" cy="12" r=".6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'history':
      return (
        <svg {...common}>
          <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
          <path d="M3.5 4.5v4h4" />
          <path d="M12 7.5V12l3 2" />
        </svg>
      );
    case 'card':
      return (
        <svg {...common}>
          <rect x="2.5" y="5" width="19" height="14" rx="2.5" />
          <path d="M2.5 9.5h19" />
          <path d="M6 14.5h4" />
          <path d="M15 14.5h3" />
        </svg>
      );
    case 'offline':
      return (
        <svg {...common}>
          <path d="M12 3 4.5 6v5.6c0 4.5 3.1 8.2 7.5 9.4 4.4-1.2 7.5-4.9 7.5-9.4V6z" />
          <path d="m8.8 12 2.2 2.2 4.2-4.4" />
        </svg>
      );
    case 'check':
      return (
        <svg {...common} strokeWidth={2.4}>
          <path d="m5 12.5 4.2 4.2L19 6.8" />
        </svg>
      );
    case 'arrow':
      return (
        <svg {...common}>
          <path d="M5 12h14" />
          <path d="m13 6 6 6-6 6" />
        </svg>
      );
    case 'menu':
      return (
        <svg {...common} strokeWidth={2}>
          <path d="M4 7h16" />
          <path d="M4 12h16" />
          <path d="M4 17h16" />
        </svg>
      );
    case 'close':
      return (
        <svg {...common} strokeWidth={2}>
          <path d="m6 6 12 12" />
          <path d="M18 6 6 18" />
        </svg>
      );
    case 'flash':
      return (
        <svg {...common}>
          <path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12z" />
        </svg>
      );
    case 'spark':
      return (
        <svg {...common}>
          <path d="m12 3 1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z" />
        </svg>
      );
    case 'shield':
      return (
        <svg {...common}>
          <path d="M12 3 4.5 6v5.6c0 4.5 3.1 8.2 7.5 9.4 4.4-1.2 7.5-4.9 7.5-9.4V6z" />
          <path d="M12 8v4" />
          <path d="M12 15.5h.01" />
        </svg>
      );
    default:
      return null;
  }
}

function Logo({ size = 'normal' }) {
  return (
    <img
      className={`logo${size === 'large' ? ' logo-large' : ''}`}
      src="./logo.jpeg"
      alt="Logo Scaneko"
      width={size === 'large' ? 132 : 42}
      height={size === 'large' ? 132 : 42}
    />
  );
}

function PhoneMockup() {
  return (
    <div className="phone-shell" aria-hidden="true">
      <div className="phone-notch" />
      <div className="phone-screen">
        <div className="mock-status">
          <span>09:41</span>
          <span className="mock-signal">
            <i />
            <i />
            <i />
          </span>
        </div>
        <div className="mock-appbar">
          <div className="mock-brand">
            <img src="./logo.jpeg" alt="" />
            <span>Scaneko</span>
          </div>
          <span className="mock-pill">Hors ligne</span>
        </div>
        <div className="mock-title">Scanner un numéro</div>
        <div className="mock-scanner">
          <span className="corner tl" />
          <span className="corner tr" />
          <span className="corner bl" />
          <span className="corner br" />
          <span className="scan-line" />
          <span className="mock-qr">
            <i />
            <i />
            <i />
            <i />
          </span>
        </div>
        <p className="mock-help">Placez le numéro dans le cadre ou scannez un QR code.</p>
        <div className="mock-actions">
          <div className="mock-action">
            <span className="mock-action-icon"><Icon name="scan" size={18} /></span>
            <span>OCR</span>
          </div>
          <div className="mock-action">
            <span className="mock-action-icon"><Icon name="card" size={18} /></span>
            <span>Recharge</span>
          </div>
          <div className="mock-action">
            <span className="mock-action-icon"><Icon name="phone" size={18} /></span>
            <span>Manuel</span>
          </div>
          <div className="mock-action">
            <span className="mock-action-icon"><Icon name="history" size={18} /></span>
            <span>Contacts</span>
          </div>
        </div>
        <div className="mock-nav">
          <span className="active"><Icon name="scan" size={16} />Scanner</span>
          <span><Icon name="history" size={16} />Historique</span>
          <span><Icon name="spark" size={16} />Favoris</span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const apkUrl = useMemo(() => appDownloadUrl(import.meta.env), []);
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = () => setMenuOpen(false);

  return (
    <div className="page">
      <header className={`site-header${menuOpen ? ' menu-open' : ''}`}>
        <div className="container header-inner">
          <a className="brand" href="#top" aria-label={`${APP_NAME} accueil`} onClick={closeMenu}>
            <Logo />
            <span className="brand-text">
              <strong>{APP_NAME}</strong>
              <small>Mobile Money Madagascar</small>
            </span>
          </a>

          <nav className="desktop-nav" aria-label="Navigation principale">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {link.label}
              </a>
            ))}
          </nav>

          <a className="btn btn-primary btn-header" href={apkUrl} download>
            <Icon name="download" size={17} />
            Télécharger
          </a>

          <button
            type="button"
            className="menu-toggle"
            aria-label={menuOpen ? 'Fermer le menu' : 'Ouvrir le menu'}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Icon name={menuOpen ? 'close' : 'menu'} size={24} />
          </button>
        </div>

        {menuOpen && (
          <nav id="mobile-nav" className="mobile-nav" aria-label="Navigation mobile">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.href}
                onClick={closeMenu}
                {...(link.external ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {link.label}
              </a>
            ))}
            <a className="btn btn-primary" href={apkUrl} download onClick={closeMenu}>
              <Icon name="download" size={17} />
              Télécharger l’APK
            </a>
          </nav>
        )}
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-bg" aria-hidden="true">
            <span className="orb orb-1" />
            <span className="orb orb-2" />
            <span className="grid-lines" />
          </div>
          <div className="container hero-grid">
            <div className="hero-content">
              <span className="eyebrow">
                <span className="pulse-dot" />
                Application Android gratuite · Fonctionne hors ligne
              </span>
              <h1>
                Scannez un numéro.
                <span className="gradient-text">Retirez en confiance.</span>
              </h1>
              <p className="hero-text">
                {APP_NAME} simplifie vos opérations Mobile Money à Madagascar :
                scannez un numéro ou une carte de recharge, vérifiez l’opérateur
                et suivez chaque retrait depuis votre téléphone.
              </p>

              <div className="hero-actions">
                <a className="btn btn-primary btn-large" href={apkUrl} download>
                  <Icon name="download" size={20} />
                  Télécharger l’application
                </a>
                <a className="btn btn-secondary btn-large" href="#fonctionnalites">
                  Découvrir les fonctionnalités
                  <Icon name="arrow" size={18} />
                </a>
              </div>

              <ul className="trust-list">
                <li><Icon name="check" size={16} /> {MIN_ANDROID}</li>
                <li><Icon name="check" size={16} /> Version {APP_VERSION}</li>
                <li><Icon name="check" size={16} /> Sans compte en ligne</li>
              </ul>
            </div>

            <div className="hero-visual">
              <div className="visual-backdrop" aria-hidden="true" />
              <PhoneMockup />

              <div className="floating-card floating-number">
                <span className="floating-icon"><Icon name="check" size={18} /></span>
                <div>
                  <small>Numéro détecté</small>
                  <strong>+261 34 12 345 67</strong>
                  <span>MVola · prêt à continuer</span>
                </div>
              </div>

              <div className="floating-card floating-withdraw">
                <div>
                  <small>Retrait simulé</small>
                  <strong>10 300 Ar</strong>
                </div>
                <span className="status-pill">Réussi</span>
              </div>
            </div>
          </div>
        </section>

        <section id="fonctionnalites" className="section features-section">
          <div className="container">
            <div className="section-head">
              <span className="section-tag">Fonctionnalités</span>
              <h2>Tout pour vos opérations Mobile Money, dans une seule app</h2>
              <p>
                Pensée pour Madagascar, Scaneko travaille même sans connexion
                Internet et garde vos données sur votre téléphone.
              </p>
            </div>

            <div className="feature-grid">
              {FEATURES.map((feature) => (
                <article className={`feature-card accent-${feature.color}`} key={feature.title}>
                  <span className="feature-icon"><Icon name={feature.icon} size={24} /></span>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section id="fonctionnement" className="section how-section">
          <div className="container">
            <div className="how-layout">
              <div className="section-head how-head">
                <span className="section-tag">Fonctionnement</span>
                <h2>Prêt à l’emploi en quelques secondes</h2>
                <p>
                  Aucun compte à créer, aucun serveur à configurer. Installez
                  l’APK, ouvrez l’app et commencez à scanner.
                </p>
                <ul className="how-points">
                  <li><Icon name="check" size={18} /> Profil de démonstration inclus</li>
                  <li><Icon name="check" size={18} /> Retraits simulés localement</li>
                  <li><Icon name="check" size={18} /> Historique et reçus PDF</li>
                </ul>
              </div>

              <ol className="steps">
                {STEPS.map((step, index) => (
                  <li key={step.title}>
                    <span className="step-marker">{String(index + 1).padStart(2, '0')}</span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.text}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="telecharger" className="section download-section">
          <div className="container">
            <div className="download-panel">
              <div className="download-glow" aria-hidden="true" />
              <div className="download-main">
                <span className="download-eyebrow">Téléchargement Android</span>
                <h2>Emportez Scaneko partout avec vous</h2>
                <p>
                  Téléchargez l’APK directement depuis ce site. Une connexion
                  Internet n’est pas nécessaire pour utiliser l’application.
                </p>
                <div className="download-actions">
                  <a className="btn btn-white btn-large" href={apkUrl} download>
                    <Icon name="download" size={20} />
                    Télécharger l’APK
                  </a>
                  <a
                    className="btn btn-ghost-light btn-large"
                    href={LATEST_RELEASE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Voir les releases GitHub
                  </a>
                </div>
              </div>

              <div className="download-specs">
                <div className="spec-row">
                  <span>Format</span>
                  <strong>APK Android (arm64)</strong>
                </div>
                <div className="spec-row">
                  <span>Compatibilité</span>
                  <strong>{MIN_ANDROID}</strong>
                </div>
                <div className="spec-row">
                  <span>Version</span>
                  <strong>{APP_VERSION}</strong>
                </div>
                <div className="spec-row">
                  <span>Compte de démo</span>
                  <strong>{DEMO_PHONE}</strong>
                </div>
                <div className="spec-row">
                  <span>PIN de démo</span>
                  <strong>{DEMO_PIN}</strong>
                </div>
              </div>
            </div>

            <div className="notice">
              <span className="notice-icon"><Icon name="shield" size={20} /></span>
              <p>
                <strong>À savoir :</strong> les retraits et transferts de {APP_NAME} sont des
                simulations locales à but de démonstration. Aucun argent réel n’est envoyé aux
                opérateurs et toutes les données restent sur votre téléphone.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <Logo />
            <div>
              <strong>{APP_NAME}</strong>
              <p>Scan de numéros et Mobile Money à Madagascar.</p>
            </div>
          </div>
          <div className="footer-links">
            <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">Code source</a>
            <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer">Releases</a>
            <a href={GUIDE_URL} target="_blank" rel="noopener noreferrer">Guide utilisateur</a>
            <a href={ISSUES_URL} target="_blank" rel="noopener noreferrer">Signaler un problème</a>
          </div>
          <p className="copyright">© {new Date().getFullYear()} {APP_NAME} · Application de démonstration</p>
        </div>
      </footer>
    </div>
  );
}

import { useMemo } from 'react';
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
    title: 'Scan QR, OCR et contacts',
    text: 'Scannez un QR code, lisez un numéro par OCR depuis la caméra ou la galerie, saisissez-le ou choisissez un contact.',
  },
  {
    title: 'Numéros malgaches',
    text: 'Normalisation au format +261, détection des préfixes Orange, Airtel et Telma, correction manuelle de l’opérateur.',
  },
  {
    title: 'Retraits Mobile Money',
    text: 'Calcul des frais par tranche, plafonds, idempotence et validation par PIN. Les retraits sont simulés localement.',
  },
  {
    title: 'Historique complet',
    text: 'Filtrez par statut, opérateur, date ou montant, consultez le détail et exportez en CSV ou PDF.',
  },
  {
    title: 'Cartes de recharge',
    text: 'Scannez une carte de recharge, récupérez le code, copiez-le ou composez directement le code USSD détecté.',
  },
  {
    title: '100 % hors ligne',
    text: 'Vos données restent sur le téléphone. Aucun serveur, aucun compte en ligne et aucun transfert d’argent réel.',
  },
];

const STEPS = [
  {
    title: 'Téléchargez l’APK',
    text: 'Récupérez l’application Android Scaneko depuis ce site ou depuis les releases GitHub.',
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

function Logo({ size = 'normal' }) {
  return (
    <img
      className={`logo ${size === 'large' ? 'logo-large' : ''}`}
      src="./logo.jpeg"
      alt="Logo Scaneko"
      width={size === 'large' ? 132 : 40}
      height={size === 'large' ? 132 : 40}
    />
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20">
      <path
        fill="currentColor"
        d="M12 3a1 1 0 0 1 1 1v9.59l2.3-2.3a1 1 0 1 1 1.4 1.42l-4 4a1 1 0 0 1-1.4 0l-4-4a1 1 0 1 1 1.4-1.42l2.3 2.3V4a1 1 0 0 1 1-1Zm-7 14a1 1 0 0 1 1 1v1h12v-1a1 1 0 1 1 2 0v2a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-2a1 1 0 0 1 1-1Z"
      />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" width="18" height="18">
      <path
        fill="currentColor"
        d="M9.55 17.05 4.5 12l1.4-1.4 3.65 3.64 8.55-8.54L19.5 7.1l-9.95 9.95Z"
      />
    </svg>
  );
}

export default function App() {
  const apkUrl = useMemo(() => appDownloadUrl(import.meta.env), []);

  return (
    <div className="page">
      <header className="topbar">
        <a className="brand" href="#top" aria-label={`${APP_NAME} accueil`}>
          <Logo />
          <span>{APP_NAME}</span>
        </a>
        <nav className="nav" aria-label="Navigation principale">
          <a href="#fonctionnalites">Fonctionnalités</a>
          <a href="#telecharger">Télécharger</a>
          <a href="#installation">Installation</a>
          <a href={GUIDE_URL} target="_blank" rel="noopener noreferrer">
            Guide
          </a>
          <a href={GITHUB_REPO_URL} target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
        </nav>
      </header>

      <main id="top">
        <section className="hero">
          <div className="hero-copy">
            <span className="pill">Application Android gratuite</span>
            <h1>
              Scannez, vérifiez et retirez en toute simplicité.
            </h1>
            <p className="lead">
              {APP_NAME} est une application mobile malgache pour scanner des numéros et
              des cartes de recharge, puis préparer vos retraits Mobile Money
              Orange Money, Airtel Money et MVola.
            </p>
            <div className="hero-actions">
              <a className="btn btn-primary" href={apkUrl} download>
                <DownloadIcon />
                Télécharger l’application
              </a>
              <a
                className="btn btn-ghost"
                href={RELEASES_URL}
                target="_blank"
                rel="noopener noreferrer"
              >
                Toutes les versions
              </a>
            </div>
            <div className="meta">
              <span>{MIN_ANDROID}</span>
              <span>Version {APP_VERSION}</span>
              <span>Fonctionne hors ligne</span>
            </div>
          </div>

          <div className="hero-card" aria-label="Points forts de Scaneko">
            <Logo size="large" />
            <h2>{APP_NAME}</h2>
            <p>Le scan de numéros et le suivi Mobile Money, sans connexion.</p>
            <ul className="check-list">
              <li><CheckIcon /> QR code, OCR, contacts et saisie manuelle</li>
              <li><CheckIcon /> Cartes de recharge et codes USSD</li>
              <li><CheckIcon /> Historique, exports CSV / PDF et reçus</li>
              <li><CheckIcon /> Disclaimer : retraits simulés localement</li>
            </ul>
          </div>
        </section>

        <section id="fonctionnalites" className="section">
          <div className="section-head">
            <h2>Ce que vous pouvez faire</h2>
            <p>Des outils simples et rapides pour le quotidien Mobile Money à Madagascar.</p>
          </div>
          <div className="feature-grid">
            {FEATURES.map((feature, index) => (
              <article className="feature-card" key={feature.title}>
                <span className="feature-number">{index + 1}</span>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="telecharger" className="section download-section">
          <div className="download-card">
            <div>
              <span className="pill pill-light">Téléchargement Android</span>
              <h2>Télécharger {APP_NAME} pour Android</h2>
              <p>
                Installez l’APK directement depuis ce site. Vous pouvez aussi retrouver
                chaque version publiée sur GitHub Releases.
              </p>
              <div className="hero-actions">
                <a className="btn btn-light" href={apkUrl} download>
                  <DownloadIcon />
                  Télécharger l’APK ({APP_VERSION})
                </a>
                <a
                  className="btn btn-outline-light"
                  href={LATEST_RELEASE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Dernière release GitHub
                </a>
              </div>
            </div>
            <div className="download-notes">
              <div><strong>Format</strong><span>APK Android</span></div>
              <div><strong>Compatibilité</strong><span>{MIN_ANDROID}</span></div>
              <div><strong>Compte de démo</strong><span>{DEMO_PHONE}</span></div>
              <div><strong>PIN de démo</strong><span>{DEMO_PIN}</span></div>
            </div>
          </div>
        </section>

        <section id="installation" className="section">
          <div className="section-head">
            <h2>Installation en 3 étapes</h2>
            <p>Aucun compte en ligne n’est nécessaire pour commencer.</p>
          </div>
          <ol className="steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="step-number">étape {index + 1}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </li>
            ))}
          </ol>
          <div className="notice">
            <strong>À savoir :</strong> les retraits et transferts de {APP_NAME} sont des
            simulations locales à but de démonstration. Aucun argent réel n’est envoyé aux
            opérateurs. Toutes les données restent sur votre téléphone.
          </div>
        </section>
      </main>

      <footer className="footer">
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
        <p className="copyright">© {new Date().getFullYear()} {APP_NAME}</p>
      </footer>
    </div>
  );
}

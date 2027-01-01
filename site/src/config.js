export const APP_NAME = 'Scaneko';
export const APP_VERSION = '1.0.0';
export const MIN_ANDROID = 'Android 8.0 (API 26)';
export const APK_FILE_NAME = 'scaneko.apk';
export const GITHUB_REPO_URL = 'https://github.com/Kanel0/scaneko';
export const RELEASES_URL = `${GITHUB_REPO_URL}/releases`;
export const LATEST_RELEASE_URL = `${GITHUB_REPO_URL}/releases/latest`;
export const GUIDE_URL = `${GITHUB_REPO_URL}/blob/main/docs/guide-utilisateur.md`;
export const ISSUES_URL = `${GITHUB_REPO_URL}/issues`;
export const DEMO_PHONE = '+261340000001';
export const DEMO_PIN = '123456';

export function appDownloadUrl(env = {}) {
  const configured = env?.VITE_APK_URL;
  if (typeof configured === 'string' && configured.trim() !== '') return configured.trim();
  return `./${APK_FILE_NAME}`;
}

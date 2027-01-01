import { describe, expect, it } from 'vitest';
import {
  APK_FILE_NAME,
  APP_NAME,
  GITHUB_REPO_URL,
  LATEST_RELEASE_URL,
  RELEASES_URL,
  appDownloadUrl,
} from '../src/config.js';

describe('configuration du site Scaneko', () => {
  it('expose le nom et le dépôt GitHub', () => {
    expect(APP_NAME).toBe('Scaneko');
    expect(GITHUB_REPO_URL).toBe('https://github.com/Kanel0/scaneko');
    expect(RELEASES_URL).toBe(`${GITHUB_REPO_URL}/releases`);
    expect(LATEST_RELEASE_URL).toBe(`${GITHUB_REPO_URL}/releases/latest`);
  });

  it('pointe par défaut vers l’APK hébergé avec le site', () => {
    expect(appDownloadUrl({})).toBe(`./${APK_FILE_NAME}`);
    expect(appDownloadUrl(undefined)).toBe(`./${APK_FILE_NAME}`);
    expect(appDownloadUrl({ VITE_APK_URL: '   ' })).toBe(`./${APK_FILE_NAME}`);
  });

  it('accepte une URL d’APK surchargée par variable d’environnement', () => {
    expect(appDownloadUrl({ VITE_APK_URL: 'https://example.test/scaneko.apk' })).toBe(
      'https://example.test/scaneko.apk',
    );
  });
});

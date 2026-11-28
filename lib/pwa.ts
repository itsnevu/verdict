import type { Metadata } from 'next';

/**
 * Install metadata for the app's own pages (login, phone sign-in, dashboard) on app.quarn.xyz. The marketing site
 * does not link the manifest, so "Add to Home Screen" there stays a plain bookmark of quarn.xyz.
 */
export const pwaMeta: Metadata = {
  manifest: '/pwa/manifest.webmanifest',
  appleWebApp: { capable: true, title: 'Quarn', statusBarStyle: 'black' },
  other: { 'mobile-web-app-capable': 'yes' },
};

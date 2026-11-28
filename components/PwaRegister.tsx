'use client';
import { useEffect } from 'react';

/** Registers the service worker (public/sw.js) on the app's own pages, in production builds over HTTPS or localhost. */
export default function PwaRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production' || !('serviceWorker' in navigator) || !window.isSecureContext) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => { /* the site works the same without it */ });
  }, []);
  return null;
}

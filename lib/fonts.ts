import { Inter } from 'next/font/google';

/**
 * Inter is scoped, not global: it loads only where a route applies `inter.variable`
 * (home page mockups as Aeonik's fallback and for the ticker, and the Changelog).
 * Landing, docs and legal text use the system stack.
 */
export const inter = Inter({ subsets: ['latin'], weight: ['400', '500'], variable: '--font-inter', display: 'swap' });

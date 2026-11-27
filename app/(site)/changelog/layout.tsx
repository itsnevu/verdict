import { inter } from '@/lib/fonts';

/** Changelog titles and body are set in Inter. */
export default function ChangelogLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${inter.variable} font-inter`}>{children}</div>;
}

import Link from 'next/link';
import type { ReactNode } from 'react';

type Variant = 'primary' | 'outline' | 'ghost';

export function ButtonLink({ href, children, variant = 'primary', size, pill, block, className = '' }:
  { href: string; children: ReactNode; variant?: Variant; size?: 'sm'; pill?: boolean; block?: boolean; className?: string }) {
  const cls = `btn btn-${variant} ${size ?? ''} ${pill ? 'pill' : ''} ${block ? 'block' : ''} ${className}`;
  return <Link href={href} className={cls}>{children}</Link>;
}

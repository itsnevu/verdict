import type { ReactNode } from 'react';

/** Every pill on the site. Tone: neutral, accent, new, update, breaking, healthy, watch, decaying, bad, solid. */
export type BadgeTone = 'neutral' | 'accent' | 'new' | 'update' | 'breaking' | 'healthy' | 'watch' | 'decaying' | 'bad' | 'solid';

export default function Badge({ children, tone = 'neutral', size = 'md', className = '' }: { children: ReactNode; tone?: BadgeTone; size?: 'sm' | 'md'; className?: string }) {
  return <span className={`badge ${size === 'sm' ? 'sm' : ''} ${className}`} data-tone={tone}>{children}</span>;
}

/** Maps a rating label (HEALTHY, WATCH, DECAYING, COLLAPSING, DEAD) to a badge tone. */
export function labelTone(label: string | null | undefined): BadgeTone {
  switch ((label ?? '').toUpperCase()) {
    case 'HEALTHY': return 'healthy';
    case 'WATCH': return 'watch';
    case 'DECAYING': return 'decaying';
    case 'COLLAPSING':
    case 'DEAD': return 'bad';
    default: return 'neutral';
  }
}

export function changeTone(t: 'New' | 'Update' | 'Breaking'): BadgeTone {
  return t === 'New' ? 'new' : t === 'Breaking' ? 'breaking' : 'update';
}

import {
  Activity, ArrowLeftRight, BadgeCheck, Bell, BookOpen, KeyRound, Plug, Plus, ChartColumn, ChartLine, CircleCheck, CodeXml, Copy, Droplet, Eye, FileText,
  Gauge, Hash, History, List, Play, Power, Route, ScanSearch, ScrollText, Server, ShieldAlert, Stamp, Tag, TrendingDown,
  Undo2, Wallet, Waypoints, Network, Percent, type LucideIcon,
} from 'lucide-react';

const map: Record<string, LucideIcon> = {
  gauge: Gauge, list: List, bars: ChartColumn, wallet: Wallet, scan: ScanSearch, activity: Activity, droplet: Droplet,
  bell: Bell, file: FileText, copy: Copy, hash: Hash, history: History, route: Route, tag: Tag, eye: Eye, chart: ChartLine,
  shield: ShieldAlert, undo: Undo2, swap: ArrowLeftRight, play: Play, bridge: Waypoints, rules: ScrollText, trend: TrendingDown,
  code: CodeXml, power: Power, stamp: Stamp, check: CircleCheck, badge: BadgeCheck, server: Server,
  book: BookOpen, network: Network, percent: Percent, key: KeyRound, plug: Plug, plus: Plus,
};

/** 18px line icon in currentColor. Decorative unless a label is given. */
export default function Icon({ name, className = 'icon', label }: { name: string; className?: string; label?: string }) {
  const C = map[name] ?? CircleCheck;
  return <C className={className} strokeWidth={1.6} aria-hidden={label ? undefined : true} aria-label={label} />;
}

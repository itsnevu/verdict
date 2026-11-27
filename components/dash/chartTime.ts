import { TickMarkType, type IChartApi, type Time, type UTCTimestamp } from 'lightweight-charts';

/**
 * Shared by every candle chart (dashboard ProChart, landing DemoChart):
 * - times in the viewer's own time zone (the device setting, like the dashboard clock), not UTC. Candles stay UTC
 *   seconds; only their labels change. 24-hour clock.
 * - a fit that never zooms in past a 60-bar window, so a young pool's handful of bars keeps normal-width candles at
 *   the right edge (empty space on the left, like an exchange) instead of giant ones.
 */
const FULL = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
const TIME = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short' });
const YEAR = new Intl.DateTimeFormat('en-GB', { year: 'numeric' });

export function localTick(t: Time, type: TickMarkType): string {
  const d = new Date((t as UTCTimestamp) * 1000);
  return type === TickMarkType.Year ? YEAR.format(d) : type === TickMarkType.Month ? MONTH.format(d) : type === TickMarkType.DayOfMonth ? DAY.format(d) : TIME.format(d);
}
export const localTime = (t: Time) => FULL.format(new Date((t as number) * 1000));

/** the narrowest view a chart fits to, in bars: fewer bars than this keep their normal width */
export const MIN_WINDOW = 60;
export function fitBars(chart: IChartApi | null | undefined, n: number) {
  const ts = chart?.timeScale();
  if (!ts) return;
  if (n >= MIN_WINDOW) ts.fitContent();
  else ts.setVisibleLogicalRange({ from: n - MIN_WINDOW, to: n + 2 });
}

/** Arrow-key roving focus for radiogroups and tablists (Arrow keys, Home, End). */
export function rove(e: React.KeyboardEvent, i: number, n: number, set: (i: number) => void) {
  const k = e.key;
  let j = -1;
  if (k === 'ArrowRight' || k === 'ArrowDown') j = (i + 1) % n;
  else if (k === 'ArrowLeft' || k === 'ArrowUp') j = (i - 1 + n) % n;
  else if (k === 'Home') j = 0;
  else if (k === 'End') j = n - 1;
  if (j < 0) return;
  e.preventDefault();
  set(j);
  const parent = (e.currentTarget as HTMLElement).parentElement;
  (parent?.children[j] as HTMLElement | undefined)?.focus();
}

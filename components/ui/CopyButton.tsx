'use client';
import { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export default function CopyButton({ text, label = 'Copy', what, className = 'copy' }: { text: string; label?: string; what?: string; className?: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      type="button"
      className={`${className} ${ok ? 'done' : ''}`}
      aria-label={ok ? 'Copied' : `${label}${what ? `: ${what}` : ''}`}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); } catch { /* clipboard blocked */ }
        setOk(true);
        setTimeout(() => setOk(false), 1400);
      }}
    >
      {ok ? <Check aria-hidden /> : <Copy aria-hidden />}
      <span aria-hidden>{ok ? 'Copied' : label}</span>
    </button>
  );
}

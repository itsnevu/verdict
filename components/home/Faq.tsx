'use client';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import Badge from '../ui/Badge';
import { faq } from '@/lib/site-data';

export default function Faq() {
  const [open, setOpen] = useState<number | null>(0);
  return (
    <section className="frame sec ruled" aria-labelledby="faq-h">
      <div className="wrap">
        <div className="sec-head center">
          <Badge tone="accent">FAQ</Badge>
          <h2 id="faq-h" className="h2">Questions, answered.</h2>
        </div>
        <div className="faq">
          {faq.map((f, i) => {
            const on = open === i;
            return (
              <div key={f.q} className="faq-i">
                <h3>
                  <button type="button" id={`faq-b-${i}`} className="faq-b" aria-expanded={on} aria-controls={`faq-p-${i}`} onClick={() => setOpen(on ? null : i)}>
                    {f.q}<ChevronDown aria-hidden />
                  </button>
                </h3>
                <div id={`faq-p-${i}`} role="region" aria-labelledby={`faq-b-${i}`} className={`faq-p ${on ? 'open' : ''}`}>
                  <div><p>{f.a}</p></div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

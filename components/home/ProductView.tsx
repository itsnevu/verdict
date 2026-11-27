'use client';
import { useState } from 'react';
import DashDemo, { type View } from '../mock/DashDemo';

const VIEWS: { id: View; label: string }[] = [
  { id: 'price', label: 'Price' },
  { id: 'score', label: 'Score history' },
  { id: 'map', label: 'Bubble map' },
];

/** Floating dock (sticky to the bottom of the viewport while the mock is on screen) + the console mock. */
export default function ProductView() {
  const [view, setView] = useState<View>('price');
  const i = VIEWS.findIndex((v) => v.id === view);
  return (
    <>
      <div className="dock-rail">
        <div className="dock" role="group" aria-label="Switch the demo console view">
          <span className="dock-knob" aria-hidden style={{ transform: `translateX(${i * 100}%)` }} />
          {VIEWS.map((v) => (
            <button key={v.id} type="button" aria-pressed={v.id === view} onClick={() => setView(v.id)}>{v.label}</button>
          ))}
        </div>
      </div>
      <div className="mock-pad">
        <div className="mframe">
          <div className="mframe-in">
            <DashDemo view={view} onView={setView} />
          </div>
        </div>
      </div>
    </>
  );
}

import { useEffect, useState } from 'react';

// Opening animation, built from the logo: bars rise, ticks draw on,
// the ball bounces up the steps. ~1.3s, once per browser session,
// tap to skip, and skipped entirely for "reduce motion".
const KEY = 'pa-splash-seen';

export default function Splash() {
  const [phase, setPhase] = useState(() => {
    try {
      if (sessionStorage.getItem(KEY)) return 'done';
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'done';
    } catch { return 'done'; }
    return 'play';
  });

  useEffect(() => {
    if (phase !== 'play') return;
    try { sessionStorage.setItem(KEY, '1'); } catch { /* private mode */ }
    const t1 = setTimeout(() => setPhase('out'), 1250);
    return () => clearTimeout(t1);
  }, [phase]);

  useEffect(() => {
    if (phase !== 'out') return;
    const t = setTimeout(() => setPhase('done'), 260);
    return () => clearTimeout(t);
  }, [phase]);

  if (phase === 'done') return null;
  return (
    <div className={`splash${phase === 'out' ? ' out' : ''}`} onClick={() => setPhase('out')} aria-hidden="true">
      <svg viewBox="0 0 240 240" width="148" height="148">
        <rect className="sp-bar b1" x="44" y="146" width="44" height="58" rx="11" fill="#4A5560" />
        <rect className="sp-bar b2" x="98" y="110" width="44" height="94" rx="11" fill="#AEB7BF" />
        <rect className="sp-bar b3" x="152" y="74" width="44" height="130" rx="11" fill="#C6F432" />
        <path className="sp-tick t1" d="M55,172 l7,7 l14,-15" stroke="#ECEFF1" />
        <path className="sp-tick t2" d="M109,136 l7,7 l14,-15" stroke="#0E1113" />
        <path className="sp-tick t3" d="M163,100 l7,7 l14,-15" stroke="#0E1113" />
        <path className="sp-trail r1" d="M66,132 Q88,82 116,98" />
        <path className="sp-trail r2" d="M116,98 Q140,42 150,46" />
        <g className="sp-ball"><g transform="translate(-174 -44)">
          <clipPath id="spc"><circle cx="174" cy="44" r="22"/></clipPath><circle cx="174" cy="44" r="22" fill="#ECEFF1"/><g clipPath="url(#spc)"><path d="M174.0,36.1 L181.5,41.6 L178.7,50.4 L169.3,50.4 L166.5,41.6Z" fill="#0E1113"/><path d="M174.0,36.1 L174.0,29.5" stroke="#0E1113" strokeWidth="1.8"/><path d="M178.9,15.7 L182.0,25.0 L174.0,30.8 L166.0,25.0 L169.1,15.7Z" fill="#0E1113"/><path d="M181.5,41.6 L187.8,39.5" stroke="#0E1113" strokeWidth="1.8"/><path d="M202.5,39.9 L194.5,45.7 L186.6,39.9 L189.6,30.6 L199.4,30.6Z" fill="#0E1113"/><path d="M178.7,50.4 L182.5,55.7" stroke="#0E1113" strokeWidth="1.8"/><path d="M186.7,69.8 L178.7,64.0 L181.8,54.7 L191.6,54.7 L194.6,64.0Z" fill="#0E1113"/><path d="M169.3,50.4 L165.5,55.7" stroke="#0E1113" strokeWidth="1.8"/><path d="M153.4,64.0 L156.4,54.7 L166.2,54.7 L169.3,64.0 L161.3,69.8Z" fill="#0E1113"/><path d="M166.5,41.6 L160.2,39.5" stroke="#0E1113" strokeWidth="1.8"/><path d="M148.6,30.6 L158.4,30.6 L161.4,39.9 L153.5,45.7 L145.5,39.9Z" fill="#0E1113"/></g><circle cx="174" cy="44" r="22" fill="none" stroke="#ECEFF1" strokeWidth="3"/>
        </g></g>
      </svg>
      <div className="sp-word">Parlay<span>Analyzer</span></div>
    </div>
  );
}

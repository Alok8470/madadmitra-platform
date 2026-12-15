import { useEffect, useRef, useState, useCallback } from 'react';

interface IntroSplashProps {
  onComplete: () => void;
}

const SPARKS = [
  { x: '-38px', y: '-34px', color: '#f59b2b', delay: '430ms', size: 7 },
  { x: '38px', y: '-32px', color: '#0c2d57', delay: '460ms', size: 7 },
  { x: '-46px', y: '8px', color: '#f59b2b', delay: '490ms', size: 5 },
  { x: '46px', y: '10px', color: '#0c2d57', delay: '510ms', size: 5 },
  { x: '0px', y: '-48px', color: '#f59b2b', delay: '450ms', size: 6 },
  { x: '0px', y: '44px', color: '#133c6e', delay: '520ms', size: 5 },
] as const;

export default function IntroSplash({ onComplete }: IntroSplashProps) {
  const [wordmarkOpen, setWordmarkOpen] = useState(false);
  const [sheenActive, setSheenActive] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [reducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const completedRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const finish = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    timersRef.current.forEach((id) => window.clearTimeout(id));
    timersRef.current = [];
    onComplete();
  }, [onComplete]);

  const handleSkip = useCallback(() => {
    if (exiting || completedRef.current) return;
    setExiting(true);
    const id = window.setTimeout(finish, 320);
    timersRef.current.push(id);
  }, [exiting, finish]);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    if (reducedMotion) {
      setWordmarkOpen(true);
      const exitTimer = window.setTimeout(() => setExiting(true), 550);
      const doneTimer = window.setTimeout(finish, 850);
      timersRef.current.push(exitTimer, doneTimer);
    } else {
      const t1 = window.setTimeout(() => setWordmarkOpen(true), 620);
      const t2 = window.setTimeout(() => setSheenActive(true), 1220);
      const t3 = window.setTimeout(() => setExiting(true), 1980);
      const t4 = window.setTimeout(finish, 2450);
      timersRef.current.push(t1, t2, t3, t4);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
      timersRef.current.forEach((id) => window.clearTimeout(id));
      timersRef.current = [];
    };
  }, [finish, handleSkip, reducedMotion]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="MadadMitra intro animation"
      className={`fixed inset-0 z-[10000] flex flex-col items-center justify-center overflow-hidden select-none bg-[#f7f6f1] transition-all duration-500 ease-out ${
        exiting ? 'opacity-0 scale-[1.03] pointer-events-none' : 'opacity-100 scale-100'
      }`}
    >
      {/* Ambient Brand Glows matching Logo Colors (Warm Amber + Deep Navy) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-24 top-1/3 h-80 w-80 -translate-y-1/2 rounded-full bg-[#f59b2b]/15 blur-3xl transition-transform duration-1000"
        style={{
          transform: wordmarkOpen
            ? 'translate(8%, -45%) scale(1.15)'
            : 'translate(24%, -50%) scale(0.95)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 bottom-1/3 h-80 w-80 translate-y-1/2 rounded-full bg-[#0c2d57]/12 blur-3xl transition-transform duration-1000"
        style={{
          transform: wordmarkOpen
            ? 'translate(-8%, 45%) scale(1.15)'
            : 'translate(-24%, 50%) scale(0.95)',
        }}
      />

      {/* Skip Button */}
      <button
        type="button"
        onClick={handleSkip}
        className="absolute top-4 right-4 sm:top-6 sm:right-6 z-10 inline-flex items-center gap-1.5 rounded-full border border-[#0c2d57]/15 bg-white/80 backdrop-blur-sm px-3.5 py-1.5 text-xs font-semibold text-[#0c2d57] shadow-sm hover:bg-white hover:border-[#0c2d57]/30 transition-all active:scale-95 cursor-pointer"
      >
        <span>Skip</span>
        <span aria-hidden="true" className="text-[#f59b2b] font-bold">→</span>
      </button>

      {/* Main Logo Lockup Stage */}
      <div className="relative flex flex-col items-center justify-center px-5 max-w-full">
        <div
          className={`relative flex items-center justify-center transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            wordmarkOpen ? 'gap-3 sm:gap-4' : 'gap-0'
          }`}
        >
          {/* Icon Emblem + Handshake Bloom */}
          <div className="relative shrink-0 h-16 w-16 xs:h-20 xs:w-20 sm:h-24 sm:w-24 flex items-center justify-center">
            {!reducedMotion && (
              <>
                {/* Converging Left (Amber) & Right (Navy) Helping Hand Arcs */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 120 120"
                  fill="none"
                  className={`pointer-events-none absolute -inset-3 h-[calc(100%+1.5rem)] w-[calc(100%+1.5rem)] transition-opacity duration-500 ${
                    wordmarkOpen ? 'opacity-0' : 'opacity-100'
                  }`}
                >
                  <path
                    d="M 58 98 C 22 76, 16 42, 34 24 C 46 12, 58 24, 60 36"
                    stroke="#f59b2b"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    className="mm-intro-arc-left"
                  />
                  <path
                    d="M 62 98 C 98 76, 104 42, 86 24 C 74 12, 62 24, 60 36"
                    stroke="#0c2d57"
                    strokeWidth="4.5"
                    strokeLinecap="round"
                    className="mm-intro-arc-right"
                  />
                </svg>

                {/* Handshake Ripple Ring */}
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-full border-2 border-[#f59b2b]/55 mm-intro-ring"
                />
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-1 rounded-full border border-[#0c2d57]/35 mm-intro-ring-secondary"
                />

                {/* Radiating Clasp Sparkles */}
                {SPARKS.map((spark, idx) => (
                  <span
                    key={idx}
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 rounded-full mm-intro-spark"
                    style={
                      {
                        width: `${spark.size}px`,
                        height: `${spark.size}px`,
                        backgroundColor: spark.color,
                        animationDelay: spark.delay,
                        '--spark-x': spark.x,
                        '--spark-y': spark.y,
                      } as React.CSSProperties
                    }
                  />
                ))}
              </>
            )}

            {/* Official MadadMitra Heart-Handshake Emblem */}
            <img
              src="/madadmitra-logo.png"
              alt="MadadMitra Logo"
              width={96}
              height={96}
              loading="eager"
              decoding="sync"
              className={`relative h-full w-full object-contain drop-shadow-[0_8px_18px_rgba(12,45,87,0.12)] ${
                reducedMotion ? '' : 'mm-intro-emblem-bloom'
              }`}
            />
          </div>

          {/* Expandable Wordmark Lockup ("MadadMitra / Your Helping Hand") */}
          <div
            className={`relative overflow-hidden transition-[max-width,opacity] duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              wordmarkOpen
                ? 'max-w-[260px] xs:max-w-[300px] sm:max-w-[420px] opacity-100'
                : 'max-w-0 opacity-0'
            }`}
          >
            <div className="relative py-1 pr-1 whitespace-nowrap">
              {/* Brand Title */}
              <div className="font-display text-[1.65rem] xs:text-[2rem] sm:text-[2.75rem] font-extrabold tracking-[-0.03em] leading-[1.05] flex items-baseline">
                <span
                  className={`inline-block text-[#0c2d57] ${
                    reducedMotion
                      ? ''
                      : wordmarkOpen
                      ? 'mm-intro-word-in'
                      : 'opacity-0 translate-y-3'
                  }`}
                >
                  Madad
                </span>
                <span
                  className={`inline-block text-[#f59b2b] ${
                    reducedMotion
                      ? ''
                      : wordmarkOpen
                      ? 'mm-intro-word-in-delayed'
                      : 'opacity-0 translate-y-3'
                  }`}
                >
                  Mitra
                </span>
              </div>

              {/* Tagline: Your Helping Hand */}
              <p
                className={`mt-1 sm:mt-1.5 font-display text-[0.78rem] xs:text-[0.9rem] sm:text-[1.18rem] font-bold text-[#0c2d57] transition-all duration-500 ease-out ${
                  wordmarkOpen
                    ? 'opacity-100 tracking-[0.02em] translate-y-0 delay-200'
                    : 'opacity-0 tracking-[0.14em] translate-y-2'
                }`}
              >
                Your Helping Hand
              </p>

              {/* Two-Tone Brand Accent Line */}
              <div
                aria-hidden="true"
                className={`mt-2 h-[3px] rounded-full bg-gradient-to-r from-[#f59b2b] via-[#e58719] to-[#0c2d57] transition-all duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] delay-300 ${
                  wordmarkOpen ? 'w-full opacity-90' : 'w-0 opacity-0'
                }`}
              />

              {/* Diagonal Light Sheen Sweep */}
              {!reducedMotion && sheenActive && (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 -left-1/2 w-1/2 bg-gradient-to-r from-transparent via-white/70 to-transparent skew-x-[-22deg] mm-intro-sheen"
                />
              )}
            </div>
          </div>
        </div>

        {/* Subtle Progress Line */}
        <div
          aria-hidden="true"
          className="mt-8 h-[3px] w-36 sm:w-44 overflow-hidden rounded-full bg-[#0c2d57]/10"
        >
          <div
            className={`h-full rounded-full bg-gradient-to-r from-[#f59b2b] to-[#0c2d57] ${
              reducedMotion ? 'w-full' : 'mm-intro-progress'
            }`}
          />
        </div>
      </div>
    </div>
  );
}

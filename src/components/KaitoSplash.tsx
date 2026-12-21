import { useEffect, useState } from 'react';
import { ScramjetMark } from './BrandIcons';

interface KaitoSplashProps {
  disabled?: boolean;
  onDone?: () => void;
}

export function KaitoSplash({ disabled = false, onDone }: KaitoSplashProps) {
  const [phase, setPhase] = useState<'show' | 'exit' | 'gone'>(() =>
    disabled ? 'gone' : 'show',
  );

  useEffect(() => {
    if (disabled) {
      setPhase('gone');
      return;
    }

    const exitTimer = window.setTimeout(() => {
      setPhase('exit');
    }, 1050);

    const goneTimer = window.setTimeout(() => {
      setPhase('gone');
      onDone?.();
    }, 1450);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(goneTimer);
    };
  }, [disabled, onDone]);

  if (phase === 'gone') return null;

  const handleSkip = () => {
    if (phase === 'show') {
      setPhase('exit');
      window.setTimeout(() => {
        setPhase('gone');
        onDone?.();
      }, 280);
    }
  };

  return (
    <div
      role="status"
      aria-label="kaito 起動画面"
      onClick={handleSkip}
      className={`kaito-ambient fixed inset-0 z-[100] flex cursor-pointer flex-col items-center justify-center transition-opacity duration-400 ${
        phase === 'exit' ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      <div className="relative flex flex-col items-center">
        {/* Ambient blue halo behind the glass mark */}
        <div
          className="kaito-splash-halo pointer-events-none absolute -top-16 h-64 w-64 rounded-full"
          aria-hidden="true"
        />

        {/* Expanding specular ring */}
        <div
          className="kaito-splash-ring pointer-events-none absolute -top-3 h-28 w-28 rounded-[30px] border border-sky-300/40"
          aria-hidden="true"
        />

        {/* Liquid glass badge */}
        <div className="kaito-surface-strong kaito-splash-badge relative flex h-22 w-22 items-center justify-center rounded-[26px] border">
          <ScramjetMark className="h-10 w-10 text-[#93C5FD]" />
        </div>

        {/* Title (no subtitle) */}
        <h1 className="kaito-splash-wordmark font-display mt-6 text-4xl font-bold tracking-tight text-white">
          kaito
        </h1>

        {/* Hairline loading bar */}
        <div className="mt-6 h-[3px] w-36 overflow-hidden rounded-full bg-white/10">
          <div className="kaito-splash-bar h-full w-full rounded-full bg-gradient-to-r from-[#2563EB] via-[#60A5FA] to-[#93C5FD]" />
        </div>
      </div>
    </div>
  );
}

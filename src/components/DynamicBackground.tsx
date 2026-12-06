import React from 'react';

export type DynamicBackgroundVariant = 'aurora' | 'mesh' | 'grid' | 'clean';
export type DynamicThemeMode = 'classic' | 'emerald' | 'midnight' | 'sunset';

interface DynamicBackgroundProps {
  theme?: DynamicThemeMode;
  variant?: DynamicBackgroundVariant;
  className?: string;
}

const PALETTES: Record<
  DynamicThemeMode,
  { orb1: string; orb2: string; orb3: string; wash: string }
> = {
  classic: {
    orb1: 'bg-sky-300/45',
    orb2: 'bg-indigo-300/40',
    orb3: 'bg-cyan-200/45',
    wash: 'from-sky-50/70 via-transparent to-indigo-50/60',
  },
  emerald: {
    orb1: 'bg-emerald-300/45',
    orb2: 'bg-teal-300/40',
    orb3: 'bg-lime-200/40',
    wash: 'from-emerald-50/70 via-transparent to-teal-50/60',
  },
  midnight: {
    orb1: 'bg-violet-600/25',
    orb2: 'bg-indigo-600/25',
    orb3: 'bg-fuchsia-600/20',
    wash: 'from-violet-950/60 via-transparent to-indigo-950/60',
  },
  sunset: {
    orb1: 'bg-amber-300/45',
    orb2: 'bg-orange-300/40',
    orb3: 'bg-rose-200/40',
    wash: 'from-amber-50/75 via-transparent to-orange-50/60',
  },
};

export const DynamicBackground: React.FC<DynamicBackgroundProps> = ({
  theme = 'classic',
  variant = 'aurora',
  className = '',
}) => {
  if (variant === 'clean') return null;

  const p = PALETTES[theme];

  return (
    <div
      aria-hidden="true"
      className={`no-print pointer-events-none absolute inset-0 overflow-hidden select-none z-0 ${className}`}
    >
      {/* Subtle full-canvas wash */}
      <div className={`absolute inset-0 bg-gradient-to-br ${p.wash}`} />

      {(variant === 'aurora' || variant === 'mesh') && (
        <>
          <div
            className={`animate-orb-1 absolute -top-28 -left-24 w-[420px] h-[420px] rounded-full blur-3xl ${p.orb1}`}
          />
          <div
            className={`animate-orb-2 absolute top-1/4 -right-28 w-[460px] h-[460px] rounded-full blur-3xl ${p.orb2}`}
          />
          <div
            className={`animate-orb-3 absolute -bottom-28 left-1/3 w-[380px] h-[380px] rounded-full blur-3xl ${p.orb3}`}
          />
        </>
      )}

      {(variant === 'mesh' || variant === 'grid') && (
        <div
          className={`absolute inset-0 bg-micro-grid ${
            theme === 'midnight' ? 'opacity-20' : 'opacity-50'
          }`}
        />
      )}
    </div>
  );
};

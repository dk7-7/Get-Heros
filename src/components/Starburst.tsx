interface StarburstProps {
  children: React.ReactNode;
  color?: string;
  size?: string;
  className?: string;
}

const STAR_POINTS =
  '0.0,-58.0 9.8,-42.9 25.2,-52.3 27.4,-34.4 45.3,-36.2 39.6,-19.1 56.5,-12.9 44.0,0.0 56.5,12.9 39.6,19.1 45.3,36.2 27.4,34.4 25.2,52.3 9.8,42.9 0.0,58.0 -9.8,42.9 -25.2,52.3 -27.4,34.4 -45.3,36.2 -39.6,19.1 -56.5,12.9 -44.0,0.0 -56.5,-12.9 -39.6,-19.1 -45.3,-36.2 -27.4,-34.4 -25.2,-52.3 -9.8,-42.9';

export function Starburst({
  children,
  color = 'var(--color-hero-red)',
  size = 'h-28 w-28',
  className = '',
}: StarburstProps) {
  return (
    <div className={`relative inline-flex items-center justify-center ${size} ${className}`}>
      <svg viewBox="-62 -62 124 124" className="absolute inset-0 h-full w-full drop-shadow-[3px_3px_0_rgba(0,0,0,0.55)]">
        <polygon
          points={STAR_POINTS}
          fill={color}
          stroke="var(--color-ink)"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </svg>
      <div className="font-display relative px-5 py-4 text-center leading-none text-white">
        {children}
      </div>
    </div>
  );
}

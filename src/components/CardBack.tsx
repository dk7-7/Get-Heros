interface CardBackProps {
  label?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const EMBLEM_SIZES: Record<'sm' | 'md' | 'lg', number> = {
  sm: 24,
  md: 40,
  lg: 64,
};

/**
 * Intentional original geometric SVG card-back placeholder.
 * No emoji, no initials. Used whenever card art is missing or fails to load.
 */
export function CardBack({ label, size = 'md', className = '' }: CardBackProps) {
  const iconSize = EMBLEM_SIZES[size];

  return (
    <div
      className={`card-back-bg flex h-full w-full flex-col items-center justify-center gap-2 select-none ${className}`}
      aria-label={label ?? 'Card back'}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="24"
          cy="24"
          r="20"
          stroke="var(--muted)"
          strokeOpacity="0.45"
          strokeWidth="1.5"
        />
        <circle
          cx="24"
          cy="24"
          r="14"
          stroke="var(--text)"
          strokeOpacity="0.25"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        <path
          d="M24 12 L27 20 L35 20 L28.5 25 L31 33 L24 28 L17 33 L19.5 25 L13 20 L21 20 Z"
          stroke="var(--text)"
          strokeWidth="1.5"
          fill="none"
          strokeLinejoin="round"
        />
      </svg>
      {label && size !== 'sm' && (
        <span className="text-xs font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
          {label}
        </span>
      )}
    </div>
  );
}

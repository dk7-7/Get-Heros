interface CircularTimerProps {
  remainingMs: number;
  durationMs: number;
  size?: number;
}

export function CircularTimer({ remainingMs, durationMs, size = 80 }: CircularTimerProps) {
  const safeDuration = Math.max(1000, durationMs);
  const clamped = Math.max(0, Math.min(remainingMs, safeDuration));
  const seconds = Math.ceil(clamped / 1000);
  const progress = clamped / safeDuration;

  const stroke = 5;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - progress);

  const urgent = seconds <= 5;
  const ringColor = urgent ? 'var(--urgent)' : 'var(--blue)';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`${seconds} seconds remaining${urgent ? ' (final countdown)' : ''}`}
      role="timer"
    >
      <svg width={size} height={size} className="-rotate-90" aria-hidden="true">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="var(--surface-deep)"
          stroke="var(--surface)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className="circular-timer-ring"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <span
          className={`font-display tabular-nums leading-none ${
            size < 72 ? 'text-[28px]' : 'text-[40px]'
          } ${urgent ? 'text-[var(--urgent)]' : 'text-[var(--text)]'}`}
        >
          {String(seconds).padStart(2, '0')}
        </span>
        {size >= 72 && (
          <span className="mt-0.5 text-xs font-semibold uppercase tracking-[0.06em] text-[var(--muted)]">
            sec
          </span>
        )}
      </div>
    </div>
  );
}

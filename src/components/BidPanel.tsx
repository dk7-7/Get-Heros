import { useEffect, useRef } from 'react';
import { Coins } from 'lucide-react';
import type { GamePreferences } from '../utils/sound';
import './BidPanel.css';

let coin: HTMLAudioElement | undefined;
export function chipSound({ muted, volume }: GamePreferences) {
  if (muted || !volume) return;
  coin ??= new Audio('/bid-coin.wav');
  coin.volume = volume;
  coin.currentTime = 0;
  void coin.play().catch(() => {});
}

export function Budget({ value, lowEffects }: { value: number; won?: boolean; lowEffects: boolean }) {
  const numRef = useRef<HTMLSpanElement | null>(null);
  const previous = useRef(value);
  useEffect(() => {
    const from = previous.current;
    previous.current = value;
    if (
      from === value ||
      lowEffects ||
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      !numRef.current ||
      typeof numRef.current.animate !== 'function'
    ) {
      return;
    }
    const anim = numRef.current.animate([{ opacity: 0.35 }, { opacity: 1 }], {
      duration: 220,
      easing: 'ease-out',
    });
    return () => anim.cancel();
  }, [value, lowEffects]);
  return <div className="bid-wallet">
    <span className="sr-only">Your budget</span>
    <strong><Coins aria-hidden="true" size={19} /><span ref={numRef}>${value}</span></strong>
  </div>;
}

export function TurnBadge({
  isMyTurn,
  turnPlayerName,
  nextPlayerName,
  isResolved,
  winnerName,
  timerEnabled,
  seconds,
  percent,
  urgent,
  autoActionLabel,
}: {
  isMyTurn: boolean;
  turnPlayerName: string | null;
  nextPlayerName: string | null;
  isResolved: boolean;
  winnerName: string | null;
  timerEnabled: boolean;
  seconds: number;
  percent: number;
  urgent: boolean;
  autoActionLabel: string | null;
}) {
  if (!isResolved && isMyTurn && timerEnabled) {
    return (
      <div
        role="timer"
        aria-live="polite"
        aria-label={`Your turn, ${seconds} seconds remaining. ${autoActionLabel ?? ''}`}
        className="bid-turn-active"
      >
        <div className="bid-turn-meta">
          <strong>Your turn</strong>
          {autoActionLabel && <span className="bid-turn-auto">{autoActionLabel}</span>}
        </div>
        <div className={'bid-clock' + (urgent ? ' urgent' : '')}>
          <svg viewBox="0 0 80 80" aria-hidden="true">
            <circle cx="40" cy="40" r="36" stroke="var(--surface-deep)" />
            <circle
              cx="40"
              cy="40"
              r="36"
              stroke="currentColor"
              pathLength="100"
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100 - percent}
            />
          </svg>
          <strong>{seconds}</strong>
        </div>
      </div>
    );
  }

  const label = isResolved
    ? winnerName
      ? 'Sold!'
      : 'Unsold'
    : isMyTurn
    ? 'Your turn'
    : turnPlayerName
    ? `Waiting for ${turnPlayerName}`
    : 'Waiting';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`bid-turn ${isMyTurn && !isResolved ? 'mine' : isResolved ? 'resolved' : 'waiting'}`}
    >
      <strong>{label}</strong>
      {!isResolved && nextPlayerName && (
        <span className="bid-turn-next">Next: {nextPlayerName}</span>
      )}
    </div>
  );
}

const labels = {
  move: 'Your move!', lead: "You're leading", outbid: 'Outbid', sold: 'Sold!',
  wait: 'Waiting', closed: 'Unsold', out: 'Passed', watch: 'Spectating',
  limit: "Can't afford, auto-skipped",
};

export function BidStatus({ state, maxBid }: { state: keyof typeof labels; maxBid: number }) {
  const message = state === 'limit'
    ? `Can't afford, auto-skipped (max $${maxBid})`
    : undefined;
  return <div role="status" className={'bid-status ' + state} title={message}>
    {message && <span className="sr-only">{message}</span>}
    <span aria-hidden={message ? true : undefined}>{labels[state]}</span>
  </div>;
}

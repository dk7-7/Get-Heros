import { useEffect, useState } from 'react';

export interface GamePreferences {
  muted: boolean;
  volume: number; // 0..1
  haptics: boolean;
  lowEffects: boolean;
}

const PREFS_KEY = 'hero-drafts-prefs-v1';

const DEFAULT_PREFS: GamePreferences = {
  muted: false,
  volume: 0.55,
  haptics: true,
  lowEffects: false,
};

export function loadPreferences(): GamePreferences {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<GamePreferences>;
    return {
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : DEFAULT_PREFS.muted,
      volume:
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1
          ? parsed.volume
          : DEFAULT_PREFS.volume,
      haptics: typeof parsed.haptics === 'boolean' ? parsed.haptics : DEFAULT_PREFS.haptics,
      lowEffects:
        typeof parsed.lowEffects === 'boolean' ? parsed.lowEffects : DEFAULT_PREFS.lowEffects,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function savePreferences(prefs: GamePreferences) {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore storage errors
  }
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.lowEffects = prefs.lowEffects ? 'true' : 'false';
  }
}

export function useGamePreferences() {
  const [prefs, setPrefs] = useState<GamePreferences>(loadPreferences);

  useEffect(() => {
    savePreferences(prefs);
  }, [prefs]);

  return {
    prefs,
    updatePrefs: (patch: Partial<GamePreferences>) =>
      setPrefs((prev) => ({ ...prev, ...patch })),
  };
}

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    audioCtx = new Ctx();
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(params: {
  freq: number;
  endFreq?: number;
  duration: number;
  type?: OscillatorType;
  gain?: number;
  delay?: number;
  prefs: GamePreferences;
}) {
  const { freq, endFreq, duration, type = 'triangle', gain = 0.16, delay = 0, prefs } = params;
  if (prefs.muted || prefs.volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const vol = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
  }
  vol.gain.setValueAtTime(0.0001, now);
  vol.gain.linearRampToValueAtTime(gain * prefs.volume, now + 0.015);
  vol.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(vol);
  vol.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function triggerHaptic(pattern: number | number[], prefs: GamePreferences) {
  if (!prefs.haptics) return;
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // ignore unsupported vibrate errors
    }
  }
}

export const sfx = {
  reveal(prefs: GamePreferences) {
    playTone({ freq: 220, endFreq: 520, duration: 0.22, type: 'sine', gain: 0.14, prefs });
    playTone({ freq: 440, endFreq: 660, duration: 0.18, type: 'triangle', gain: 0.08, delay: 0.06, prefs });
  },
  bid(prefs: GamePreferences) {
    playTone({
      freq: 620,
      endFreq: 420,
      duration: 0.045,
      type: 'sine',
      gain: 0.07,
      prefs,
    });
  },
  outbid(prefs: GamePreferences) {
    playTone({ freq: 340, endFreq: 210, duration: 0.18, type: 'sawtooth', gain: 0.1, prefs });
    playTone({ freq: 260, endFreq: 170, duration: 0.18, type: 'sawtooth', gain: 0.08, delay: 0.09, prefs });
    triggerHaptic([28, 40, 28], prefs);
  },
  tick(prefs: GamePreferences, urgent: boolean) {
    playTone({
      freq: urgent ? 980 : 640,
      endFreq: urgent ? 720 : 520,
      duration: urgent ? 0.08 : 0.05,
      type: 'sine',
      gain: urgent ? 0.14 : 0.05,
      prefs,
    });
    if (urgent) triggerHaptic(12, prefs);
  },
  sold(prefs: GamePreferences) {
    playTone({ freq: 523.25, duration: 0.22, type: 'sine', gain: 0.08, prefs });
    playTone({ freq: 659.25, duration: 0.28, type: 'sine', gain: 0.08, delay: 0.08, prefs });
  },
  yourTurn(prefs: GamePreferences) {
    playTone({ freq: 587.33, endFreq: 783.99, duration: 0.14, type: 'triangle', gain: 0.14, prefs });
    playTone({ freq: 880, duration: 0.18, type: 'sine', gain: 0.12, delay: 0.09, prefs });
    triggerHaptic([35, 30, 50], prefs);
  },
  win(prefs: GamePreferences) {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      playTone({ freq: f, duration: 0.28, type: 'triangle', gain: 0.15, delay: i * 0.09, prefs });
    });
    triggerHaptic([40, 30, 40, 30, 80], prefs);
  },
};

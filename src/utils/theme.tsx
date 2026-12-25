import { useEffect, useState } from 'react';
import { Monitor, Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

const THEME_KEY = 'hero-drafts-theme-v1';

export function getSavedThemeMode(): ThemeMode {
  try {
    const raw = localStorage.getItem(THEME_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
  } catch {
    // ignore storage errors
  }
  return 'system';
}

export function resolveTheme(mode: ThemeMode): ResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: light)').matches) {
    return 'light';
  }
  return 'dark';
}

export function applyTheme(mode: ThemeMode) {
  const resolved = resolveTheme(mode);
  if (typeof document !== 'undefined') {
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeMode = mode;
    document.documentElement.style.colorScheme = resolved;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', resolved === 'light' ? '#FBF3E4' : '#1A0B3B');
    }
  }
  return resolved;
}

export function useTheme() {
  const [mode, setMode] = useState<ThemeMode>(getSavedThemeMode);
  const [resolved, setResolved] = useState<ResolvedTheme>(() => resolveTheme(getSavedThemeMode()));

  useEffect(() => {
    try {
      localStorage.setItem(THEME_KEY, mode);
    } catch {
      // ignore
    }
    setResolved(applyTheme(mode));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('hero-theme-change', { detail: mode }));
    }
  }, [mode]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onExternal = (e: Event) => {
      const next = (e as CustomEvent<ThemeMode>).detail;
      if (next && next !== mode) setMode(next);
    };
    window.addEventListener('hero-theme-change', onExternal);
    return () => window.removeEventListener('hero-theme-change', onExternal);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'system' || typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = () => setResolved(applyTheme('system'));
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [mode]);

  const cycleMode = () => {
    setMode((prev) => (prev === 'system' ? 'light' : prev === 'light' ? 'dark' : 'system'));
  };

  return { mode, resolved, setMode, cycleMode };
}

export function ThemeToggleButton({
  mode,
  resolved,
  onCycle,
}: {
  mode: ThemeMode;
  resolved: ResolvedTheme;
  onCycle: () => void;
}) {
  const label =
    mode === 'system'
      ? `Theme: System (${resolved}) — click to switch to Light`
      : mode === 'light'
      ? 'Theme: Light — click to switch to Dark'
      : 'Theme: Dark — click to switch to System';

  return (
    <button
      type="button"
      onClick={onCycle}
      aria-label={label}
      title={label}
      className="arcade-chip inline-flex h-11 min-w-[44px] items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-bold text-[var(--text)] transition hover:bg-[var(--primary)] hover:text-[var(--primary-text)]"
    >
      {mode === 'system' ? (
        <Monitor className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : resolved === 'light' ? (
        <Sun className="h-4 w-4 shrink-0" aria-hidden="true" />
      ) : (
        <Moon className="h-4 w-4 shrink-0" aria-hidden="true" />
      )}
      <span className="hidden sm:inline capitalize">{mode}</span>
    </button>
  );
}

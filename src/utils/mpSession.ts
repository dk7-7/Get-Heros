import type { SessionInfo } from '../../shared/types';
import { extractRoomCodeFromUrl } from './router';

const SESSIONS_KEY = 'hero-drafts-mp-sessions-v1';
const LEGACY_SESSION_KEY = 'hero-drafts-mp-session-v1';

interface StoredSessions {
  lastCode: string | null;
  sessions: Record<string, SessionInfo>;
}

function readStore(): StoredSessions {
  try {
    const raw = localStorage.getItem(SESSIONS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSessions>;
      if (parsed && typeof parsed.sessions === 'object' && parsed.sessions) {
        return {
          lastCode: typeof parsed.lastCode === 'string' ? parsed.lastCode : null,
          sessions: parsed.sessions,
        };
      }
    }
    // Migrate legacy sessionStorage if present
    const legacyRaw = sessionStorage.getItem(LEGACY_SESSION_KEY);
    if (legacyRaw) {
      const s = JSON.parse(legacyRaw) as Partial<SessionInfo>;
      if (s.code && s.playerId && s.sessionToken && s.nickname) {
        const code = s.code.toUpperCase();
        const store: StoredSessions = {
          lastCode: code,
          sessions: { [code]: { ...s, code } as SessionInfo },
        };
        localStorage.setItem(SESSIONS_KEY, JSON.stringify(store));
        sessionStorage.removeItem(LEGACY_SESSION_KEY);
        return store;
      }
    }
  } catch {
    // ignore storage errors
  }
  return { lastCode: null, sessions: {} };
}

function writeStore(store: StoredSessions) {
  try {
    localStorage.setItem(SESSIONS_KEY, JSON.stringify(store));
  } catch {
    // ignore storage errors
  }
}

export function saveMpSession(session: SessionInfo) {
  const code = session.code.toUpperCase();
  const store = readStore();
  store.sessions[code] = { ...session, code };
  store.lastCode = code;
  writeStore(store);
}

export function removeMpSession(code?: string | null) {
  if (!code) {
    try {
      localStorage.removeItem(SESSIONS_KEY);
      sessionStorage.removeItem(LEGACY_SESSION_KEY);
    } catch {
      // ignore
    }
    return;
  }
  const upper = code.toUpperCase();
  const store = readStore();
  delete store.sessions[upper];
  if (store.lastCode === upper) {
    const remaining = Object.keys(store.sessions);
    store.lastCode = remaining.length > 0 ? remaining[0] : null;
  }
  writeStore(store);
}

export function loadMpSession(preferredCode?: string | null): SessionInfo | null {
  const store = readStore();
  const target = (preferredCode ?? extractRoomCodeFromUrl())?.toUpperCase() ?? store.lastCode;
  if (!target) return null;
  const s = store.sessions[target];
  if (s && s.code && s.playerId && s.sessionToken && s.nickname) {
    return s;
  }
  return null;
}

export function hasActiveMpSession(): boolean {
  return Boolean(loadMpSession());
}

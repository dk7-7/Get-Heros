import type { AppRoute } from '../components/LandingPage';

export const ROUTE_PATHS: Record<AppRoute, string> = {
  home: '/',
  multiplayer: '/rooms',
  auction: '/solo',
  packs: '/packs',
  collection: '/collection',
  duel: '/duel',
  draft: '/draft',
  heroedle: '/heroedle',
  'how-to-play': '/how-to-play',
  about: '/about',
  credits: '/credits',
  privacy: '/privacy',
};

export const ROUTE_TITLES: Record<AppRoute, string> = {
  home: 'Get Heroes',
  multiplayer: 'Get Heroes',
  auction: 'Get Heroes',
  packs: 'Get Heroes',
  collection: 'Get Heroes',
  duel: 'Get Heroes',
  draft: 'Get Heroes',
  heroedle: 'Get Heroes',
  'how-to-play': 'Get Heroes',
  about: 'Get Heroes',
  credits: 'Get Heroes',
  privacy: 'Get Heroes',
};

const PATH_TO_ROUTE = new Map<string, AppRoute>(
  (Object.entries(ROUTE_PATHS) as [AppRoute, string][]).map(([route, path]) => [path, route])
);

export function extractRoomCodeFromUrl(
  pathname: string = window.location.pathname,
  search: string = window.location.search
): string | null {
  const roomMatch = pathname.match(/^\/room\/([A-Za-z0-9]{4,10})\/?$/i);
  if (roomMatch) {
    return roomMatch[1].toUpperCase();
  }
  const params = new URLSearchParams(search);
  const q = params.get('room')?.trim();
  return q ? q.toUpperCase() : null;
}

export function parseRouteFromLocation(
  pathname: string = window.location.pathname,
  search: string = window.location.search
): AppRoute {
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  if (extractRoomCodeFromUrl(normalized, search)) {
    return 'multiplayer';
  }
  return PATH_TO_ROUTE.get(normalized.toLowerCase()) ?? 'home';
}

export function pushRouteUrl(route: AppRoute, replace = false) {
  const targetPath = ROUTE_PATHS[route] ?? '/';
  if (window.location.pathname !== targetPath || window.location.search) {
    if (replace) {
      window.history.replaceState({ route }, '', targetPath);
    } else {
      window.history.pushState({ route }, '', targetPath);
    }
  }
  document.title = ROUTE_TITLES[route];
}

export function syncRoomUrl(roomCode: string | null) {
  const targetPath = roomCode ? `/room/${roomCode.toUpperCase()}` : ROUTE_PATHS.multiplayer;
  if (window.location.pathname !== targetPath || window.location.search) {
    window.history.replaceState({ route: 'multiplayer', roomCode }, '', targetPath);
  }
  document.title = 'Get Heroes';
}

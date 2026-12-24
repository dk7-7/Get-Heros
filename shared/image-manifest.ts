import rawManifest from './data/image-manifest.json';

export type ImageSourceKind = 'local' | 'comicvine' | 'pokeapi' | 'anilist' | 'placeholder';

export interface ImageManifestEntry {
  card: string | null;
  thumb: string | null;
  focalPoint: string;
  source: ImageSourceKind;
  credit: string;
  creditUrl?: string;
}

const MANIFEST = rawManifest as Record<string, ImageManifestEntry>;

const DEFAULT_ENTRY: ImageManifestEntry = {
  card: null,
  thumb: null,
  focalPoint: 'center 20%',
  source: 'placeholder',
  credit: 'Initials placeholder',
};

export function getHeroImage(heroId: string, fallbackUrl?: string): ImageManifestEntry {
  const entry = MANIFEST[heroId];
  if (entry) return entry;
  if (fallbackUrl) {
    return {
      card: fallbackUrl,
      thumb: fallbackUrl,
      focalPoint: 'center 20%',
      source: 'anilist',
      credit: 'Cached source',
    };
  }
  return DEFAULT_ENTRY;
}

export function getHeroInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function getManifestSummary(): Record<ImageSourceKind, number> {
  const counts: Record<ImageSourceKind, number> = {
    local: 0,
    comicvine: 0,
    pokeapi: 0,
    anilist: 0,
    placeholder: 0,
  };
  for (const entry of Object.values(MANIFEST)) {
    counts[entry.source] = (counts[entry.source] ?? 0) + 1;
  }
  return counts;
}

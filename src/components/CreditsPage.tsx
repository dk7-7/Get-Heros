import { ExternalLink, Image as ImageIcon } from 'lucide-react';
import { getManifestSummary } from '../../shared/image-manifest';
import { CORE_HEROES } from '../../shared/data/core-heroes';

export function CreditsPage() {
  const counts = getManifestSummary();
  const totalCards =
    counts.local + counts.comicvine + counts.pokeapi + counts.anilist + counts.placeholder;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="arcade-panel space-y-6 rounded-[16px] p-6">
        <div className="flex items-center gap-3">
          <div className="arcade-chip flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px]">
            <ImageIcon className="h-5 w-5 text-[var(--text)]" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-[28px] leading-none text-[var(--text)] sm:text-[40px]">
              IMAGE &amp; DATA CREDITS
            </h1>
            <p className="mt-1 text-[14px] text-[var(--muted)] tabular-nums">
              {totalCards} cards resolved from shared/data/image-manifest.json
            </p>
          </div>
        </div>

        <p className="text-[14px] leading-relaxed text-[var(--muted)]">
          Artwork is resolved in priority order from one central manifest (
          <code className="rounded bg-[var(--surface-deep)] px-1 text-[var(--text)]">shared/data/image-manifest.json</code>): Local portraits in{' '}
          <code className="rounded bg-[var(--surface-deep)] px-1 text-[var(--text)]">public/heroes/</code>, optional Comic Vine lookups,
          remote HTTPS URLs from PokéAPI and AniList, and finally original geometric SVG card-back
          placeholders whenever no portrait URL is configured or a remote image fails to load.
        </p>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {[
            { label: 'Local portrait', count: counts.local, note: 'public/heroes/' },
            { label: 'Comic Vine', count: counts.comicvine, note: 'Optional API' },
            { label: 'PokéAPI', count: counts.pokeapi, note: 'Remote HTTPS' },
            { label: 'AniList', count: counts.anilist, note: 'Remote HTTPS' },
            { label: 'Card-Back SVG', count: counts.placeholder, note: 'Placeholder' },
          ].map((item) => (
            <div
              key={item.label}
              className="arcade-panel-deep rounded-[12px] p-4 text-center"
            >
              <div className="font-display text-[40px] leading-none text-[var(--money)] tabular-nums">
                {item.count}
              </div>
              <div className="mt-1 text-[12px] font-bold uppercase tracking-wide text-[var(--text)]">
                {item.label}
              </div>
              <div className="text-[12px] text-[var(--muted)]">{item.note}</div>
            </div>
          ))}
        </div>

        <div className="arcade-panel-deep space-y-4 rounded-[12px] p-5 text-[14px]">
          <div>
            <h2 className="font-display text-[20px] text-[var(--text)]">
              1. Local portrait Assets ({counts.local})
            </h2>
            <p className="mt-1 text-[var(--muted)]">
              Local portrait files placed in <code className="rounded bg-[var(--surface)] px-1 text-[var(--text)]">public/heroes/&lt;heroId&gt;.webp</code> (and
              optional <code className="rounded bg-[var(--surface)] px-1 text-[var(--text)]">-thumb.webp</code>) take highest priority and are served directly by
              this app.
            </p>
          </div>

          <div>
            <h2 className="font-display flex items-center gap-2 text-[20px] text-[var(--text)]">
              <span>2. Comic Vine API ({counts.comicvine})</span>
              <a
                href="https://comicvine.gamespot.com/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit Comic Vine"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </h2>
            <p className="text-[var(--muted)]">
              Optional non-commercial builds using a local <code className="rounded bg-[var(--surface)] px-1 text-[var(--text)]">.env</code> key via{' '}
              <code className="rounded bg-[var(--surface)] px-1 text-[var(--text)]">npm run fetch:comicvine</code>. Attribution required by Comic Vine terms.
            </p>
          </div>

          <div>
            <h2 className="font-display flex items-center gap-2 text-[20px] text-[var(--text)]">
              <span>3. PokéAPI ({counts.pokeapi})</span>
              <a
                href="https://pokeapi.co/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit PokéAPI"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </h2>
            <p className="text-[var(--muted)]">
              Official Kanto (#001–#151) artwork sprites loaded directly from remote HTTPS PokéAPI
              / GitHub raw URLs (not bundled locally in this repository).
            </p>
          </div>

          <div>
            <h2 className="font-display flex items-center gap-2 text-[20px] text-[var(--text)]">
              <span>4. AniList GraphQL API ({counts.anilist})</span>
              <a
                href="https://anilist.co/"
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Visit AniList"
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[8px] text-[var(--muted)] hover:text-[var(--text)]"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            </h2>
            <p className="text-[var(--muted)]">
              Dragon Ball and Naruto character portraits loaded directly from remote HTTPS AniList CDN URLs (not
              bundled locally in this repository).
            </p>
          </div>

          <div>
            <h2 className="font-display text-[20px] text-[var(--text)]">
              5. Original SVG Card-Back Placeholders ({counts.placeholder})
            </h2>
            <p className="mt-1 text-[var(--muted)]">
              Cards without a local WebP or remote portrait URL — or when a remote image fails to
              load — display an original geometric SVG card-back emblem (no emojis, no initials).
              Original core heroes in this repository:{' '}
              <span className="text-[var(--text)]">{CORE_HEROES.map((h) => h.name).join(', ')}</span>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

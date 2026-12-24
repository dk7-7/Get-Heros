/**
 * Generates docs/contact-sheet.html so you can visually verify every hero's
 * picture matches the right character and focal point.
 *
 * Run with: npm run images:contact-sheet
 */
import fs from 'node:fs';
import path from 'node:path';
import { HEROES as allHeroes } from '../shared/catalog';
import type { Hero } from '../shared/types';
import type { ImageManifestEntry } from './build-image-manifest';

const ROOT = process.cwd();
const DATA_DIR = path.join(ROOT, 'shared/data');
const OUT_HTML = path.join(ROOT, 'docs/contact-sheet.html');

function loadJson<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const manifest = loadJson<Record<string, ImageManifestEntry>>(path.join(DATA_DIR, 'image-manifest.json'), {});

const cardsHtml = allHeroes
  .map((h) => {
    const entry = manifest[h.id];
    const src = entry?.card ? (entry.card.startsWith('/') ? `../public${entry.card}` : entry.card) : null;
    const source = entry?.source ?? 'placeholder';
    const focal = entry?.focalPoint ?? 'center 20%';
    return `
      <div class="card">
        <div class="art" style="background: linear-gradient(135deg, ${h.accentSecondary}, ${h.accent}44);">
          ${
            src
              ? `<img src="${src}" alt="${h.name}" loading="lazy" style="object-position:${focal};object-fit:${h.universe === 'pokemon' ? 'contain' : 'cover'};" />`
              : `<span class="initials">${getInitials(h.name)}</span>`
          }
        </div>
        <div class="meta">
          <strong>${h.name}</strong>
          <span>${h.id} · ${h.universe}</span>
          <span class="src src-${source}">${source}</span>
        </div>
      </div>
    `;
  })
  .join('');

const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Hero Drafts — Image Contact Sheet</title>
  <style>
    body { margin: 0; padding: 24px; background: #070506; color: #f8fafc; font-family: system-ui, sans-serif; }
    h1 { margin: 0 0 6px; font-size: 24px; }
    p { margin: 0 0 20px; color: #94a3b8; font-size: 14px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
    .card { background: #120c0e; border: 1px solid rgba(239,68,68,0.28); border-radius: 12px; overflow: hidden; }
    .art { height: 140px; display: flex; align-items: center; justify-content: center; overflow: hidden; }
    .art img { width: 100%; height: 100%; }
    .initials { font-size: 36px; font-weight: 800; color: #fff; opacity: 0.9; letter-spacing: 0.04em; }
    .meta { padding: 8px; display: flex; flex-direction: column; gap: 2px; font-size: 11px; color: #cbd5e1; }
    .meta strong { font-size: 13px; color: #fff; }
    .src { display: inline-block; width: fit-content; margin-top: 4px; padding: 2px 6px; border-radius: 999px; font-weight: 700; text-transform: uppercase; font-size: 9px; background: #334155; }
    .src-local { background: #16a34a; color: #fff; }
    .src-comicvine { background: #dc2626; color: #fff; }
    .src-pokeapi { background: #2563eb; color: #fff; }
    .src-anilist { background: #7e22ce; color: #fff; }
  </style>
</head>
<body>
  <h1>Hero Drafts — Image Contact Sheet (${allHeroes.length} heroes)</h1>
  <p>Generated from shared/data/image-manifest.json. Verify every portrait matches the exact character ID.</p>
  <div class="grid">${cardsHtml}</div>
</body>
</html>`;

fs.mkdirSync(path.dirname(OUT_HTML), { recursive: true });
fs.writeFileSync(OUT_HTML, html);
console.log(`Generated contact sheet at ${OUT_HTML}`);

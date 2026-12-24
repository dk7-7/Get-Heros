# Hero Drafts v2 — UI Summary

> **Theme:** Red & Black Obsidian **Liquid Glass** console card game UI (`c:\marvel`)  
> **Stack:** React 18 · TypeScript · Vite 6 · Tailwind CSS v4 · `lucide-react` · Web Audio API

---

## 1. Visual Theme — Red & Black Liquid Glass

- **Arena Canvas:** Deep obsidian black (`#050507`) with two slow, GPU-composited ambient light orbs (`transform` and `opacity` only) that dynamically shift color to match the active **collection / hero on the block**.
- **Glass Surfaces:** Smoked obsidian glass (`rgba(14, 9, 11, 0.72)` / elevated `rgba(20, 11, 14, 0.84)`), razor-thin crimson borders (`rgba(239, 68, 68, 0.22)`), white specular top-edge highlight, `backdrop-filter: blur(16–20px) saturate(150–165%)`.
- **Typography:**
  - **Display:** `Bebas Neue` — headings, hero names, bids, timers, ratings
  - **Body / UI:** `Plus Jakarta Sans` — labels, buttons, feed, standings
  - **Tabular numerals** enforced on timers, bids, budgets, power badges, and stat bars.
- **Icons:** Consistent `lucide-react` icon set throughout all UI chrome (no emojis used as UI icons or missing-art fallbacks).
- **Accessibility & Performance:**
  - WCAG AA contrast across text and controls
  - `@supports not (backdrop-filter: blur(1px))` fallback surface
  - `prefers-reduced-transparency: reduce` and `prefers-reduced-motion: reduce` support
  - In-app **Low Effects (60fps)** toggle persisted in `localStorage`

### Core CSS Tokens (`src/index.css`)

| Token | Value | Purpose |
| :--- | :--- | :--- |
| `--color-arena-bg` | `#050507` | Deep obsidian arena background |
| `--arena-accent` | `#dc2626` *(dynamic)* | Primary ambient orb (tinted per collection/universe) |
| `--arena-accent-2` | `#7f1d1d` *(dynamic)* | Secondary ambient orb |
| `--glass-bg` | `rgba(14, 9, 11, 0.72)` | Standard smoked glass surface |
| `--glass-bg-elevated` | `rgba(20, 11, 14, 0.84)` | Elevated glass console/modal surface |
| `--glass-border` | `rgba(239, 68, 68, 0.22)` | Thin crimson glass edge |
| `--glass-border-strong` | `rgba(248, 113, 113, 0.38)` | Active/focused crimson edge |
| `--glass-specular` | `inset 0 1px 0 rgba(255, 255, 255, 0.16)` | Specular top rim highlight |

---

## 2. Core Reusable UI Components

| Component | File | Purpose |
| :--- | :--- | :--- |
| **`GlassPanel` / `GlassButton`** | `src/components/GlassUI.tsx` | Smoked glass cards and tactile buttons with hover, pressed, disabled, and loading states. |
| **`HeroCard`** | `src/components/HeroCard.tsx` | Full-art card with rarity-specific gradient frames, icon + text universe/rarity badges, 3D pointer/touch tilt + specular glare, holo sheen on high rarities, GPU `scaleX` animated stat bars, `PWR` badge + daily modifier pill (`+2 today` / `-1 today`), and **styled initials placeholder** fallback. |
| **`HeroThumb`** | `src/components/HeroThumb.tsx` | Compact `xs` / `sm` / `md` portrait thumbnail (`object-cover` + manifest `focalPoint`, lazy-load, initials fallback) used in squad slots, results, match list, and Heroedle rows. |
| **`CircularTimer`** | `src/components/CircularTimer.tsx` | SVG countdown ring synced to server clock; turns urgent bright red with pulsing warning icon on the final **5 seconds**. |
| **`AuctionStage`** | `src/components/AuctionStage.tsx` | 3-column desktop arena & fixed bottom thumb-reach mobile bid dock. |
| **`BattleSequence`** | `src/components/BattleSequence.tsx` | 15–18s animated showdown (`Auction complete` → `Squad reveal` → `Featured battles` → `Winner`) with `Skip to results` (`Esc`) and reduced-motion bypass. |
| **`ResultsPage`** | `src/components/ResultsPage.tsx` | Winner banner, top-3 podium (handles 2 players & ties), highlights, full standings, squad picture cards, and expandable match breakdown. |
| **`CreditsPage`** | `src/components/CreditsPage.tsx` | Live manifest counts & attribution links for Local WebP, Comic Vine, PokéAPI, AniList, and Initials Placeholders. |

---

## 3. Screen-by-Screen Layout

- **Top Navbar (`src/App.tsx`):** Single-row sticky glass bar (`HERO DRAFTS` · horizontally scrollable route pills · Coin balance · Profile).
- **Lobby & Collection Setup (`src/components/MultiplayerRooms.tsx`):**
  - Room code + copy invite link (`?room=CODE`), player list (up to 10 with host crown & bot badges).
  - **Collection Tile Grid** showing cover art, card count, and color theme: Pokémon (`151`), Dragon Ball (`60`), Naruto (`60`), Ben 10 (`50`), Marvel (`10`), Star Wars (`8`), Middle-earth (`8`), Invincible (`8`), Anime (`79`), plus `Mixed` custom checkboxes.
  - Selecting a collection dynamically tints the ambient arena lights across Lobby, Auction, and Results.
  - Disables `Start Auction` with exact **maximum slots possible** when `cards < players × slots`.
- **Auction Screen:**
  - **Desktop (`1440×900`):** 3-column Arena — Players left · Large 3D-tilt `HeroCard` + bid/timer console center · Your Squad & Arena Feed right.
  - **Mobile (`390×844`):** Swipeable player rail top · featured card + compact bid/timer · **fixed bottom thumb-reach Bid Dock** (`+$1`, `+$2`, `+$3`, `Skip`, budget, max bid, slots, skips).
  - **Key Moments:** Flip-in reveal + light burst (`< 0.7s`), price pop + leader pulse, `OUTBID` alert with one-tap rebid, final-5s urgent ring + tick sound, `SOLD!` slam stamp + fly-out animation.
- **Battle Animation:** Capped at **4 featured matches** (your matches + title decider) in large rooms, alternating card pulses, luck reveal (`+12`, `+6`), full-viewport impact flash & light shake, persistent `Skip to results` button (`Esc`).
- **Results Page:** Champion banner with best hero's full art, podium, **MVP Hero / Best Bargain / Biggest Spend** cards, tie-aware standings with your row highlighted (`YOU`), picture squad cards, expandable `"power + luck = score"` match list, and `Rematch` / `Watch Replay` / `Back to Rooms`.
- **Side Modes:** `Solo vs Bots`, `Hero Packs`, `Collection & Market`, `Hero Draft` (9-slot), `Duel 1v1`, `Heroedle` (reveals portrait only after correct guess), and `Credits`.

---

## 4. Audio, Haptics & Keyboard Controls

- **Web Audio API (`src/utils/sound.ts`):** Synthesized `reveal`, `bid`, `outbid`, `tick`, `sold`, and `win` sounds with mute toggle, volume slider, haptic vibration switch, and Low Effects toggle saved in `localStorage` (`hero-drafts-prefs-v1`).
- **Keyboard Shortcuts:**
  - `1` / `2` / `3` — Bid `+$1` / `+$2` / `+$3`
  - `S` — Skip current lot
  - `M` — Mute / Unmute audio
  - `Esc` — Skip battle animation straight to Results

---

## 5. Screenshots

### Auction Stage
| Desktop (`1440×900`) | Mobile (`390×844`) |
| :--- | :--- |
| ![Auction Desktop](./docs/screenshots/review-auction-1440.png) | ![Auction Mobile](./docs/screenshots/review-auction-390.png) |

### Lobby Collection Tiles
![Lobby Collection Tiles](./docs/screenshots/review-lobby-collections-1440.png)

### Battle Animation & Results
| Desktop (`1440×900`) | Mobile (`390×844`) |
| :--- | :--- |
| ![Battle Desktop](./docs/screenshots/review-battle-1440.png) | ![Battle Mobile](./docs/screenshots/review-battle-390.png) |
| ![Results Desktop](./docs/screenshots/review-results-1440.png) | ![Results Mobile](./docs/screenshots/review-results-390.png) |

### Collection & Image Credits
| Collection (Initials Placeholders) | Image & Data Credits |
| :--- | :--- |
| ![Collection](./docs/screenshots/review-collection-1440.png) | ![Credits](./docs/screenshots/review-credits-1440.png) |

# Hero Drafts v2 — Detailed App Description, Architecture & Verification Report

> **Hero Drafts** (`c:\marvel`) is a real-time multiplayer superhero auction and card game for **2–10 players**, styled in **dark midnight-aurora Liquid Glass UI**, powered by an authoritative **Node + TypeScript + Socket.IO** server, and featuring **285 heroes** across **Marvel, Star Wars, Middle-earth, Invincible, Pokémon (151), and Anime (100)**.

---

## 1. Architecture & File Layout

```text
c:\marvel\
├── shared/
│   ├── types.ts                      # Shared TypeScript contracts (client & server)
│   ├── rules.ts                      # Deterministic auction rules, daily power, battle engine
│   └── data/
│       ├── core-heroes.ts            # Original 34 heroes (used by Packs, Draft, Duel, Heroedle, Collection)
│       ├── anime-stats.ts            # Editable stats & curated AniList IDs (100 characters)
│       ├── pokemon.json              # Cached first 151 Pokémon from PokéAPI
│       └── anime.json                # Cached 100 Anime characters (98 with AniList portraits)
├── server/
│   ├── index.ts                      # Express + Socket.IO server (serves dist/ + /api/health)
│   ├── rooms.ts                      # Authoritative room lifecycle, timers, skips, reconnects
│   └── bots.ts                       # Server-side AI bidding & skip logic
├── scripts/
│   └── fetch-heroes.ts               # Rate-limited, retry-safe build-time data fetcher
├── tests/
│   └── rules.test.ts                 # Vitest unit tests (14 assertions)
├── src/
│   ├── index.css                     # Dark aurora Liquid Glass tokens, fallbacks & keyframes
│   ├── App.tsx                       # Routing, Liquid Glass navbar, localStorage state, credits
│   ├── data/heroes.ts                # Core 34 hero re-exports + universe/rarity metadata
│   └── components/
│       ├── GlassUI.tsx               # Reusable GlassPanel & GlassButton components
│       ├── HeroCard.tsx              # Pictured hero card with lazy load, fallback & daily power badge
│       ├── CircularTimer.tsx         # SVG circular countdown synced to server clock
│       ├── MultiplayerRooms.tsx      # Create/join lobby, host settings, 10-player rail, live auction
│       ├── LandingPage.tsx           # Restyled landing page with demo clip & mode cards
│       ├── AuctionGame.tsx           # Quick Solo vs Bots local auction
│       ├── PacksAndCollection.tsx    # 5-card Hero Packs + Collection & Market (core 34 heroes)
│       ├── HeroDraftMode.tsx         # 9-slot Hero Draft (core 34 heroes)
│       └── HeroedleAndDuel.tsx       # Heroedle & Duel 1v1 (core 34 heroes)
└── docs/screenshots/                 # Playwright-captured screenshots (v1 + v2)
```

---

## 2. Phase 1: Real-Time Multiplayer Rooms (2–10 Players)

### Socket.IO Event Contract
- **Client → Server:**
  - `room:create` `{ nickname, settings }` → returns `{ ok, session, snapshot }`
  - `room:join` `{ code, nickname }` → rejects `INVALID_CODE`, `ALREADY_STARTED`, `ROOM_FULL`, `NICKNAME_TAKEN`
  - `room:rejoin` `{ code, sessionToken }` → reconnect within **60s** grace window
  - `room:update-settings` `Partial<RoomSettings>` (host only, lobby only)
  - `room:toggle-ready`, `room:add-bot`, `room:remove-bot`, `room:start`
  - `auction:bid` `{ amount }`, `auction:skip`, `room:leave`
- **Server → Client:**
  - `room:state` (`RoomSnapshot`), `auction:tick` (`{ endsAt, serverTime }`)
  - `auction:sold`, `auction:unsold`, `game:battle-results`, `room:closed`

### Host Settings (validated server-side, locked on start)
- **Max Players:** `2–10`
- **Hero Slots / Player:** `2–10` (default `5`)
- **Skips / Player:** `1–10` (default `3`)
- **Bid Timer:** `10–60s` (default `20s`)
- **Universes:** Any non-empty mix of `marvel`, `star-wars`, `middle-earth`, `invincible`, `pokemon`, `anime`
- **Budget:** `slots × $4`

### Authoritative Auction Rules (`shared/rules.ts`)
- **One hero per lot**, no duplicates in a room. Unsold heroes are permanently discarded.
- **Deck check:** Blocks `room:start` if selected universes have fewer heroes than `players × slots`.
- **Bids:** `+$1`, `+$2`, or `+$3`. Any valid bid with `< 5s` left resets timer to `5s`.
- **Max Bid:** `budget - (emptySlots - 1)` so every remaining slot can still be filled.
- **Skips:** Explicit skip or timer expiry without ever bidding on a lot costs `1` skip. Being outbid and stopping costs nothing.
- **Forced Assignment:** If a lot gets `0` bids and one or more eligible players have `0` skips left, the hero is assigned to one (random if multiple) for **`$1`**. Otherwise it goes unsold.
- **Early Close:** Closes immediately once all eligible players except the leader have skipped (or all skipped with no bids).
- **Simultaneous Bids:** First bid processed by the server wins; stale bids are rejected.
- **Battle & Coin Payouts:** Round-robin battle using `dailyPower` + random luck (`-10..+17`). Coins: **1st `150` · 2nd `90` · 3rd `50` · others `20`**.

---

## 3. Phase 2: Heroes, Pictures & Daily Power Level

### Cached Hero Pool (`285` Total)
- **Original 34 Core Heroes** (`shared/data/core-heroes.ts`): Marvel (10), Star Wars (8), Middle-earth (8), Invincible (8). Used exclusively by **Packs, Collection, Hero Draft, Duel 1v1, and Heroedle**.
- **Pokémon (151)** (`shared/data/pokemon.json`): Fetched once from PokéAPI (`pokeapi.co`) with official artwork sprites.
- **Anime (100, 98 with images)** (`shared/data/anime.json`): Curated AniList character IDs (`anilist.co`), editable stats in `shared/data/anime-stats.ts`.

### Pokémon Base Stat Mapping Formula (0–100)
```text
scale(v) = clamp(round((v / 160) * 100), 15, 100)

INT = scale(0.60 * spAtk + 0.40 * spDef)
STR = scale(attack)
SPD = scale(speed)
DUR = scale(0.55 * hp + 0.45 * defense)
PWR = scale(spAtk)
CMB = scale(0.45 * attack + 0.30 * defense + 0.25 * speed)
```

### Daily Power Level
- `dailyModifier = (fnv1aHash(heroId + ":" + utcDate) % 11) - 5` → range **`-5` to `+5`**
- `dailyPower = clamp(basePower + dailyModifier, 0, 100)`
- Locked to the room's UTC date at game start; displayed on every auction card (`+3 today`, `-2 today`, etc.) and drives both suggested price and battle score.

### Image Credits & Placeholder List
- **Pokémon (151):** Official artwork sprites from **PokéAPI** (`https://pokeapi.co`), cached at build time.
- **Anime (98/100):** Character portraits from **AniList GraphQL API** (`https://anilist.co`), cached at build time. *(2 characters without returned images fall back to stylized emoji placeholders.)*
- **Original 34 Heroes (placeholders — no permissive open-license portrait source):**
  Hulk, Iron Man, Thor, Spider-Man, Thanos, Doctor Strange, Black Widow, Scarlet Witch, Captain America, Loki, Darth Vader, Yoda, Luke Skywalker, Boba Fett, Ahsoka Tano, Emperor Palpatine, The Mandalorian, Obi-Wan Kenobi, Gandalf the White, Sauron, Aragorn, Legolas, Balrog, Galadriel, Gimli, Witch-king, Invincible, Omni-Man, Atom Eve, Battle Beast, Thragg, Allen the Alien, Rex Splode, Robot.

---

## 4. Phase 3: Liquid Glass UI

- **Palette:** Dark midnight-aurora canvas (`#0b1120`) with subtle cyan, violet, and amber ambient radial lights.
- **Components:** `GlassPanel` (translucent surface with `backdrop-filter: blur(18px) saturate(150%)`, specular top-edge highlight, soft depth), `GlassButton`, `HeroCard` (lazy-loaded portrait + fallback + daily power badge), `CircularTimer` (SVG ring shifting cyan → amber → rose at `≤ 5s`).
- **Accessibility & Fallbacks:** `@supports not (backdrop-filter: blur(1px))` fallback surface, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-reduced-motion: reduce)`, WCAG AA contrast, and mobile-first `390px` layout with scrollable 10-player rail.

---

## 5. Verification Results

### Unit Tests (`npm test` — Vitest)
- **Result:** `14/14` passed in `244ms` (`tests/rules.test.ts`).
- Covers: `calculateInitialBudget`, `calculateMaxBid`, `validateBid` (`+$1/+2/+3`, stale bids, max bid), `computeUpdatedEndsAt` (`5s` reset), `getTimerExpirySkipCharges`, `pickForcedAssignmentTarget`, `shouldCloseLotEarly`, `getDailyModifier` / `getDailyPower`, `sanitizeRoomSettings`, `sanitizeNickname`, and `coinRewardForRank`.

### Multi-Context Playwright E2E (Chromium `159.0.8154.113`)
- Tested against the live Express + Socket.IO server (`http://127.0.0.1:3001/`):
  - ✅ `/api/health`: `{ core: 34, pokemon: 151, anime: 100, total: 285 }`
  - ✅ Landing Liquid Glass desktop render (`mp-01-landing-glass.png`)
  - ✅ Invalid room code rejected cleanly
  - ✅ Host created room + 2-player join by code (`mp-02-lobby.png`)
  - ✅ Reconnect via `sessionStorage` token after full page reload
  - ✅ Simultaneous `+$1` bids from 2 browser contexts resolved authoritatively (`mp-03-auction-live.png`)
  - ✅ 10-player room (host + 9 bots) on `390×844` mobile with **`horizontalOverflow: false`** (`mp-04-mobile-10player.png`)
  - ✅ `0` uncaught `pageErrors`

![Landing Page Liquid Glass](./docs/screenshots/mp-01-landing-glass.png)
![Multiplayer Lobby](./docs/screenshots/mp-02-lobby.png)
![Live Multiplayer Auction](./docs/screenshots/mp-03-auction-live.png)
![10-Player Mobile Auction](./docs/screenshots/mp-04-mobile-10player.png)

### Items Not Verified Live
- Full natural 60-second reconnect expiry timeout was verified by unit logic in `rooms.ts` rather than sleeping 60s in Playwright.
- External image CDNs (PokéAPI / AniList) load lazily in live browsers; offline environments fall back gracefully to emoji placeholders.

---

## 6. Run & Deploy Instructions

### Local Development
```powershell
npm install

# Terminal 1: Socket.IO authoritative server (port 3001)
npm run dev:server

# Terminal 2: Vite client dev server (proxies /socket.io and /api to 3001)
npm run dev
```

### Refresh Cached Pokémon & Anime Data
```powershell
npm run fetch:heroes
```

### Run Tests & Build Production Bundle
```powershell
npm test
npm run build
```

### Production / Single-Port Deploy (e.g. Render, Railway, Fly.io)
```powershell
# Build step
npm install && npm run build

# Start step (serves dist/ + Socket.IO + /api/health on $PORT, default 3001)
npm start
```
- **Environment variables:** `PORT` (optional, defaults to `3001`).
- **Health check endpoint:** `GET /api/health`.
- Note: Rooms are stored in-memory; for horizontal scaling, attach a Redis Socket.IO adapter and shared room store.

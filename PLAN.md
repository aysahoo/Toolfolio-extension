# Toolfolio Daily — Chrome Extension Implementation Plan

> A Chrome extension that delivers a daily curated report of tools, powered by the Toolfolio platform.
> Inspired by [Designer Daily Report](https://designerdailyreport.com/).

---

## Table of Contents

- [Concept](#concept)
- [Architecture](#architecture)
- [Auth — Clerk Sync Host](#auth--clerk-sync-host)
- [Tech Stack](#tech-stack)
- [Extension Structure](#extension-structure)
- [Extension Pages](#extension-pages)
- [Toolfolio Backend — New API Routes](#toolfolio-backend--new-api-routes)
- [Toolfolio Backend — New DB Table](#toolfolio-backend--new-db-table)
- [Toolfolio Backend — Trigger.dev Cron](#toolfolio-backend--triggerdev-cron)
- [Daily Report Sections](#daily-report-sections)
- [User Flow](#user-flow)
- [Personalization](#personalization)
- [Monetization Hooks](#monetization-hooks)
- [Chrome Web Store](#chrome-web-store)
- [Development Phases](#development-phases)

---

## Concept

The extension runs a **self-contained site inside the Chrome extension** (`chrome-extension://xyz/index.html`).
It is NOT a simple tab opener or new-tab override — it has its own onboarding, daily report view, settings, and archive pages bundled inside the extension.

All content is fetched from **Toolfolio's existing Next.js API** — the extension is a client, Toolfolio is the server.

A **web mirror** at `toolfolio.co/daily/[date]` serves the same content for sharing, SEO, and non-extension users.

---

## Architecture

```
┌──────────────────────────────────────────────────────────┐
│              CHROME EXTENSION (Manifest V3)               │
│              chrome-extension://xyz/index.html            │
│                                                           │
│  Built with: React + Vite + Tailwind (bundled in ext)     │
│                                                           │
│  Pages (all local HTML, data fetched from API):           │
│  ├── Onboarding  → name, pick favorite categories         │
│  ├── Daily Report → today's curated tools                 │
│  ├── Archive     → browse past daily reports              │
│  └── Settings    → preferences, login status, logout      │
│                                                           │
│  No popup — clicking the extension icon opens the         │
│  daily report tab directly via chrome.action.onClicked    │
│                                                           │
│  Background Service Worker:                               │
│  └── chrome.alarms → opens daily report tab at midnight   │
│                                                           │
│  Auth: Clerk Sync Host (shares session with toolfolio.co) │
└────────────────────┬─────────────────────────────────────┘
                     │
                     │  fetch() with Clerk session token
                     ▼
┌──────────────────────────────────────────────────────────┐
│               TOOLFOLIO NEXT.JS APP                       │
│                                                           │
│  New API Routes:                                          │
│  ├── /api/extension/daily-report       → today's data     │
│  ├── /api/extension/daily-report/[date]→ archive data     │
│  ├── /api/extension/onboard           → save user prefs   │
│  └── /api/extension/preferences       → get/update prefs  │
│                                                           │
│  New Web Route:                                           │
│  └── /daily/[date]  → shareable web version (SEO)         │
│                                                           │
│  Cron (Trigger.dev):                                      │
│  └── generate-daily-report → runs at 00:00 UTC daily      │
│      picks tools, writes snapshot to dailyReports table    │
│                                                           │
│  Existing Infra Used:                                     │
│  ├── Neon Postgres + Drizzle ORM (tools, categories)      │
│  ├── Tinybird (trending/analytics data)                   │
│  ├── Sanity CMS (articles/blog content)                   │
│  ├── Clerk (auth)                                         │
│  └── Resend (optional email digest)                       │
└──────────────────────────────────────────────────────────┘
```

---

## Auth — Clerk Sync Host

Clerk has a first-class **Sync Host** feature that shares auth sessions between a web app and a Chrome extension. The user logs in once on toolfolio.co, and the extension automatically picks up the session.

### How it works

1. User signs into `toolfolio.co` → Clerk sets session cookie on the Clerk Frontend API domain
2. Extension's `<ClerkProvider>` has `syncHost` pointed to the same Clerk Frontend API domain
3. Extension reads the existing session — **no second login required**
4. All auth methods work via sync: OAuth (Google), email/password, magic links, etc.

### Setup required

| Step | What | Where |
|------|------|-------|
| 1 | Add `syncHost` prop to `<ClerkProvider>` | Extension `src/` |
| 2 | Add `host_permissions` for Clerk Frontend API URL | `manifest.json` |
| 3 | Add `chrome-extension://<EXTENSION_ID>` to Clerk `allowed_origins` | One-time curl to Clerk API |
| 4 | Set `permissions: ["cookies", "storage"]` in manifest | `manifest.json` |

### Extension ClerkProvider setup

```tsx
import { ClerkProvider } from '@clerk/chrome-extension'

const PUBLISHABLE_KEY = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY
const SYNC_HOST = import.meta.env.VITE_CLERK_SYNC_HOST

<ClerkProvider
  publishableKey={PUBLISHABLE_KEY}
  syncHost={SYNC_HOST}
  afterSignOutUrl="/"
>
  <App />
</ClerkProvider>
```

### Registering the extension with Clerk

```bash
curl -X PATCH https://api.clerk.com/v1/instance \
  -H "Authorization: Bearer YOUR_CLERK_SECRET_KEY" \
  -H "Content-type: application/json" \
  -d '{"allowed_origins": ["chrome-extension://YOUR_EXTENSION_ID"]}'
```

### Auth flow for API calls

```
Extension page loads
  → Clerk session available via syncHost
  → getToken() returns a valid JWT
  → fetch("https://toolfolio.co/api/extension/daily-report", {
      headers: { Authorization: `Bearer ${token}` }
    })
  → Toolfolio API verifies JWT with Clerk middleware
  → Returns personalized data
```

### Caveats

- OAuth/social login can only happen on the **web app** (not inside popup/side panel) — this is fine since users sign up on toolfolio.co first
- Side panels require close/reopen to pick up new auth state (not an issue for our tab-based approach)
- Bot protection must be disabled in Clerk Dashboard for the extension

---

## Tech Stack

> All versions verified as of **March 2026**. No frameworks — vanilla React + Vite + Chrome APIs.

| Component | Technology | Version | New/Existing |
|-----------|-----------|---------|--------------|
| **Bundler** | [Vite](https://vite.dev/) | `8.0` (Rolldown-powered, 10-30x faster builds) | 🆕 |
| **UI** | React | `19.2.x` (latest stable) | 🆕 |
| **Styling** | Tailwind CSS | `4.2.x` (CSS-first config via `@theme`) | 🆕 (matches Toolfolio) |
| **Auth** | `@clerk/chrome-extension` | `3.1.x` (Core 2, Sync Host) | 🆕 |
| **Routing** | React Router | `7.13.x` (stable middleware, type safety) | 🆕 |
| **Storage** | `chrome.storage` API (native) | — | 🆕 |
| **Background tasks** | Manifest V3 service worker + `chrome.alarms` | — | 🆕 |
| **Manifest** | Hand-written `manifest.json` (V3) | — | 🆕 |
| **Package manager** | Bun | latest (consistent with Toolfolio) | 🆕 |
| **API server** | Next.js | `16.x` (existing Toolfolio app) | ✅ Existing |
| **Database** | Neon Postgres + Drizzle ORM | `0.45.x` | ✅ Existing |
| **Analytics data** | Tinybird | — | ✅ Existing |
| **CMS content** | Sanity | — | ✅ Existing |
| **Auth provider** | Clerk (`@clerk/nextjs`) | `6.37.x` | ✅ Existing |
| **Cron/background jobs** | Trigger.dev | `4.4.3` (latest, input streams, error tracking) | ✅ Existing |
| **Email digest** | Resend | `6.9.x` (optional) | ✅ Existing |
| **Type validation** | Zod | `4.3.x` | ✅ Existing |

### Key Version Notes

- **Vite `8.0`** — Ships Rolldown as single unified Rust-based bundler, replacing esbuild + Rollup. 10-30x faster builds, built-in `tsconfig` paths support, CSS minification via lightningcss. Released March 2026.
- **React `19.2`** — Latest stable. Includes React Compiler v1.0, Server Components (used on Toolfolio side).
- **Tailwind CSS `4.2`** — Major v4 rewrite: CSS-first configuration via `@theme` directives in CSS (no more `tailwind.config.js`), Oxide engine, dynamic spacing, P3 colors.
- **React Router `7.13`** — Stable middleware API, type-safe route params via typegen.
- **`@clerk/chrome-extension` `3.1`** — Core 2 SDK, Sync Host for web↔extension session sharing, `createClerkClient()` for background service workers. Works with any bundler — no Plasmo dependency.
- **Trigger.dev `4.4.3`** — Latest with input streams, OTEL metrics, error fingerprinting, Supabase env sync.

### Why Vanilla (No Plasmo)?

Our extension is simple: a few full-page tabs, a popup, and a background worker that opens a tab daily. We don't need a framework for this.

| What we need | How we do it |
|---|---|
| Manifest V3 | Hand-write `manifest.json` (~25 lines, write once) |
| Bundling | Vite 8 multi-page build (fastest bundler in 2026, Rolldown) |
| Hot reload | Vite HMR (built-in) |
| React + Tailwind | Standard Vite React template |
| Env variables | Vite `.env` files (`VITE_*` prefix) |
| Extension storage | Native `chrome.storage` API (simple enough, ~10 lines wrapper) |
| Background worker | Plain TypeScript compiled by Vite |

**Benefits over Plasmo:**
- **Vite 8 + Rolldown** — fastest bundler available, not Parcel
- **Zero framework lock-in** — just React + Chrome APIs
- **Bun-native** — no friction (Plasmo strongly recommends pnpm)
- **Full control** — over manifest, build output, dev server
- **Smaller bundle** — no Plasmo runtime overhead
- **Stable** — Vite 8.0 is a proper release, Plasmo is still v0.90 alpha

---

## Extension Structure

> Standard Vite multi-page app. Each HTML file is a separate entry point.
> Background service worker is built separately via Vite config.

```
Toolfolio-extension/
├── .env.development          # VITE_CLERK_PUBLISHABLE_KEY, VITE_CLERK_SYNC_HOST=http://localhost
│                             # VITE_API_URL=http://localhost:3000
├── .env.production           # VITE_CLERK_SYNC_HOST=https://clerk.toolfolio.co
│                             # VITE_API_URL=https://toolfolio.co
├── manifest.json             # Chrome extension manifest V3 (hand-written, ~25 lines)
├── package.json
├── vite.config.ts            # Multi-page build + background worker entry
├── tsconfig.json
│
├── public/
│   ├── icons/
│   │   ├── icon16.png
│   │   ├── icon48.png
│   │   └── icon128.png
├── pages/                    # Full-page tab HTML entry points
│   ├── daily.html
│   ├── onboarding.html
│   ├── archive.html
│   └── settings.html
│
├── src/
│   ├── globals.css            # Tailwind v4 entry: @import "tailwindcss"; @theme { ... }
│   │
│   ├── background.ts          # Service worker: chrome.alarms, daily tab opener,
│   │                          # createClerkClient() for token refresh,
│   │                          # chrome.action.onClicked → opens daily report tab
│   │
│   ├── tabs/                  # Full-page tab React entry points
│   │   ├── daily/main.tsx     # Daily report page (main experience)
│   │   ├── onboarding/main.tsx# First-run: name, categories, connect Toolfolio
│   │   ├── archive/main.tsx   # Browse past reports by date
│   │   └── settings/main.tsx  # Preferences, account, login status
│   │
│   ├── components/            # Shared UI components
│   │   ├── tool-card.tsx
│   │   ├── section-header.tsx
│   │   ├── category-badge.tsx
│   │   ├── deal-banner.tsx
│   │   ├── skeleton.tsx
│   │   └── layout.tsx
│   │
│   ├── api/                   # Fetch wrappers for Toolfolio API
│   │   ├── client.ts          # Base fetch with Clerk token injection via getToken()
│   │   ├── daily-report.ts    # getDailyReport(), getArchive(date)
│   │   └── preferences.ts    # getPreferences(), updatePreferences()
│   │
│   ├── hooks/
│   │   ├── use-daily-report.ts
│   │   ├── use-preferences.ts
│   │   └── use-cached-report.ts  # chrome.storage hook for offline cache
│   │
│   └── lib/
│       ├── storage.ts         # Thin wrapper around chrome.storage.local
│       ├── constants.ts       # API base URL, section types, categories
│       └── types.ts           # TypeScript types for report data
│
└── README.md
```

### manifest.json

```json
{
  "manifest_version": 3,
  "name": "Toolfolio Daily",
  "version": "1.0.0",
  "description": "Your daily curated report of the best tools.",
  "icons": {
    "16": "icons/icon16.png",
    "48": "icons/icon48.png",
    "128": "icons/icon128.png"
  },
  "action": {
    "default_popup": "popup.html",
    "default_icon": "icons/icon48.png"
  },
  "background": {
    "service_worker": "background.js",
    "type": "module"
  },
  "permissions": ["cookies", "storage", "alarms"],
  "host_permissions": [
    "https://toolfolio.co/*",
    "https://clerk.toolfolio.co/*"
  ],
  "key": "YOUR_CRX_PUBLIC_KEY"
}
```

### vite.config.ts (multi-page + service worker)

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      input: {
        popup: 'public/popup.html',
        daily: 'pages/daily.html',
        onboarding: 'pages/onboarding.html',
        archive: 'pages/archive.html',
        settings: 'pages/settings.html',
        background: 'src/background.ts',
      },
      output: {
        entryFileNames: '[name].js',
      },
    },
    outDir: 'dist',
  },
})
```

### Development workflow

```bash
bun run dev        # Vite dev server with HMR
bun run build      # Production build → dist/
# Load dist/ as "unpacked extension" in chrome://extensions
```

---

## Extension Pages

### 1. Onboarding (`tabs/onboarding.tsx`)

Shown on first install. Runs at `chrome-extension://id/tabs/onboarding.html`.

**Steps:**
1. "Welcome to Toolfolio Daily" — enter your name
2. Pick favorite categories (from Toolfolio's existing category list)
3. Choose notification time preference
4. "Connect your Toolfolio account" — link to toolfolio.co sign-in (Clerk Sync Host auto-syncs)
5. Done → redirect to first daily report

**Data saved to:** `chrome.storage.sync` (syncs across devices) + `/api/extension/onboard` if authenticated

### 2. Daily Report (`tabs/daily.tsx`)

The main experience. Opened daily by the background service worker.

**Layout:** Newspaper-style, scrollable sections (like DDR). Sections are described in [Daily Report Sections](#daily-report-sections).

**Data flow:**
1. Page loads → check `chrome.storage.local` for cached report
2. Fetch `/api/extension/daily-report` with today's date
3. Render sections → cache in `chrome.storage.local`
4. If offline → show cached version with "offline" indicator

### 3. Archive (`tabs/archive.tsx`)

Browse past daily reports by date. Calendar or list view.

**Data:** Fetches from `/api/extension/daily-report/[date]`

### 4. Settings (`tabs/settings.tsx`)

- Account status (signed in via Clerk or anonymous)
- Category preferences
- Notification time
- "Open Toolfolio" link
- Extension version info

### 5. Popup (`popup/index.tsx`)

Small popup when clicking the extension icon in toolbar.

**Contains:**
- Today's date + "Daily Report Ready" status
- "Open Today's Report" button
- Quick stats (e.g., "5 new tools today")
- Sign-in status

---

## Toolfolio Backend — New API Routes

All under `/api/extension/` in the existing Next.js app.

### `GET /api/extension/daily-report`

Returns today's curated report.

```ts
// Response shape
{
  date: "2026-03-15",
  sections: {
    toolOfTheDay: Tool,
    newTools: Tool[],
    trending: Tool[],
    dealOfTheDay: Tool | null,
    categorySpotlight: {
      category: string,
      tools: Tool[]
    },
    sponsoredPicks: Tool[],
    collectionOfTheDay: Collection,
    articlePicks: Article[],
  },
  // Personalized sections (if authenticated)
  personalized?: {
    basedOnBookmarks: Tool[],
    basedOnCategories: Tool[],
  }
}
```

### `GET /api/extension/daily-report/[date]`

Returns a past report by date. Same shape as above.

### `POST /api/extension/onboard`

Saves onboarding data (name, category preferences).

```ts
// Request body
{
  name: string,
  favoriteCategories: string[],
  notificationTime: "morning" | "afternoon" | "evening"
}
```

### `GET /api/extension/preferences`

Returns saved preferences for the authenticated user.

### `PATCH /api/extension/preferences`

Updates preferences.

### Auth middleware

All routes use Clerk middleware. Unauthenticated requests get a generic (non-personalized) report.

---

## Toolfolio Backend — New DB Table

### `dailyReports` table

```sql
CREATE TABLE daily_reports (
  id          SERIAL PRIMARY KEY,
  date        DATE NOT NULL UNIQUE,         -- one report per day
  data        JSONB NOT NULL,               -- the full report snapshot
  created_at  TIMESTAMP DEFAULT NOW(),
  updated_at  TIMESTAMP DEFAULT NOW()
);
```

### `extensionPreferences` table

```sql
CREATE TABLE extension_preferences (
  id                  SERIAL PRIMARY KEY,
  user_id             TEXT NOT NULL UNIQUE,   -- Clerk user ID
  name                TEXT,
  favorite_categories TEXT[],                 -- array of category slugs
  notification_time   TEXT DEFAULT 'morning', -- morning/afternoon/evening
  created_at          TIMESTAMP DEFAULT NOW(),
  updated_at          TIMESTAMP DEFAULT NOW()
);
```

### Drizzle schema additions (in `lib/db/schema.ts`)

```ts
export const dailyReports = pgTable('daily_reports', {
  id: serial('id').primaryKey(),
  date: date('date').notNull().unique(),
  data: jsonb('data').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const extensionPreferences = pgTable('extension_preferences', {
  id: serial('id').primaryKey(),
  userId: text('user_id').notNull().unique(),
  name: text('name'),
  favoriteCategories: text('favorite_categories').array(),
  notificationTime: text('notification_time').default('morning'),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
```

---

## Toolfolio Backend — Trigger.dev Cron

### `generate-daily-report` task

Runs daily at **00:00 UTC** via Trigger.dev's `schedules.task()`.

```
trigger/
└── generate-daily-report.ts
```

**What it does:**

1. Query tools added in last 24 hours → `newTools`
2. Query Tinybird for top tools by views/clicks → `trending`
3. Pick a featured/high-rated tool randomly → `toolOfTheDay`
4. Find tools with active promos (`hasPromo = true`) → `dealOfTheDay`
5. Rotate through categories (day-of-year mod category-count) → `categorySpotlight`
6. Query sponsored/supporter tools → `sponsoredPicks`
7. Pick a curated collection → `collectionOfTheDay`
8. Fetch recent articles from Sanity → `articlePicks`
9. Write the full snapshot as JSONB to `daily_reports` table

**Uses existing functions:**
- `getNewTools()` from `lib/api/tools.ts`
- `getTrendingTools()` from `lib/api/tools.ts`
- `getFeaturedTools()` from `lib/api/tools.ts`
- Tinybird analytics queries from `lib/tinybird/tinybird.ts`
- Sanity client for articles

---

## Daily Report Sections

| # | Section | Data Source | Description |
|---|---------|-----------|-------------|
| 1 | 🏆 Tool of the Day | `isFeatured` / random high-quality | Hero card, one tool highlighted |
| 2 | 🆕 Just Added | `createdAt` last 24h | Tools added today |
| 3 | 📈 Trending | Tinybird views/clicks | Most popular tools this week |
| 4 | 🔥 Deal of the Day | `hasPromo = true` | Tool with active promo/discount |
| 5 | 📂 Category Spotlight | Rotating daily | Deep dive into one category |
| 6 | ⭐ Sponsored Picks | `isSupporter = true` | Boosted/supporter tools |
| 7 | 📚 Collection of the Day | `collections` table | A curated collection |
| 8 | 📰 Article Picks | Sanity CMS | Blog posts / articles |
| 9 | 🎯 For You (auth only) | User bookmarks + categories | Personalized recommendations |

---

## User Flow

### First Install

```
Install extension from Chrome Web Store
  → background.js fires chrome.runtime.onInstalled
  → Opens chrome-extension://id/tabs/onboarding.html
  → User enters name, picks categories
  → Optional: "Connect Toolfolio account" (link to toolfolio.co)
  → Clerk Sync Host auto-syncs if already logged in
  → Redirect to first daily report
  → chrome.alarms set for daily trigger
```

### Daily Usage

```
Midnight (or user-preferred time)
  → chrome.alarms fires
  → background.js opens chrome-extension://id/tabs/daily.html in background tab
  → Page fetches /api/extension/daily-report
  → Renders today's report
  → User sees tab with badge indicator

OR

  → User clicks extension icon in toolbar
  → chrome.action.onClicked fires
  → Opens daily report tab directly (no popup)
```

### Returning User (Authenticated)

```
User opens daily report tab
  → Clerk session synced from toolfolio.co
  → API call includes auth token
  → Response includes personalized sections
  → "Based on your bookmarks", "More in your favorite categories"
```

### Anonymous User

```
User opens daily report tab
  → No Clerk session
  → API call without auth
  → Generic (non-personalized) report shown
  → CTA: "Sign in to Toolfolio for personalized picks"
```

---

## Personalization

### When authenticated (via Clerk Sync Host):

| Signal | Used For |
|--------|----------|
| User's bookmarked tools | "More tools like ones you saved" |
| User's favorite categories (from onboarding) | Prioritize sections for those categories |
| User's browse history (Tinybird) | "Trending in categories you browse" |
| User's collections | "Related to your collections" |

### When anonymous:

- Generic report based on global trending/new data
- No personalized sections
- CTA to sign in

---

## Monetization Hooks

The daily report naturally supports existing Toolfolio monetization:

| Revenue Source | How It Appears |
|---------------|----------------|
| **Boosted listings** (`isSupporter`) | "Sponsored Picks" section |
| **Featured tools** (`isFeatured`) | "Tool of the Day" priority |
| **Promo codes** (`hasPromo`) | "Deal of the Day" section |
| **Banner ads** (`banners` table) | Banner slot between sections |
| **Sponsor section** | Dedicated sponsor card (like DDR's approach) |

---

## Chrome Web Store

### Listing details

- **Name:** Toolfolio Daily
- **Category:** Productivity (or News & Weather)
- **Manifest version:** V3
- **Size:** ~150-300KB (React 19 + Tailwind v4 + Clerk SDK bundled via Vite 8/Rolldown tree-shaking)
- **Permissions required:** `cookies`, `storage`, `alarms`
- **Host permissions:** Clerk Frontend API URL, `toolfolio.co`
- **Node.js requirement:** 20.19+ or 22.12+ (Vite 8 requirement)

### Consistent CRX ID

Generate a consistent CRX keypair (e.g. via [Plasmo's tool](https://itero.plasmo.com/tools/generate-keypairs) or OpenSSL). Set the `key` field in `manifest.json`. This is critical for:
- Clerk `allowed_origins` to work
- Consistent `chrome-extension://` URLs
- Stable across updates

### Privacy policy

Required for Chrome Web Store. Must disclose:
- Collects user activity (category preferences, browsing behavior)
- Uses cookies for authentication (Clerk)
- Data stored on toolfolio.co servers

---

## Development Phases

### Phase 1 — MVP (Week 1-2)

**Extension:**
- [ ] Scaffold Vite project: `bun create vite toolfolio-extension --template react-ts`
- [ ] Install deps: `bun add react react-dom @clerk/chrome-extension react-router`
- [ ] Install dev deps: `bun add -d vite @vitejs/plugin-react tailwindcss @tailwindcss/vite`
- [ ] Write `manifest.json` (V3) + `vite.config.ts` (multi-page build)
- [ ] Basic daily report page (`tabs/daily.tsx`)
- [ ] Background service worker with `chrome.alarms` + `chrome.action.onClicked` (opens daily tab)

- [ ] Fetch wrapper for Toolfolio API

**Backend:**
- [ ] `dailyReports` table + Drizzle schema
- [ ] `GET /api/extension/daily-report` route
- [ ] Trigger.dev cron job: `generate-daily-report`
- [ ] Basic sections: Tool of the Day, New Tools, Trending

### Phase 2 — Auth + Personalization (Week 3)

- [ ] Clerk Sync Host integration
- [ ] `extensionPreferences` table
- [ ] Onboarding flow (`tabs/onboarding.tsx`)
- [ ] Personalized sections (based on bookmarks/categories)
- [ ] `/api/extension/onboard` + `/api/extension/preferences` routes

### Phase 3 — Polish + Archive (Week 4)

- [ ] Archive page (`tabs/archive.tsx`)
- [ ] Settings page (`tabs/settings.tsx`)
- [ ] Offline support (cached reports in `chrome.storage.local`)
- [ ] `/daily/[date]` web route on toolfolio.co (shareable link)
- [ ] Sponsored/monetization sections
- [ ] Loading skeletons, error states, empty states

### Phase 4 — Launch (Week 5)

- [ ] Chrome Web Store listing (screenshots, description, privacy policy)
- [ ] Consistent CRX ID for production
- [ ] Production env variables
- [ ] Submit for Chrome Web Store review (~3 day review)
- [ ] Landing page section on toolfolio.co for the extension
- [ ] Optional: email digest via Resend (same content as daily report)

---

## Open Questions

- [ ] **Report generation time:** 00:00 UTC or user-preferred timezone?
- [ ] **Manual curation vs algorithmic?** Pure algorithm for MVP, admin override later?
- [ ] **Email digest?** Send the same daily report via Resend to subscribers?
- [ ] **Badge/notification?** Show badge on extension icon when new report is ready?
- [ ] **Rate limiting?** How many archive requests per user per day?
- [ ] **Analytics?** Track extension opens, section clicks via Tinybird?

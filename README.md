# 🏠 Property Photo Finder

A mobile-friendly web app that finds **every available photo of a property** —
aerial, street-level, sales/listing, and historical — from either an **address**
or a **listing link** (Zillow, Redfin, Realtor, etc.), and lets you **save them
all in one tap**.

On a phone, "Save all" opens the native share sheet so you can send everything
straight to your Photos library. On desktop (or unsupported browsers) it falls
back to downloading a single ZIP.

---

## How it works

You type an address or a listing URL. The app:

1. **Resolves the location** — geocodes the address (or extracts it from a
   listing URL slug) via free OpenStreetMap/Nominatim.
2. **Runs every enabled photo provider in parallel** and merges + de-duplicates
   the results.
3. **Shows a filterable gallery** (Sales / Street / Aerial / Historical) with
   one-tap save.

### Photo sources (providers)

The design is **hybrid**: free/official sources are on by default and it works
with **zero configuration**; you unlock more coverage by adding keys, and can
opt into direct site scraping at your own risk.

| Provider          | Category            | Needs                        | Default |
| ----------------- | ------------------- | ---------------------------- | ------- |
| Street View       | street              | `GOOGLE_MAPS_API_KEY`        | on\*    |
| Google Satellite  | aerial              | `GOOGLE_MAPS_API_KEY`        | on\*    |
| Bing Aerial       | aerial              | `BING_MAPS_API_KEY`          | on\*    |
| Mapillary         | street + historical | `MAPILLARY_TOKEN` (free)     | on\*    |
| Zillow scraper    | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |
| Redfin scraper    | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |
| Realtor scraper   | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |

\* "on" once its key/token is present. Providers without their key are shown as
`off` in the app's Sources footer with a hint on how to enable them.

---

## Quick start

```bash
npm install
cp .env.example .env      # optional: add API keys to find more photos
npm start                 # http://localhost:3000
```

Open the URL on your phone (same network) for the mobile experience.

Production build:

```bash
npm run build && npm run serve
```

---

## Configuration

All keys are **optional**. See [`.env.example`](.env.example). Highlights:

- `GOOGLE_MAPS_API_KEY` — enable **Street View Static API** and **Maps Static
  API** in Google Cloud. Unlocks street + satellite/aerial photos.
- `MAPILLARY_TOKEN` — free client token from
  [mapillary.com developers](https://www.mapillary.com/dashboard/developers).
  Adds crowd-sourced street imagery, often spanning several years (old + new).
- `BING_MAPS_API_KEY` — optional extra aerial source.

### Enabling the listing scrapers (optional, personal use only)

Listing sites hold the richest **sales** photos, but scraping them is fragile
and generally **against their Terms of Service**. They are **off by default**.
To turn them on for personal use, at your own risk:

```bash
npm install playwright     # scrapers need a headless browser
# in .env:
ENABLE_SCRAPERS=1
```

Then paste a Zillow/Redfin/Realtor **URL** (not just an address) into the search
box. Sites actively block automation, so expect occasional empty results.

---

## Architecture

```
src/
  server.ts            Express app: search, image proxy, zip download
  env.ts               Zero-dependency .env loader
  geocode.ts           URL parsing + address geocoding (Nominatim)
  types.ts             Shared types
  providers/
    index.ts           Registry; runs all providers concurrently, dedupes
    streetview.ts      Google Street View Static
    satellite.ts       Google / Bing aerial
    mapillary.ts       Crowd-sourced street imagery
    scraperBase.ts     Shared Playwright helper (opt-in)
    zillow.ts          Zillow listing scraper
    redfin.ts          Redfin listing scraper
    realtor.ts         Realtor.com listing scraper
public/
  index.html, styles.css, app.js   Mobile-first gallery UI
```

**Adding a new source** is a matter of implementing the `PhotoProvider`
interface (`src/types.ts`) and registering it in `src/providers/index.ts`.

### API endpoints

- `POST /api/search` — `{ "q": "address or url" }` → merged photo results +
  per-provider diagnostics.
- `GET /api/image?url=…[&download=1&name=…]` — CORS-safe image proxy.
- `POST /api/download` — `{ "urls": [...] }` → streams a ZIP of the images.

---

## Notes & limitations

- **Legal:** Use the official/free providers for anything beyond personal use.
  The scrapers are provided for convenience and may break or violate site ToS.
- **Historical aerial** (decades-old imagery) generally requires paid archives
  (e.g. NETR/Historic Aerials, Nearmap). Mapillary provides the free "old vs
  new" street-level history today; a paid historical-aerial provider can be
  dropped in via the same `PhotoProvider` interface.
- Photos are streamed through the app's proxy so they display and download
  reliably regardless of hotlink/CORS restrictions.

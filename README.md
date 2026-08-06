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
| Listing (keyless) | sales               | a listing URL (no key)       | **on**  |
| Esri aerial       | aerial              | nothing (free, no key)       | **on**  |
| USGS aerial       | aerial              | nothing (free, no key, US)   | **on**  |
| Wikimedia Commons | area                | nothing (free, no key)       | **on**  |
| Street View       | street              | `GOOGLE_MAPS_API_KEY`        | on\*    |
| Google Satellite  | aerial              | `GOOGLE_MAPS_API_KEY`        | on\*    |
| Bing Aerial       | aerial              | `BING_MAPS_API_KEY`          | on\*    |
| Mapillary         | street + historical | `MAPILLARY_TOKEN` (free)     | on\*    |
| Flickr            | historical + other  | `FLICKR_API_KEY` (free)      | on\*    |
| Zillow scraper    | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |
| Redfin scraper    | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |
| Realtor scraper   | sales               | `ENABLE_SCRAPERS=1` + URL    | **off** |

**Sales photos** have two paths. The **keyless listing provider** fetches the
listing page once (plain HTTP, no browser, no key) and pulls photos from its
OpenGraph tags, JSON-LD (schema.org) `image` arrays, and embedded CDN URLs —
this works on many agent/MLS pages out of the box. Aggressive anti-bot sites
(Zillow, Redfin) return `403` to a plain fetch, so those are covered by the
opt-in Playwright **scrapers**, which render the page in a real browser, expand
the gallery, and then run the *same* extractor over the fully-loaded HTML.

**Aerial photos of the property itself** need no key at all. Esri World Imagery
and the USGS National Map are both framed directly on the resolved coordinates,
so unlike the geosearch providers they always show *this* parcel. Esri is a
cached tile layer with no export endpoint, so `/api/aerial` stitches the
surrounding tiles and crops around the property; where a zoom has no coverage
it steps down automatically rather than returning Esri's grey placeholder.
Each view is sized to the source's native resolution — asking for a tighter
crop than the imagery supports only upscales it into mush.

**Geosearch providers are context, not the subject.** Wikimedia Commons and
Flickr find whatever is geotagged *near* an address — parks, hotels, plaques —
never the house. Those land in a **Nearby** category that is kept out of the
default view, so they can't bury the actual property. Mapillary is the one
exception: its imagery is street-level and close enough to show the building.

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

Production build (any Node host — Render, Railway, Fly.io, a VPS):

```bash
npm run build && npm run serve
```

---

## Deploy to Vercel

The app runs on Vercel with **no credentials committed to the repo**. Two ways:

**Option 1 — Git import (no CLI, auto-deploys on every push):**

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/johnhowrey/real-estate-photos)

Or: vercel.com → **Add New → Project → Import** this repo. Vercel serves
`public/` statically and runs `api/index.ts` as a function. Add your keys under
**Settings → Environment Variables**, then redeploy. Every push to the branch
then deploys automatically.

**Option 2 — CLI:** authenticate once; API keys live as Vercel env vars.

```bash
npm i -g vercel
vercel login          # opens a browser; no tokens stored in git
vercel                # first deploy (creates the project)
vercel --prod         # production deploy
```

Add your keys as environment variables (either in the Vercel dashboard →
Settings → Environment Variables, or via CLI):

```bash
vercel env add GOOGLE_MAPS_API_KEY
vercel env add MAPILLARY_TOKEN
vercel env add FLICKR_API_KEY
# BING_MAPS_API_KEY is optional
```

`vercel.json` routes `/api/*` to a serverless function ([`api/index.ts`](api/index.ts))
and serves the `public/` UI statically.

> **Scrapers on Vercel:** the opt-in Zillow/Redfin/Realtor scrapers need a
> headless browser and **do not run** on Vercel's serverless runtime. All the
> fetch-based providers work there. To use scrapers, deploy the Docker build
> below to a host that runs a long-lived process.

---

## Deploy to Render (scraper-capable)

The two deployments are complementary: Vercel serves the fast, fetch-only
build, and this one runs a persistent Node process with Chromium available so
the listing scrapers work.

[`render.yaml`](render.yaml) is a blueprint — point Render at the repo and it
configures itself from that file. [`Dockerfile`](Dockerfile) builds on the
official Playwright image, so Chromium and its system libraries are already
present.

```bash
# In the Render dashboard: New → Blueprint → pick this repo.
# Then add keys under Environment (they are marked `sync: false`,
# so nothing sensitive lives in git).
```

`ENABLE_SCRAPERS=1` is set for you in the blueprint. The free plan sleeps
between requests, which makes the first scrape slow — `starter` keeps the
browser warm.

The same image runs anywhere that takes a Dockerfile (Railway, Fly.io, a VPS):

```bash
docker build -t property-photos .
docker run -p 3000:3000 --env-file .env property-photos
```

> **Never paste deploy tokens into source or ask a tool to copy them between
> repos.** If a Vercel token is sitting in another repo, rotate it and rely on
> `vercel login` / dashboard env vars instead.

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
  app.ts               Express app factory (routes: search, image proxy, aerial, zip)
  server.ts            Local Node entry point (listens on PORT)
  env.ts               Zero-dependency .env loader
  geocode.ts           URL parsing + address geocoding (Nominatim)
  tiles.ts             Web-Mercator maths + tile stitching for aerial views
  types.ts             Shared types
  providers/
    index.ts           Registry; runs all providers concurrently, dedupes
    streetview.ts      Google Street View Static
    satellite.ts       Google / Bing aerial
    esriAerial.ts      Esri World Imagery, stitched + centred (no key)
    usgsAerial.ts      USGS National Map orthoimagery (no key)
    mapillary.ts       Crowd-sourced street imagery (multi-year)
    wikimedia.ts       Wikimedia Commons (archival, free, no key)
    flickr.ts          Flickr geotagged photos (historical)
    scraperBase.ts     Shared Playwright helper (opt-in)
    zillow.ts          Zillow listing scraper
    redfin.ts          Redfin listing scraper
    realtor.ts         Realtor.com listing scraper
api/
  index.ts             Vercel serverless entry (wraps the Express app)
vercel.json            Vercel routing config
public/
  index.html, styles.css, app.js   Mobile-first gallery UI
```

**Adding a new source** is a matter of implementing the `PhotoProvider`
interface (`src/types.ts`) and registering it in `src/providers/index.ts`.

### API endpoints

- `POST /api/search` — `{ "q": "address or url" }` → merged photo results +
  per-provider diagnostics.
- `GET /api/image?url=…[&download=1&name=…]` — CORS-safe image proxy.
- `GET /api/aerial?lat=…&lon=…[&z=19&size=768]` — stitched aerial view centred
  on a coordinate, stepping down a zoom where coverage is missing.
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

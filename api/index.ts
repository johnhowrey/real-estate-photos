// Vercel serverless entry point. Vercel serves everything under /public as
// static files automatically; this function handles the /api/* routes.
//
// Note: the opt-in listing scrapers (Playwright/Chromium) do NOT run on
// Vercel's serverless runtime. All the fetch-based providers (Street View,
// aerial, Mapillary, Wikimedia, Flickr) work fine here. To use scrapers,
// deploy to a host that runs a long-lived Node process (Render, Railway,
// Fly.io, a VPS) with `npm run build && npm run serve`.
import { createApp } from "../src/app.js";

export default createApp();

import type { Photo } from "../types.js";

/**
 * Scrapers are OFF by default. They fetch photos directly from listing sites,
 * which is fragile and generally against those sites' Terms of Service. Enable
 * only for personal use and at your own risk by setting ENABLE_SCRAPERS=1.
 */
export const SCRAPERS_ENABLED = process.env.ENABLE_SCRAPERS === "1";

export const SCRAPER_DISABLED_REASON =
  "Scrapers are off. Set ENABLE_SCRAPERS=1 to enable (personal use only; may violate site ToS).";

const NAV_TIMEOUT = Number(process.env.SCRAPER_TIMEOUT_MS ?? 30000);

const UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) " +
  "AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

type PageHandler<T> = (page: import("playwright").Page) => Promise<T>;

/**
 * Load a URL in a headless Chromium page and hand it to `handler`.
 * Playwright is an optional dependency; if it isn't installed this throws a
 * clear, catchable error so the provider can degrade gracefully.
 */
export async function withPage<T>(
  url: string,
  handler: PageHandler<T>,
): Promise<T> {
  let chromium: typeof import("playwright").chromium;
  try {
    // Indirect specifier so serverless bundlers (e.g. Vercel) leave Playwright
    // external instead of trying to bundle Chromium into the function.
    const spec = process.env.PLAYWRIGHT_MODULE || "playwright";
    ({ chromium } = (await import(spec)) as typeof import("playwright"));
  } catch {
    throw new Error(
      "playwright is not installed; run `npm install playwright` to use scrapers.",
    );
  }

  const browser = await chromium.launch({
    args: ["--no-sandbox", "--disable-blink-features=AutomationControlled"],
  });
  try {
    const context = await browser.newContext({
      userAgent: UA,
      viewport: { width: 414, height: 896 },
      deviceScaleFactor: 2,
    });
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    return await handler(page);
  } finally {
    await browser.close();
  }
}

/** De-duplicate photos by URL, preserving order. */
export function dedupePhotos(photos: Photo[]): Photo[] {
  const seen = new Set<string>();
  const out: Photo[] = [];
  for (const p of photos) {
    const key = p.url.split("?")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Heuristic: does a URL look like a real listing photo (not an icon/logo)? */
export function looksLikeListingPhoto(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (/\.(svg|gif)(\?|$)/i.test(url)) return false;
  if (/(sprite|logo|icon|avatar|badge|placeholder|pixel)/i.test(url)) return false;
  return /\.(jpe?g|png|webp)(\?|$)/i.test(url) || /photos?|images?|media/i.test(url);
}

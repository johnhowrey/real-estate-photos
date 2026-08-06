import type { Photo, PhotoCategory } from "../types.js";
import { extractImagesFromHtml, looksLikeListingPhoto } from "../extract.js";

export { looksLikeListingPhoto };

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
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) " +
  "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

type PageHandler<T> = (page: import("playwright").Page) => Promise<T>;

/**
 * Load a URL in a headless Chromium page and hand it to `handler`.
 *
 * The `playwright` npm package is a normal dependency because this file needs
 * its types at build time, but it stays cheap: npm never downloads Chromium
 * itself, and the indirect specifier below keeps serverless bundlers from
 * tracing it into the function. What is genuinely optional is the *browser* —
 * absent one (as on Vercel) this throws a clear, catchable error so the
 * provider degrades instead of crashing the request.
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
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      locale: "en-US",
    });
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(NAV_TIMEOUT);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    return await handler(page);
  } finally {
    await browser.close();
  }
}

/**
 * De-duplicate photos by URL, preserving order.
 *
 * For ordinary image URLs the query string is dropped, so the same CDN photo
 * requested at several sizes collapses to one entry. Image-generating *API*
 * endpoints (map tile/export services) are the opposite case — they share one
 * path and encode the actual image in the query — so those keep it.
 */
const IMAGE_PATH = /\.(jpe?g|png|webp|gif|tiff?|avif)$/i;

export function dedupePhotos(photos: Photo[]): Photo[] {
  const seen = new Set<string>();
  const out: Photo[] = [];
  for (const p of photos) {
    const path = p.url.split("?")[0];
    const key = IMAGE_PATH.test(path) ? path : p.url;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Button/label text that typically opens the full photo gallery. */
const EXPAND_SELECTORS = [
  'button:has-text("See all")',
  'button:has-text("photos")',
  'button:has-text("View all")',
  '[data-testid*="photo"] button',
  'a:has-text("See all")',
];

/** Try to open the full gallery so lazy carousels render every image. */
async function expandGallery(page: import("playwright").Page): Promise<void> {
  for (const sel of EXPAND_SELECTORS) {
    try {
      const btn = page.locator(sel).first();
      if (await btn.isVisible({ timeout: 500 })) {
        await btn.click({ timeout: 1500 });
        await page.waitForTimeout(1200);
        return;
      }
    } catch {
      // selector not present / not clickable — try the next
    }
  }
}

/** Scroll the page in steps to trigger lazy-loaded images. */
async function autoScroll(page: import("playwright").Page): Promise<void> {
  await page.evaluate(async () => {
    for (let y = 0; y < 12; y++) {
      window.scrollBy(0, window.innerHeight);
      await new Promise((r) => setTimeout(r, 350));
    }
    window.scrollTo(0, 0);
  });
}

/** Collect image URLs from the live DOM (src, srcset, background-image). */
async function collectDomImages(
  page: import("playwright").Page,
): Promise<string[]> {
  return page.evaluate(() => {
    const found = new Set<string>();
    document.querySelectorAll<HTMLImageElement>("img").forEach((img) => {
      if (img.currentSrc) found.add(img.currentSrc);
      if (img.src) found.add(img.src);
    });
    document
      .querySelectorAll<HTMLSourceElement>("source[srcset], img[srcset]")
      .forEach((el) => {
        const srcset = el.getAttribute("srcset") ?? "";
        // Take the highest-resolution candidate in each srcset.
        const best = srcset.split(",").pop()?.trim().split(/\s+/)[0];
        if (best) found.add(best);
      });
    document.querySelectorAll<HTMLElement>("[style*='background-image']").forEach(
      (el) => {
        const m = /url\(["']?(https?:[^"')]+)["']?\)/i.exec(
          el.getAttribute("style") ?? "",
        );
        if (m) found.add(m[1]);
      },
    );
    return [...found];
  });
}

export interface ScrapeConfig {
  /** Provider name (also used for photo id prefixes). */
  name: string;
  /** Human-readable source label. */
  source: string;
  category: PhotoCategory;
  /** Only keep DOM images whose URL matches this (usually the site's CDN). */
  cdnFilter?: RegExp;
}

/**
 * Generic listing scrape used by the Zillow/Redfin/Realtor providers:
 * open the gallery, scroll to load everything, then merge photos found in the
 * live DOM with those parsed from the fully-rendered HTML (JSON-LD / OG / CDN).
 */
export async function scrapeListing(
  url: string,
  cfg: ScrapeConfig,
): Promise<Photo[]> {
  return withPage(url, async (page) => {
    await page.keyboard.press("Escape").catch(() => {});
    await expandGallery(page);
    await autoScroll(page);

    const [domUrls, html] = await Promise.all([
      collectDomImages(page),
      page.content(),
    ]);

    const domPhotos = domUrls
      .filter((u) => (cfg.cdnFilter ? cfg.cdnFilter.test(u) : looksLikeListingPhoto(u)))
      .map((url) => ({ url }));
    const htmlPhotos = extractImagesFromHtml(html).filter((img) =>
      cfg.cdnFilter ? cfg.cdnFilter.test(img.url) : true,
    );

    const merged: Photo[] = [...htmlPhotos, ...domPhotos].map((img, i) => ({
      id: `${cfg.name}-${i}`,
      url: img.url,
      source: cfg.source,
      category: cfg.category,
    }));
    return dedupePhotos(merged);
  });
}

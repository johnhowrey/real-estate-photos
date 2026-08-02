import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import { extractImagesFromHtml } from "../extract.js";

const FETCH_TIMEOUT = 15000;

/** Desktop browser headers — plain fetch, no automation, no key. */
const HEADERS: Record<string, string> = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 " +
    "(KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  Accept:
    "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
};

/**
 * Keyless listing reader (fallback for the Playwright scrapers). Fetches the
 * listing page once and pulls photos from its OpenGraph tags, JSON-LD, and any
 * embedded CDN URLs. No API key and no headless browser required, so it runs
 * even when scrapers are off.
 *
 * Aggressive anti-bot sites (Zillow, Redfin) may return 403 to a plain fetch —
 * that's expected; the Playwright scrapers cover those when enabled. Many other
 * listing/agent/MLS pages expose their full photo set here without a browser.
 */
export const listingProvider: PhotoProvider = {
  name: "listing",
  isEnabled: () => true,
  disabledReason: "Only runs for listing URLs.",

  async fetch({ query }: ProviderContext): Promise<Photo[]> {
    if (query.kind !== "url") return [];
    try {
      const res = await fetch(query.raw, {
        headers: HEADERS,
        redirect: "follow",
        signal: AbortSignal.timeout(FETCH_TIMEOUT),
      });
      if (!res.ok) return [];
      const html = await res.text();
      const images = extractImagesFromHtml(html);
      const host = query.host ?? "listing";
      const label = host.replace(/\.(com|net|org)$/i, "");
      const source = label.charAt(0).toUpperCase() + label.slice(1);

      return images.map((img, i) => ({
        id: `listing-${i}`,
        url: img.url,
        source,
        category: "sales",
        caption: img.caption,
      }));
    } catch {
      return [];
    }
  },
};

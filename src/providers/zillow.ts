import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  dedupePhotos,
  looksLikeListingPhoto,
  withPage,
} from "./scraperBase.js";

/**
 * Zillow listing scraper (opt-in). Works only when the input is a Zillow URL.
 * Pulls the full photo carousel — typically the richest source of "sales"
 * photos, and Zillow often keeps prior listings' photos too.
 */
export const zillowProvider: PhotoProvider = {
  name: "zillow",
  isEnabled: () => SCRAPERS_ENABLED,
  disabledReason: SCRAPER_DISABLED_REASON,

  async fetch({ query }: ProviderContext): Promise<Photo[]> {
    if (!SCRAPERS_ENABLED) return [];
    if (query.kind !== "url" || !query.host?.endsWith("zillow.com")) return [];

    try {
      const urls = await withPage(query.raw, async (page) => {
        // Scroll to trigger lazy-loaded carousel images.
        await page.evaluate(async () => {
          for (let y = 0; y < 6; y++) {
            window.scrollBy(0, window.innerHeight);
            await new Promise((r) => setTimeout(r, 400));
          }
        });
        // Collect from <img>, <source srcset>, and embedded JSON state.
        return page.evaluate(() => {
          const found = new Set<string>();
          document
            .querySelectorAll<HTMLImageElement>("img[src]")
            .forEach((img) => img.src && found.add(img.src));
          document
            .querySelectorAll<HTMLSourceElement>("source[srcset]")
            .forEach((s) => {
              const best = s.srcset.split(",").pop()?.trim().split(" ")[0];
              if (best) found.add(best);
            });
          // Zillow embeds a big JSON blob; grab any *.jpg photo URLs from it.
          const html = document.documentElement.innerHTML;
          const re = /https:\/\/photos\.zillowstatic\.com\/[^"'\\ ]+\.(?:jpg|webp|png)/g;
          for (const m of html.match(re) ?? []) found.add(m);
          return Array.from(found);
        });
      });

      const photos: Photo[] = urls
        .filter((u) => looksLikeListingPhoto(u) || u.includes("zillowstatic"))
        .filter((u) => u.includes("zillowstatic") || u.includes("zillow"))
        .map((u, i) => ({
          id: `zillow-${i}`,
          url: u,
          source: "Zillow",
          category: "sales",
        }));
      return dedupePhotos(photos);
    } catch {
      return [];
    }
  },
};

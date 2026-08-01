import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  dedupePhotos,
  looksLikeListingPhoto,
  withPage,
} from "./scraperBase.js";

/** Redfin listing scraper (opt-in). Works only when the input is a Redfin URL. */
export const redfinProvider: PhotoProvider = {
  name: "redfin",
  isEnabled: () => SCRAPERS_ENABLED,
  disabledReason: SCRAPER_DISABLED_REASON,

  async fetch({ query }: ProviderContext): Promise<Photo[]> {
    if (!SCRAPERS_ENABLED) return [];
    if (query.kind !== "url" || !query.host?.endsWith("redfin.com")) return [];

    try {
      const urls = await withPage(query.raw, async (page) => {
        await page.evaluate(async () => {
          for (let y = 0; y < 6; y++) {
            window.scrollBy(0, window.innerHeight);
            await new Promise((r) => setTimeout(r, 400));
          }
        });
        return page.evaluate(() => {
          const found = new Set<string>();
          document
            .querySelectorAll<HTMLImageElement>("img[src]")
            .forEach((img) => img.src && found.add(img.src));
          const html = document.documentElement.innerHTML;
          const re =
            /https:\/\/ssl\.cdn-redfin\.com\/[^"'\\ ]+\.(?:jpg|webp|png)/g;
          for (const m of html.match(re) ?? []) found.add(m);
          return Array.from(found);
        });
      });

      const photos: Photo[] = urls
        .filter((u) => u.includes("cdn-redfin") || looksLikeListingPhoto(u))
        .filter((u) => u.includes("redfin"))
        .map((u, i) => ({
          id: `redfin-${i}`,
          // Redfin thumbnails encode a size token; request a larger variant.
          url: u.replace(/\/genMid\./, "/genDesktop."),
          source: "Redfin",
          category: "sales",
        }));
      return dedupePhotos(photos);
    } catch {
      return [];
    }
  },
};

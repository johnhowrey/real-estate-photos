import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  dedupePhotos,
  looksLikeListingPhoto,
  withPage,
} from "./scraperBase.js";

/** Realtor.com listing scraper (opt-in). Works only on realtor.com URLs. */
export const realtorProvider: PhotoProvider = {
  name: "realtor",
  isEnabled: () => SCRAPERS_ENABLED,
  disabledReason: SCRAPER_DISABLED_REASON,

  async fetch({ query }: ProviderContext): Promise<Photo[]> {
    if (!SCRAPERS_ENABLED) return [];
    if (query.kind !== "url" || !query.host?.endsWith("realtor.com")) return [];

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
            /https:\/\/[a-z0-9.-]*rdcpix\.com\/[^"'\\ ]+\.(?:jpg|webp|png)/g;
          for (const m of html.match(re) ?? []) found.add(m);
          return Array.from(found);
        });
      });

      const photos: Photo[] = urls
        .filter((u) => u.includes("rdcpix") || looksLikeListingPhoto(u))
        .map((u, i) => ({
          id: `realtor-${i}`,
          url: u,
          source: "Realtor.com",
          category: "sales",
        }));
      return dedupePhotos(photos);
    } catch {
      return [];
    }
  },
};

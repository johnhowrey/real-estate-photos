import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  scrapeListing,
} from "./scraperBase.js";

/**
 * Zillow listing scraper (opt-in). Works only when the input is a Zillow URL.
 * Typically the richest source of "sales" photos.
 */
export const zillowProvider: PhotoProvider = {
  name: "zillow",
  isEnabled: () => SCRAPERS_ENABLED,
  disabledReason: SCRAPER_DISABLED_REASON,

  async fetch({ query }: ProviderContext): Promise<Photo[]> {
    if (!SCRAPERS_ENABLED) return [];
    if (query.kind !== "url" || !query.host?.endsWith("zillow.com")) return [];
    try {
      return await scrapeListing(query.raw, {
        name: "zillow",
        source: "Zillow",
        category: "sales",
        cdnFilter: /zillowstatic\.com/i,
      });
    } catch {
      return [];
    }
  },
};

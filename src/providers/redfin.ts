import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  scrapeListing,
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
      return await scrapeListing(query.raw, {
        name: "redfin",
        source: "Redfin",
        category: "sales",
        cdnFilter: /cdn-redfin\.com/i,
      });
    } catch {
      return [];
    }
  },
};

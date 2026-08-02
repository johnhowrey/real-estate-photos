import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import {
  SCRAPERS_ENABLED,
  SCRAPER_DISABLED_REASON,
  scrapeListing,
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
      return await scrapeListing(query.raw, {
        name: "realtor",
        source: "Realtor.com",
        category: "sales",
        cdnFilter: /rdcpix\.com/i,
      });
    } catch {
      return [];
    }
  },
};

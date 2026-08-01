import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

const KEY = process.env.FLICKR_API_KEY;

/** Search radius in km (Flickr max is 32). */
const RADIUS_KM = 0.5;
const PER_PAGE = 40;
const HISTORICAL_AGE_YEARS = 6;

interface FlickrPhoto {
  id: string;
  title?: string;
  url_l?: string; // large
  url_c?: string; // medium 800
  url_m?: string; // small 500
  width_l?: number;
  height_l?: number;
  datetaken?: string; // "YYYY-MM-DD HH:MM:SS"
}

/**
 * Flickr — huge archive of geotagged photos, often going back decades. Requires
 * a free API key (FLICKR_API_KEY). Sorted oldest-first so historical shots of
 * the property/neighborhood surface, and dated so we can bucket old vs recent.
 */
export const flickrProvider: PhotoProvider = {
  name: "flickr",
  isEnabled: () => Boolean(KEY),
  disabledReason:
    "Set FLICKR_API_KEY (free from flickr.com/services/apps/create) for historical photos.",

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!KEY || !location) return [];
    const params = new URLSearchParams({
      method: "flickr.photos.search",
      api_key: KEY,
      format: "json",
      nojsoncallback: "1",
      lat: String(location.lat),
      lon: String(location.lon),
      radius: String(RADIUS_KM),
      radius_units: "km",
      extras: "url_l,url_c,url_m,date_taken,geo",
      sort: "date-taken-asc",
      content_type: "1", // photos only
      per_page: String(PER_PAGE),
    });

    try {
      const res = await fetch(`https://api.flickr.com/services/rest/?${params}`);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        stat?: string;
        photos?: { photo?: FlickrPhoto[] };
      };
      if (data.stat !== "ok") return [];
      const currentYear = new Date().getFullYear();

      return (data.photos?.photo ?? [])
        .map((p): Photo | undefined => {
          const url = p.url_l ?? p.url_c ?? p.url_m;
          if (!url) return undefined;
          const year = p.datetaken
            ? Number(p.datetaken.slice(0, 4))
            : undefined;
          const isHistorical =
            year !== undefined && currentYear - year >= HISTORICAL_AGE_YEARS;
          return {
            id: `flickr-${p.id}`,
            url,
            thumbnailUrl: p.url_m ?? p.url_c,
            source: "Flickr",
            category: isHistorical ? "historical" : "other",
            caption: p.title || undefined,
            capturedAt: p.datetaken ? p.datetaken.replace(" ", "T") : undefined,
            width: p.width_l,
            height: p.height_l,
          };
        })
        .filter((p): p is Photo => Boolean(p));
    } catch {
      return [];
    }
  },
};

import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

/** Radius (metres) to search around the property for geotagged media. */
const RADIUS_M = 800;
const LIMIT = 40;

/** Files older than this many years are treated as "historical". */
const HISTORICAL_AGE_YEARS = 6;

interface CommonsPage {
  title: string;
  imageinfo?: Array<{
    url: string;
    thumburl?: string;
    width?: number;
    height?: number;
    extmetadata?: {
      DateTimeOriginal?: { value?: string };
      DateTime?: { value?: string };
      ImageDescription?: { value?: string };
    };
  }>;
}

function stripHtml(s?: string): string | undefined {
  if (!s) return undefined;
  const text = s.replace(/<[^>]+>/g, "").trim();
  return text || undefined;
}

function yearOf(value?: string): number | undefined {
  if (!value) return undefined;
  const m = value.match(/\b(1[89]\d{2}|20\d{2})\b/);
  return m ? Number(m[1]) : undefined;
}

/**
 * Wikimedia Commons — free, no API key. Finds openly-licensed geotagged photos
 * near the property: landmarks, streetscapes, and older archival imagery. A
 * great source of genuine "visual history" for notable or urban locations.
 */
export const wikimediaProvider: PhotoProvider = {
  name: "wikimedia",
  isEnabled: () => true,

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!location) return [];
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      origin: "*",
      generator: "geosearch",
      ggscoord: `${location.lat}|${location.lon}`,
      ggsradius: String(RADIUS_M),
      ggslimit: String(LIMIT),
      ggsnamespace: "6", // File: namespace
      prop: "imageinfo",
      iiprop: "url|extmetadata|dimensions",
      iiurlwidth: "1200",
    });

    try {
      const res = await fetch(
        `https://commons.wikimedia.org/w/api.php?${params}`,
        { headers: { "User-Agent": "real-estate-photos/0.1" } },
      );
      if (!res.ok) return [];
      const data = (await res.json()) as {
        query?: { pages?: Record<string, CommonsPage> };
      };
      const pages = Object.values(data.query?.pages ?? {});
      const currentYear = new Date().getFullYear();

      const photos: Photo[] = [];
      for (const page of pages) {
        const info = page.imageinfo?.[0];
        if (!info?.url) continue;
        // Keep only raster photos.
        if (!/\.(jpe?g|png|webp|tiff?)$/i.test(info.url)) continue;

        const year =
          yearOf(info.extmetadata?.DateTimeOriginal?.value) ??
          yearOf(info.extmetadata?.DateTime?.value);
        const isHistorical =
          year !== undefined && currentYear - year >= HISTORICAL_AGE_YEARS;

        photos.push({
          id: `wikimedia-${page.title.replace(/\W+/g, "_")}`,
          url: info.url,
          thumbnailUrl: info.thumburl,
          source: "Wikimedia Commons",
          category: isHistorical ? "historical" : "other",
          caption:
            stripHtml(info.extmetadata?.ImageDescription?.value) ??
            page.title.replace(/^File:/, "").replace(/_/g, " "),
          capturedAt: year ? `${year}-01-01` : undefined,
          width: info.width,
          height: info.height,
        });
      }
      return photos;
    } catch {
      return [];
    }
  },
};

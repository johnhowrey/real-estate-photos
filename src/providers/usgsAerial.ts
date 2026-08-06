import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

/**
 * USGS National Map orthoimagery — high-resolution aerial photography of the
 * United States, free and with **no API key**. Unlike the geosearch providers
 * (which return whatever happens to be nearby), this is framed directly on the
 * property's coordinates, so it always shows *this* parcel.
 *
 * Native resolution is roughly 0.3 m/px in developed areas, so each view is
 * sized to stay near that scale — asking for a tighter crop than the source
 * supports just upscales into mush.
 */
const EXPORT_URL =
  "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export";

const M_PER_DEG_LAT = 110540;

/**
 * Roughly the native ground resolution of the USGS imagery in developed areas.
 * Requesting a denser image than this doesn't reveal more detail — it just
 * upscales, and a tight crop comes back as mush.
 */
const NATIVE_M_PER_PX = 0.3;
const MAX_PX = 1024;

/** Views to render, from lot-level to surrounding block. */
const VIEWS = [
  { id: "lot", label: "Lot", meters: 150 },
  { id: "parcel", label: "Property & surroundings", meters: 280 },
  { id: "block", label: "Block", meters: 600 },
] as const;

/** Pixel size that matches the source resolution for a given ground width. */
function nativePx(meters: number): number {
  return Math.min(MAX_PX, Math.round(meters / NATIVE_M_PER_PX));
}

/** Build a square-in-metres bbox around a point, in EPSG:4326. */
function bboxAround(lat: number, lon: number, meters: number): string {
  const half = meters / 2;
  const dLat = half / M_PER_DEG_LAT;
  const dLon = half / (111320 * Math.cos((lat * Math.PI) / 180));
  return `${lon - dLon},${lat - dLat},${lon + dLon},${lat + dLat}`;
}

function exportUrl(lat: number, lon: number, meters: number, px: number) {
  const params = new URLSearchParams({
    bbox: bboxAround(lat, lon, meters),
    bboxSR: "4326",
    size: `${px},${px}`,
    format: "jpg",
    f: "image",
  });
  return `${EXPORT_URL}?${params}`;
}

export const usgsAerialProvider: PhotoProvider = {
  name: "usgs-aerial",
  isEnabled: () => true,

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!location) return [];
    const { lat, lon } = location;

    return VIEWS.map((v) => {
      const px = nativePx(v.meters);
      return {
        id: `usgs-${v.id}`,
        url: exportUrl(lat, lon, v.meters, px),
        // Cheap thumbnail so the grid paints fast; full size on tap.
        thumbnailUrl: exportUrl(lat, lon, v.meters, 320),
        source: "USGS aerial",
        category: "aerial" as const,
        caption: `${v.label} — ${v.meters} m across`,
        width: px,
        height: px,
      };
    });
  },
};

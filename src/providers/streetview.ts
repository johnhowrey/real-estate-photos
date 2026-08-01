import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

const KEY = process.env.GOOGLE_MAPS_API_KEY;
const SIZE = "640x640"; // max free size without signed requests

/**
 * Google Street View Static API.
 * Produces ground-level views of the property from several headings.
 * Requires GOOGLE_MAPS_API_KEY with the Street View Static API enabled.
 */
export const streetViewProvider: PhotoProvider = {
  name: "streetview",
  isEnabled: () => Boolean(KEY),
  disabledReason: "Set GOOGLE_MAPS_API_KEY to enable Street View imagery.",

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!KEY || !location) return [];

    // Check availability + snap to the nearest panorama.
    const metaUrl =
      `https://maps.googleapis.com/maps/api/streetview/metadata` +
      `?location=${location.lat},${location.lon}&key=${KEY}`;
    try {
      const meta = (await (await fetch(metaUrl)).json()) as {
        status: string;
        date?: string;
        pano_id?: string;
      };
      if (meta.status !== "OK") return [];

      const headings = [0, 90, 180, 270];
      return headings.map((h) => {
        const url =
          `https://maps.googleapis.com/maps/api/streetview` +
          `?size=${SIZE}&location=${location.lat},${location.lon}` +
          `&heading=${h}&pitch=0&fov=90&key=${KEY}`;
        return {
          id: `streetview-${h}`,
          url,
          source: "Street View",
          category: "street",
          caption: `Street View facing ${h}°`,
          capturedAt: meta.date ? `${meta.date}-01` : undefined,
        } satisfies Photo;
      });
    } catch {
      return [];
    }
  },
};

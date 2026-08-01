import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

const GOOGLE_KEY = process.env.GOOGLE_MAPS_API_KEY;
const BING_KEY = process.env.BING_MAPS_API_KEY;

/**
 * Aerial / satellite imagery.
 * Uses Google Static Maps (satellite) at a few zoom levels, and Bing Maps
 * Aerial when a Bing key is available. Each gives a different "altitude".
 */
export const satelliteProvider: PhotoProvider = {
  name: "satellite",
  isEnabled: () => Boolean(GOOGLE_KEY || BING_KEY),
  disabledReason:
    "Set GOOGLE_MAPS_API_KEY and/or BING_MAPS_API_KEY to enable aerial imagery.",

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!location) return [];
    const photos: Photo[] = [];

    if (GOOGLE_KEY) {
      for (const zoom of [18, 19, 20]) {
        photos.push({
          id: `sat-google-z${zoom}`,
          url:
            `https://maps.googleapis.com/maps/api/staticmap` +
            `?center=${location.lat},${location.lon}&zoom=${zoom}` +
            `&size=640x640&scale=2&maptype=satellite&key=${GOOGLE_KEY}`,
          source: "Google Satellite",
          category: "aerial",
          caption: `Satellite (zoom ${zoom})`,
        });
      }
    }

    if (BING_KEY) {
      for (const zoom of [18, 19, 20]) {
        photos.push({
          id: `sat-bing-z${zoom}`,
          url:
            `https://dev.virtualearth.net/REST/v1/Imagery/Map/Aerial/` +
            `${location.lat},${location.lon}/${zoom}` +
            `?mapSize=640,640&key=${BING_KEY}`,
          source: "Bing Aerial",
          category: "aerial",
          caption: `Bing aerial (zoom ${zoom})`,
        });
      }
    }

    return photos;
  },
};

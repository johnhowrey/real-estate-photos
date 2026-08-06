import type { Photo, PhotoProvider, ProviderContext } from "../types.js";
import { metersPerPixel } from "../tiles.js";

/**
 * Esri World Imagery — keyless, and noticeably sharper and more current than
 * the USGS layer (roughly 0.25 m/px at zoom 19 versus 0.3 m/px, with better
 * colour). It is a cached tile service with no export endpoint, so the images
 * are composed by our own `/api/aerial` route, which stitches the surrounding
 * tiles and crops the result around the property.
 */
/**
 * Sized to the source's native resolution rather than to a fixed output — a
 * tight crop asks for fewer pixels, not more, so the close view stays sharp
 * instead of upscaling. `/api/aerial` steps down a zoom automatically where
 * coverage runs out.
 */
const VIEWS = [
  { id: "close", label: "House", z: 19, size: 384 },
  { id: "lot", label: "Lot", z: 19, size: 768 },
  { id: "block", label: "Block", z: 18, size: 768 },
] as const;

export const esriAerialProvider: PhotoProvider = {
  name: "esri-aerial",
  isEnabled: () => true,

  async fetch({ location, origin }: ProviderContext): Promise<Photo[]> {
    if (!location || !origin) return [];
    const { lat, lon } = location;

    const build = (z: number, size: number, download = false) => {
      const p = new URLSearchParams({
        lat: String(lat),
        lon: String(lon),
        z: String(z),
        size: String(size),
      });
      if (download) p.set("download", "1");
      return `${origin}/api/aerial?${p}`;
    };

    return VIEWS.map((v) => {
      const across = Math.round(metersPerPixel(lat, v.z) * v.size);
      return {
        id: `esri-${v.id}`,
        url: build(v.z, v.size),
        thumbnailUrl: build(v.z, 320),
        source: "Esri aerial",
        category: "aerial" as const,
        caption: `${v.label} — ${across} m across`,
        width: v.size,
        height: v.size,
      };
    });
  },
};

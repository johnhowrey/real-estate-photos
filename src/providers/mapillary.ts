import type { Photo, PhotoProvider, ProviderContext } from "../types.js";

const TOKEN = process.env.MAPILLARY_TOKEN;

/** Small bounding box (in degrees) around the point; ~60-70m per side. */
const BBOX_PAD = 0.0006;

/**
 * Mapillary — free, crowd-sourced street-level imagery.
 * Great for "old vs new" ground photos since the same street is often
 * captured across multiple years by different contributors.
 * Requires a free MAPILLARY_TOKEN (client token from mapillary.com/developer).
 */
export const mapillaryProvider: PhotoProvider = {
  name: "mapillary",
  isEnabled: () => Boolean(TOKEN),
  disabledReason:
    "Set MAPILLARY_TOKEN (free from mapillary.com/developer) to enable street imagery.",

  async fetch({ location }: ProviderContext): Promise<Photo[]> {
    if (!TOKEN || !location) return [];
    const bbox = [
      location.lon - BBOX_PAD,
      location.lat - BBOX_PAD,
      location.lon + BBOX_PAD,
      location.lat + BBOX_PAD,
    ].join(",");

    const url =
      `https://graph.mapillary.com/images` +
      `?access_token=${TOKEN}` +
      `&fields=id,thumb_1024_url,thumb_2048_url,captured_at,compass_angle` +
      `&bbox=${bbox}&limit=40`;

    try {
      const res = await fetch(url);
      if (!res.ok) return [];
      const data = (await res.json()) as {
        data?: Array<{
          id: string;
          thumb_1024_url?: string;
          thumb_2048_url?: string;
          captured_at?: number;
          compass_angle?: number;
        }>;
      };
      return (data.data ?? [])
        .filter((img) => img.thumb_2048_url || img.thumb_1024_url)
        .map((img) => {
          const captured = img.captured_at
            ? new Date(img.captured_at).toISOString()
            : undefined;
          const isOld =
            img.captured_at !== undefined &&
            Date.now() - img.captured_at > 1000 * 60 * 60 * 24 * 365 * 4;
          return {
            id: `mapillary-${img.id}`,
            url: img.thumb_2048_url ?? img.thumb_1024_url!,
            thumbnailUrl: img.thumb_1024_url,
            source: "Mapillary",
            category: isOld ? "historical" : "street",
            caption: captured
              ? `Street imagery (${captured.slice(0, 10)})`
              : "Street imagery",
            capturedAt: captured,
          } satisfies Photo;
        });
    } catch {
      return [];
    }
  },
};

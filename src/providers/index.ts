import type {
  ParsedQuery,
  Photo,
  PhotoProvider,
  PropertyLocation,
  SearchResponse,
} from "../types.js";
import { dedupePhotos } from "./scraperBase.js";
import { streetViewProvider } from "./streetview.js";
import { satelliteProvider } from "./satellite.js";
import { mapillaryProvider } from "./mapillary.js";
import { wikimediaProvider } from "./wikimedia.js";
import { usgsAerialProvider } from "./usgsAerial.js";
import { esriAerialProvider } from "./esriAerial.js";
import { flickrProvider } from "./flickr.js";
import { listingProvider } from "./listing.js";
import { zillowProvider } from "./zillow.js";
import { redfinProvider } from "./redfin.js";
import { realtorProvider } from "./realtor.js";

/** All registered providers, in display order. */
export const PROVIDERS: PhotoProvider[] = [
  listingProvider,
  zillowProvider,
  redfinProvider,
  realtorProvider,
  streetViewProvider,
  satelliteProvider,
  esriAerialProvider,
  usgsAerialProvider,
  mapillaryProvider,
  wikimediaProvider,
  flickrProvider,
];

/** Run every enabled provider concurrently and assemble the response. */
export async function runProviders(
  query: ParsedQuery,
  location: PropertyLocation | undefined,
  origin?: string,
): Promise<SearchResponse> {
  const ctx = { query, location, origin };

  const results = await Promise.all(
    PROVIDERS.map(async (p) => {
      if (!p.isEnabled()) {
        return {
          name: p.name,
          enabled: false,
          count: 0,
          disabledReason: p.disabledReason,
          photos: [] as Photo[],
        };
      }
      try {
        const photos = await p.fetch(ctx);
        return { name: p.name, enabled: true, count: photos.length, photos };
      } catch (err) {
        return {
          name: p.name,
          enabled: true,
          count: 0,
          error: err instanceof Error ? err.message : String(err),
          photos: [] as Photo[],
        };
      }
    }),
  );

  // Namespace ids by provider so they stay unique after merging.
  const photos = dedupePhotos(
    results.flatMap((r) =>
      r.photos.map((p) => ({ ...p, id: `${r.name}:${p.id}` })),
    ),
  );

  return {
    query,
    location,
    photos,
    providers: results.map(({ photos: _photos, ...meta }) => meta),
  };
}

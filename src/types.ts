/** Shared types used across the server and providers. */

/** Broad buckets a photo can fall into, used for filtering in the UI. */
export type PhotoCategory =
  | "sales" // listing / MLS photos (interior, exterior, staged)
  | "street" // ground-level street imagery
  | "aerial" // satellite / aerial / bird's-eye
  | "historical" // older imagery of any kind
  | "area" // nearby landmarks/streetscapes — context, NOT this property
  | "other";

/** A single photo discovered for a property. */
export interface Photo {
  /** Stable-ish id, unique within a single search response. */
  id: string;
  /** Full-resolution (or best available) image URL. */
  url: string;
  /** Optional smaller URL for grid thumbnails; falls back to `url`. */
  thumbnailUrl?: string;
  /** Human-readable source, e.g. "Zillow", "Street View". */
  source: string;
  /** Coarse category for filtering. */
  category: PhotoCategory;
  /** Optional caption or description. */
  caption?: string;
  /** ISO timestamp the image was captured, when known. */
  capturedAt?: string;
  /** Pixel dimensions, when known. */
  width?: number;
  height?: number;
}

/** A resolved property location. */
export interface PropertyLocation {
  /** Normalized display address, if we could determine one. */
  address?: string;
  lat: number;
  lon: number;
  /** Where the location came from (geocoder, listing page, etc.). */
  resolvedFrom: string;
}

/** Parsed representation of whatever the user typed in. */
export interface ParsedQuery {
  /** The raw user input. */
  raw: string;
  /** "url" when the input is a listing link, otherwise "address". */
  kind: "url" | "address";
  /** For url inputs: the detected host, e.g. "zillow.com". */
  host?: string;
}

/** Context handed to each provider. */
export interface ProviderContext {
  query: ParsedQuery;
  location?: PropertyLocation;
  /** Absolute base URL of this server, for providers that render via our routes. */
  origin?: string;
}

/** A pluggable source of photos. */
export interface PhotoProvider {
  /** Short id, e.g. "streetview". */
  name: string;
  /** Whether this provider is usable given current config (keys, flags). */
  isEnabled(): boolean;
  /** One-line reason shown to the user when disabled. */
  disabledReason?: string;
  /** Fetch photos. Should never throw; return [] on failure. */
  fetch(ctx: ProviderContext): Promise<Photo[]>;
}

/** The full response returned by the search endpoint. */
export interface SearchResponse {
  query: ParsedQuery;
  location?: PropertyLocation;
  photos: Photo[];
  /** Per-provider diagnostics so the UI can explain coverage gaps. */
  providers: Array<{
    name: string;
    enabled: boolean;
    count: number;
    disabledReason?: string;
    error?: string;
  }>;
}

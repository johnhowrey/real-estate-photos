import type { ParsedQuery, PropertyLocation } from "./types.js";

const USER_AGENT =
  "real-estate-photos/0.1 (personal property photo aggregator; https://github.com/johnhowrey/real-estate-photos)";

const LISTING_HOSTS = [
  "zillow.com",
  "redfin.com",
  "realtor.com",
  "trulia.com",
  "homes.com",
  "compass.com",
];

/** Decide whether the raw input is a listing URL or a plain address. */
export function parseQuery(raw: string): ParsedQuery {
  const trimmed = raw.trim();
  try {
    const u = new URL(
      /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    // Only treat it as a URL if it actually has a real hostname with a dot
    // and looks like a link rather than "123 Main St".
    if (u.hostname.includes(".") && /[/?]/.test(trimmed.replace(u.origin, ""))) {
      const host = u.hostname.replace(/^www\./, "");
      return { raw: trimmed, kind: "url", host };
    }
    // A bare "zillow.com/homedetails/..." style still counts as a URL.
    if (LISTING_HOSTS.some((h) => u.hostname.replace(/^www\./, "").endsWith(h))) {
      return { raw: trimmed, kind: "url", host: u.hostname.replace(/^www\./, "") };
    }
  } catch {
    // not a URL
  }
  return { raw: trimmed, kind: "address" };
}

/**
 * Try to recover a street address from a listing URL slug.
 * Most listing sites encode the address in the path, e.g.
 * /homedetails/123-Main-St-Springfield-IL-62704/12345_zpid/
 */
export function addressFromListingUrl(url: string): string | undefined {
  try {
    const u = new URL(url);
    const segments = u.pathname.split("/").filter(Boolean);
    // Find the segment that looks most like an address (has digits + words).
    const candidate = segments.find(
      (s) => /\d/.test(s) && /[a-z]/i.test(s) && s.includes("-"),
    );
    if (!candidate) return undefined;
    const cleaned = candidate
      .replace(/_zpid.*/i, "")
      .replace(/-/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    // Drop trailing id-like tokens.
    return cleaned.replace(/\b\d{5,}\b\s*$/, "").trim() || undefined;
  } catch {
    return undefined;
  }
}

/** Forward-geocode an address string using the free OSM Nominatim service. */
export async function geocode(
  address: string,
): Promise<PropertyLocation | undefined> {
  const params = new URLSearchParams({
    q: address,
    format: "jsonv2",
    limit: "1",
    addressdetails: "1",
  });
  const res = await fetch(
    `https://nominatim.openstreetmap.org/search?${params}`,
    { headers: { "User-Agent": USER_AGENT, Accept: "application/json" } },
  );
  if (!res.ok) return undefined;
  const data = (await res.json()) as Array<{
    lat: string;
    lon: string;
    display_name: string;
  }>;
  const hit = data[0];
  if (!hit) return undefined;
  return {
    address: hit.display_name,
    lat: Number(hit.lat),
    lon: Number(hit.lon),
    resolvedFrom: "OpenStreetMap (Nominatim)",
  };
}

/**
 * Resolve a parsed query to a lat/lon location.
 * For URLs, first try to pull an address from the slug, then geocode it.
 */
export async function resolveLocation(
  query: ParsedQuery,
): Promise<PropertyLocation | undefined> {
  let addressToGeocode = query.raw;
  if (query.kind === "url") {
    const fromSlug = addressFromListingUrl(query.raw);
    if (!fromSlug) return undefined; // scraper providers may still resolve it
    addressToGeocode = fromSlug;
  }
  try {
    return await geocode(addressToGeocode);
  } catch {
    return undefined;
  }
}

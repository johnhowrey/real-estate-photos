/**
 * HTML → image-URL extraction shared by the keyless listing provider and the
 * Playwright scrapers. Pulls photos from three places, in order of reliability:
 *   1. JSON-LD (schema.org) `image` fields — most listing sites embed the full
 *      photo set here as a structured array.
 *   2. OpenGraph / Twitter meta tags — at least the hero image, often several.
 *   3. Known listing-CDN URL patterns anywhere in the markup — catches photos
 *      embedded in inline JSON state blobs (__NEXT_DATA__, react state, etc.).
 */

export interface ExtractedImage {
  url: string;
  caption?: string;
}

/** CDN host patterns for the major listing sites' photo storage. */
const CDN_PATTERNS: RegExp[] = [
  /https:\/\/photos\.zillowstatic\.com\/[^\s"'\\<>]+?\.(?:jpg|jpeg|webp|png)/gi,
  /https:\/\/ssl\.cdn-redfin\.com\/[^\s"'\\<>]+?\.(?:jpg|jpeg|webp|png)/gi,
  /https:\/\/[a-z0-9.-]*rdcpix\.com\/[^\s"'\\<>]+?\.(?:jpg|jpeg|webp|png)/gi,
  /https:\/\/[a-z0-9.-]*\.akamaihd\.net\/[^\s"'\\<>]+?\.(?:jpg|jpeg|webp)/gi,
];

/** Reject icons/sprites/logos/pixels that aren't real listing photos. */
export function looksLikeListingPhoto(url: string): boolean {
  if (!/^https?:\/\//i.test(url)) return false;
  if (/\.(svg|gif)(\?|$)/i.test(url)) return false;
  if (/(sprite|logo|icon|avatar|badge|placeholder|pixel|favicon|thumb_blank)/i.test(url))
    return false;
  return (
    /\.(jpe?g|png|webp)(\?|$)/i.test(url) ||
    /(photos?|images?|media|cdn|photo)/i.test(url)
  );
}

/** Decode HTML/JSON escaping commonly seen in embedded URLs. */
function unescapeUrl(u: string): string {
  return u
    .replace(/\\u002F/gi, "/")
    .replace(/\\\//g, "/")
    .replace(/&amp;/g, "&")
    .replace(/\\u0026/gi, "&")
    .trim();
}

/** Recursively collect every `image` value from a parsed JSON-LD node. */
function collectFromJsonLd(node: unknown, out: Set<string>): void {
  if (!node) return;
  if (Array.isArray(node)) {
    for (const item of node) collectFromJsonLd(item, out);
    return;
  }
  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;

  for (const key of ["image", "photo", "contentUrl", "url", "thumbnailUrl"]) {
    const val = obj[key];
    if (typeof val === "string" && /\.(jpe?g|png|webp)/i.test(val)) {
      out.add(unescapeUrl(val));
    } else if (Array.isArray(val)) {
      for (const v of val) {
        if (typeof v === "string") out.add(unescapeUrl(v));
        else collectFromJsonLd(v, out);
      }
    } else if (val && typeof val === "object") {
      collectFromJsonLd(val, out);
    }
  }
  // Walk container keys that commonly nest media.
  for (const key of ["@graph", "mainEntity", "hasPart", "associatedMedia"]) {
    if (obj[key]) collectFromJsonLd(obj[key], out);
  }
}

/** Extract images from all <script type="application/ld+json"> blocks. */
export function extractJsonLd(html: string): string[] {
  const out = new Set<string>();
  const re =
    /<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1].trim();
    try {
      collectFromJsonLd(JSON.parse(raw), out);
    } catch {
      // Some blocks are malformed or template-interpolated; fall back to regex.
      for (const pat of CDN_PATTERNS) {
        for (const hit of raw.match(pat) ?? []) out.add(unescapeUrl(hit));
      }
    }
  }
  return [...out];
}

/** Extract OpenGraph and Twitter image meta tags. */
export function extractMetaImages(html: string): string[] {
  const out = new Set<string>();
  const re =
    /<meta[^>]+(?:property|name)=["'](?:og:image(?::secure_url)?|twitter:image(?::src)?)["'][^>]*>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const content = /content=["']([^"']+)["']/i.exec(m[0]);
    if (content?.[1]) out.add(unescapeUrl(content[1]));
  }
  return [...out];
}

/**
 * Extract any listing-CDN photo URLs found anywhere in the markup. Runs against
 * an unescaped copy of the HTML first, since sites (Zillow, Redfin) embed photo
 * URLs inside JSON blobs with escaped slashes (`\/` or `/`).
 */
export function extractCdnUrls(html: string): string[] {
  const out = new Set<string>();
  const normalized = html.replace(/\\u002F/gi, "/").replace(/\\\//g, "/");
  for (const source of [html, normalized]) {
    for (const pat of CDN_PATTERNS) {
      for (const hit of source.match(pat) ?? []) out.add(unescapeUrl(hit));
    }
  }
  return [...out];
}

/**
 * Run all extractors over a page's HTML and return de-duplicated photo URLs.
 * De-dup is by URL without its query string so different size tokens for the
 * same photo collapse to one.
 */
export function extractImagesFromHtml(html: string): ExtractedImage[] {
  const all = [
    ...extractJsonLd(html),
    ...extractCdnUrls(html),
    ...extractMetaImages(html),
  ];
  const seen = new Set<string>();
  const result: ExtractedImage[] = [];
  for (const url of all) {
    if (!looksLikeListingPhoto(url)) continue;
    const key = url.split("?")[0];
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ url });
  }
  return result;
}

/**
 * Web-Mercator tile maths and stitching.
 *
 * Esri's World Imagery is served as a cached XYZ tile layer — it has no
 * `export` endpoint, so a single request can't be framed on an arbitrary
 * point. At zoom 19 a tile covers about 63 m, which means the property
 * routinely lands near an edge or straddles two tiles. Stitching the
 * surrounding tiles and cropping around the coordinate gives a properly
 * centred image at the source's full resolution.
 */

const TILE_PX = 256;

/** Esri World Imagery — keyless, ~0.25 m/px at z19, generally more current than USGS. */
export const ESRI_TILE_URL =
  "https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile";

/** Fractional tile coordinates for a lat/lon at a given zoom. */
export function tileCoords(lat: number, lon: number, z: number) {
  const n = 2 ** z;
  const x = ((lon + 180) / 360) * n;
  const latRad = (lat * Math.PI) / 180;
  const y = ((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n;
  return { x, y };
}

/** Ground resolution in metres per pixel. */
export function metersPerPixel(lat: number, z: number): number {
  return (156543.03392 * Math.cos((lat * Math.PI) / 180)) / 2 ** z;
}

async function fetchTile(z: number, x: number, y: number): Promise<Buffer | null> {
  try {
    const res = await fetch(`${ESRI_TILE_URL}/${z}/${y}/${x}`, {
      headers: { "User-Agent": "real-estate-photos/0.1" },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch {
    return null;
  }
}

/**
 * Coverage runs out at different zooms in different places — beyond the
 * maximum, Esri serves a flat grey "Map data not yet available" placeholder
 * rather than a 404. Those are nearly uniform, so a very low standard
 * deviation across channels is a reliable tell.
 */
const BLANK_STDEV = 8;

async function looksBlank(
  sharp: (typeof import("sharp"))["default"],
  buf: Buffer,
): Promise<boolean> {
  try {
    const { channels } = await sharp(buf).stats();
    const mean =
      channels.reduce((sum, c) => sum + c.stdev, 0) / (channels.length || 1);
    return mean < BLANK_STDEV;
  } catch {
    return false;
  }
}

/**
 * Stitch a centred aerial view, dropping to a lower zoom when the requested
 * one has no coverage. Returns null when nothing usable came back.
 */
export async function stitchAerial(
  lat: number,
  lon: number,
  z: number,
  size: number,
): Promise<Buffer | null> {
  for (let zoom = z; zoom >= Math.max(15, z - 3); zoom--) {
    const buf = await stitchAt(lat, lon, zoom, size);
    if (buf) return buf;
  }
  return null;
}

async function stitchAt(
  lat: number,
  lon: number,
  z: number,
  size: number,
): Promise<Buffer | null> {
  let sharp: (typeof import("sharp"))["default"];
  try {
    sharp = (await import("sharp")).default;
  } catch {
    return null; // image library not installed — caller falls back
  }

  const { x: xf, y: yf } = tileCoords(lat, lon, z);
  const halfTiles = size / 2 / TILE_PX;
  const x0 = Math.floor(xf - halfTiles);
  const x1 = Math.floor(xf + halfTiles);
  const y0 = Math.floor(yf - halfTiles);
  const y1 = Math.floor(yf + halfTiles);

  const cols = x1 - x0 + 1;
  const rows = y1 - y0 + 1;

  const jobs: Array<Promise<{ buf: Buffer | null; left: number; top: number }>> =
    [];
  for (let ty = y0; ty <= y1; ty++) {
    for (let tx = x0; tx <= x1; tx++) {
      jobs.push(
        fetchTile(z, tx, ty).then((buf) => ({
          buf,
          left: (tx - x0) * TILE_PX,
          top: (ty - y0) * TILE_PX,
        })),
      );
    }
  }
  const tiles = await Promise.all(jobs);
  const present = tiles.filter((t) => t.buf);
  if (present.length === 0) return null;

  const canvas = sharp({
    create: {
      width: cols * TILE_PX,
      height: rows * TILE_PX,
      channels: 3,
      background: { r: 0, g: 0, b: 0 },
    },
  }).composite(present.map((t) => ({ input: t.buf!, left: t.left, top: t.top })));

  // Crop so the requested coordinate sits at the centre of the output.
  const centreX = (xf - x0) * TILE_PX;
  const centreY = (yf - y0) * TILE_PX;
  const left = Math.max(0, Math.round(centreX - size / 2));
  const top = Math.max(0, Math.round(centreY - size / 2));
  const width = Math.min(size, cols * TILE_PX - left);
  const height = Math.min(size, rows * TILE_PX - top);

  const stitched = await canvas.jpeg({ quality: 88 }).toBuffer();
  const cropped = await sharp(stitched)
    .extract({ left, top, width, height })
    .jpeg({ quality: 88 })
    .toBuffer();

  return (await looksBlank(sharp, cropped)) ? null : cropped;
}

import "./env.js";
import express, { type Express } from "express";
import archiver from "archiver";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseQuery, resolveLocation } from "./geocode.js";
import { runProviders } from "./providers/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "..", "public");

const IMG_TIMEOUT = 20000;

/** Fetch a remote image so the browser can display/download it CORS-free. */
async function fetchImage(url: string): Promise<Response> {
  return fetch(url, {
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36",
      Accept: "image/*,*/*",
    },
    signal: AbortSignal.timeout(IMG_TIMEOUT),
  });
}

function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const EXT_BY_TYPE: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * Build the Express app with all routes. Kept separate from the server startup
 * so the same app can run as a local Node server or as a Vercel function.
 */
export function createApp(): Express {
  const app = express();
  app.use(express.json({ limit: "2mb" }));
  app.use(express.static(PUBLIC_DIR));

  /** Search for all photos of a property from an address or listing URL. */
  app.post("/api/search", async (req, res) => {
    const raw = String(req.body?.q ?? "").trim();
    if (!raw) {
      res
        .status(400)
        .json({ error: "Provide an address or listing URL as `q`." });
      return;
    }
    try {
      const query = parseQuery(raw);
      const location = await resolveLocation(query);
      const result = await runProviders(query, location);
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Search failed.",
      });
    }
  });

  /** Image proxy: GET /api/image?url=...&download=1 */
  app.get("/api/image", async (req, res) => {
    const url = String(req.query.url ?? "");
    if (!isHttpUrl(url)) {
      res.status(400).send("Invalid url");
      return;
    }
    try {
      const upstream = await fetchImage(url);
      if (!upstream.ok || !upstream.body) {
        res.status(502).send("Upstream fetch failed");
        return;
      }
      const type = upstream.headers.get("content-type") ?? "image/jpeg";
      res.setHeader("Content-Type", type);
      res.setHeader("Cache-Control", "public, max-age=86400");
      if (req.query.download) {
        const name = String(req.query.name ?? "photo").replace(/[^\w.-]/g, "_");
        res.setHeader("Content-Disposition", `attachment; filename="${name}"`);
      }
      const buf = Buffer.from(await upstream.arrayBuffer());
      res.end(buf);
    } catch {
      res.status(502).send("Fetch error");
    }
  });

  /** Bundle selected photos into a single downloadable zip. */
  app.post("/api/download", async (req, res) => {
    const urls: string[] = Array.isArray(req.body?.urls) ? req.body.urls : [];
    if (urls.length === 0) {
      res.status(400).json({ error: "No urls provided." });
      return;
    }
    res.setHeader("Content-Type", "application/zip");
    res.setHeader(
      "Content-Disposition",
      'attachment; filename="property-photos.zip"',
    );

    const archive = archiver("zip", { zlib: { level: 6 } });
    archive.on("error", () => res.destroy());
    archive.pipe(res);

    let index = 0;
    for (const url of urls.slice(0, 200)) {
      if (!isHttpUrl(url)) continue;
      try {
        const upstream = await fetchImage(url);
        if (!upstream.ok) continue;
        const type = upstream.headers.get("content-type") ?? "image/jpeg";
        const ext = EXT_BY_TYPE[type.split(";")[0]] ?? "jpg";
        const buf = Buffer.from(await upstream.arrayBuffer());
        archive.append(buf, {
          name: `photo-${String(++index).padStart(3, "0")}.${ext}`,
        });
      } catch {
        // skip failures
      }
    }
    await archive.finalize();
  });

  app.get("/api/health", (_req, res) => res.json({ ok: true }));

  return app;
}

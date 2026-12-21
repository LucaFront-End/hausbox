import { gzipSync } from "node:zlib";
import { fetchAllLandingSlugs, SITEMAP_MAX_URLS } from "./_supabase.js";

const SITE_URL = "https://www.hagash.com";

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export default async function handler(req, res) {
  try {
    const slugs = await fetchAllLandingSlugs(SITEMAP_MAX_URLS);
    const today = new Date().toISOString().split("T")[0];

    const seenSlugs = new Set();
    const parts = [
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`,
    ];

    for (const rawSlug of slugs) {
      const slug = String(rawSlug || "").trim();
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const loc = escapeXml(`${SITE_URL}/ciudad/${encodeURIComponent(slug)}`);
      parts.push(`<url><loc>${loc}</loc><lastmod>${today}</lastmod></url>\n`);
    }

    parts.push(`</urlset>`);
    const xml = parts.join("");

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
    res.setHeader("Vary", "Accept-Encoding");

    const acceptEncoding = String((req && req.headers && req.headers["accept-encoding"]) || "");
    if (/\bgzip\b/i.test(acceptEncoding)) {
      const compressed = gzipSync(Buffer.from(xml, "utf8"));
      res.setHeader("Content-Encoding", "gzip");
      return res.status(200).send(compressed);
    }

    return res.status(200).send(xml);
  } catch (error) {
    console.error("[api/sitemap-landings] Supabase sitemap error:", error);
    return res.status(500).send("Error generating dynamic sitemap from Supabase");
  }
}

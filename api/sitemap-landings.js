import { fetchLandingSlugsChunk, SITEMAP_CHUNK_SIZE } from "./_supabase.js";

const SITE_URL = "https://www.hagash.com";

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function parsePageParam(req) {
  if (req && req.query && req.query.page !== undefined) {
    const raw = Array.isArray(req.query.page) ? req.query.page[0] : req.query.page;
    const n = parseInt(String(raw || "1"), 10);
    if (Number.isFinite(n) && n >= 1) return n;
  }
  if (req && req.url) {
    const m = String(req.url).match(/sitemap-landings-(\d+)\.xml/i);
    if (m && m[1]) {
      const n = parseInt(m[1], 10);
      if (Number.isFinite(n) && n >= 1) return n;
    }
    try {
      const u = new URL(req.url, SITE_URL);
      const n = parseInt(u.searchParams.get("page") || "1", 10);
      if (Number.isFinite(n) && n >= 1) return n;
    } catch {}
  }
  return 1;
}

export default async function handler(req, res) {
  try {
    const page = parsePageParam(req);
    const slugs = await fetchLandingSlugsChunk(page, SITEMAP_CHUNK_SIZE);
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
      parts.push(
        `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`
      );
    }

    parts.push(`</urlset>`);

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).send(parts.join(""));
  } catch (error) {
    console.error("[api/sitemap-landings] Supabase sitemap error:", error);
    return res.status(500).send("Error generating dynamic sitemap from Supabase");
  }
}

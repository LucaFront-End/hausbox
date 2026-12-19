import { fetchTotalLandingsCount, SITEMAP_CHUNK_SIZE } from "./_supabase.js";

const SITE_URL = "https://www.hagash.com";

export default async function handler(req, res) {
  const today = new Date().toISOString().split("T")[0];
  let numChunks = 1;

  try {
    const total = await fetchTotalLandingsCount();
    numChunks = Math.max(1, Math.ceil(total / SITEMAP_CHUNK_SIZE));
  } catch (err) {
    console.warn("[api/sitemap] Fallback to 1 landings chunk:", err && err.message ? err.message : err);
  }

  const lines = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    `  <sitemap>`,
    `    <loc>${SITE_URL}/sitemap-static.xml</loc>`,
    `    <lastmod>${today}</lastmod>`,
    `  </sitemap>`,
  ];

  for (let i = 1; i <= numChunks; i++) {
    lines.push(
      `  <sitemap>`,
      `    <loc>${SITE_URL}/sitemap-landings-${i}.xml</loc>`,
      `    <lastmod>${today}</lastmod>`,
      `  </sitemap>`
    );
  }

  lines.push(`</sitemapindex>`);

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
  return res.status(200).send(lines.join("\n"));
}

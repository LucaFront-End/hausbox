const SITE_URL = "https://www.hagash.com";
const WIX_CLIENT_ID = "ad0088f3-624d-4205-aec9-590fd15e74dd";
const WIX_COLLECTION = "LandingsdeCiudad";

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

async function getWixToken() {
  const resp = await fetch("https://www.wixapis.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: WIX_CLIENT_ID, grantType: "anonymous" })
  });
  if (!resp.ok) throw new Error(`OAuth HTTP ${resp.status}`);
  const data = await resp.json();
  return data.access_token;
}

async function fetchAllLandings(token) {
  const allItems = [];
  let cursor = null;
  const maxPages = 50; // Up to 50,000 items

  for (let page = 0; page < maxPages; page++) {
    const query = cursor
      ? { cursorPaging: { limit: 1000, cursor } }
      : { paging: { limit: 1000 } };

    const resp = await fetch("https://www.wixapis.com/wix-data/v2/items/query", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({
        dataCollectionId: WIX_COLLECTION,
        query
      })
    });

    if (!resp.ok) throw new Error(`Wix Data query HTTP ${resp.status}`);
    const data = await resp.json();
    const batch = (data.dataItems || []).map(i => i.data || i);
    allItems.push(...batch);

    const meta = data.pagingMetadata || {};
    if (meta.hasNext && meta.cursors && meta.cursors.next) {
      cursor = meta.cursors.next;
    } else {
      break;
    }
  }

  return allItems;
}

export default async function handler(req, res) {
  try {
    const token = await getWixToken();
    const landings = await fetchAllLandings(token);
    const today = new Date().toISOString().split("T")[0];

    let xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n`;
    const seenSlugs = new Set();

    for (const l of landings) {
      const slug = l && l.slug ? String(l.slug).trim() : "";
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const updated = l._updatedDate && l._updatedDate.$date
        ? l._updatedDate.$date.split("T")[0]
        : today;
      const loc = escapeXml(`${SITE_URL}/ciudad?slug=${encodeURIComponent(slug)}`);

      xml += `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${escapeXml(updated)}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>\n`;
    }

    xml += `</urlset>`;

    res.setHeader("Content-Type", "application/xml; charset=utf-8");
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
    return res.status(200).send(xml);
  } catch (error) {
    console.error("Sitemap generation error:", error);
    return res.status(500).send("Error generating dynamic sitemap");
  }
}

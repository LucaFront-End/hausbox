const SITE_URL = "https://www.hagash.com";
const WIX_CLIENT_ID = "ad0088f3-624d-4205-aec9-590fd15e74dd";
const WIX_COLLECTION = "LandingsdeCiudad";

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

async function fetchLatestLandingDate(token, fallbackDate) {
  try {
    const resp = await fetch("https://www.wixapis.com/wix-data/v2/items/query", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${token}`
      },
      body: JSON.stringify({
        dataCollectionId: WIX_COLLECTION,
        query: {
          sort: [{ fieldName: "_updatedDate", order: "DESC" }],
          paging: { limit: 1 }
        }
      })
    });
    if (!resp.ok) return fallbackDate;
    const data = await resp.json();
    const first = data.dataItems && data.dataItems[0] && (data.dataItems[0].data || data.dataItems[0]);
    const rawDate = first && first._updatedDate && first._updatedDate.$date;
    return rawDate ? rawDate.split("T")[0] : fallbackDate;
  } catch (e) {
    return fallbackDate;
  }
}

export default async function handler(req, res) {
  const today = new Date().toISOString().split("T")[0];
  let landingsLastMod = today;

  try {
    const token = await getWixToken();
    landingsLastMod = await fetchLatestLandingDate(token, today);
  } catch (e) {
    console.warn("[Sitemap Index] Fallback to current date:", e.message || e);
  }

  const xml = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">`,
    `  <sitemap>`,
    `    <loc>${SITE_URL}/sitemap-static.xml</loc>`,
    `    <lastmod>${today}</lastmod>`,
    `  </sitemap>`,
    `  <sitemap>`,
    `    <loc>${SITE_URL}/sitemap-landings.xml</loc>`,
    `    <lastmod>${landingsLastMod}</lastmod>`,
    `  </sitemap>`,
    `</sitemapindex>`
  ].join("\n");

  res.setHeader("Content-Type", "application/xml; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  return res.status(200).send(xml);
}

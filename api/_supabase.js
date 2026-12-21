const DEFAULT_SUPABASE_URL = "https://xhsesjnjikwlzamwxvuh.supabase.co";
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = "sb_publishable_RoMkIeDO7HYK61QAJ8hjKQ_SQXCn-2O";
const DEFAULT_SUPABASE_TABLE = "Landing Dinámicas Principal";
const REQUEST_TIMEOUT_MS = 15000;

export const SITEMAP_CHUNK_SIZE = 5000;
export const SITEMAP_MAX_URLS = 50000;

function getEnv(name) {
  const env = typeof process !== "undefined" && process.env ? process.env : {};
  return String(env[name] || "").trim();
}

export const SUPABASE_URL = (
  getEnv("NEXT_PUBLIC_SUPABASE_URL") ||
  getEnv("VITE_SUPABASE_URL") ||
  getEnv("SUPABASE_URL") ||
  DEFAULT_SUPABASE_URL
).replace(/\/+$/, "");

export const SUPABASE_KEY =
  getEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") ||
  getEnv("VITE_SUPABASE_PUBLISHABLE_KEY") ||
  getEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY") ||
  getEnv("VITE_SUPABASE_ANON_KEY") ||
  getEnv("SUPABASE_ANON_KEY") ||
  DEFAULT_SUPABASE_PUBLISHABLE_KEY;

export const SUPABASE_LANDINGS_TABLE = (
  getEnv("NEXT_PUBLIC_SUPABASE_LANDINGS_TABLE") ||
  getEnv("VITE_SUPABASE_LANDINGS_TABLE") ||
  getEnv("SUPABASE_LANDINGS_TABLE") ||
  DEFAULT_SUPABASE_TABLE
)
  .replace(/^"|"$/g, "")
  .trim();

export function buildSupabaseHeaders(extra = {}) {
  const headers = {
    apikey: SUPABASE_KEY,
    Accept: "application/json",
    ...extra,
  };
  if (SUPABASE_KEY && !SUPABASE_KEY.startsWith("sb_publishable_")) {
    headers.Authorization = `Bearer ${SUPABASE_KEY}`;
  }
  return headers;
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

export function cleanLandingSlug(rawSlug) {
  let decoded = "";
  try {
    decoded = decodeURIComponent(String(rawSlug || "")).trim();
  } catch {
    decoded = String(rawSlug || "").trim();
  }
  return decoded
    .replace(/^https?:\/\/[^/]+/i, "")
    .replace(/^\/?(ciudad|ciudades|zonas|landing)\//i, "")
    .replace(/^\/+|\/+$/g, "")
    .toLowerCase();
}

export function tableBaseUrl() {
  return `${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_LANDINGS_TABLE)}`;
}

export async function fetchLandingBySlug(rawSlug) {
  const slug = cleanLandingSlug(rawSlug);
  if (!slug) return null;

  const base = tableBaseUrl();
  const headers = buildSupabaseHeaders();

  const exactUrl = `${base}?select=*&Slug=eq.${encodeURIComponent(slug)}&limit=1`;
  const exactRes = await fetchWithTimeout(exactUrl, { headers });
  if (!exactRes.ok) {
    throw new Error(`Supabase exact slug query HTTP ${exactRes.status}`);
  }
  const exactRows = await exactRes.json();
  if (Array.isArray(exactRows) && exactRows.length > 0) {
    return exactRows[0];
  }

  const ilikeUrl = `${base}?select=*&Slug=ilike.${encodeURIComponent(slug)}&limit=1`;
  const ilikeRes = await fetchWithTimeout(ilikeUrl, { headers });
  if (!ilikeRes.ok) {
    throw new Error(`Supabase ilike slug query HTTP ${ilikeRes.status}`);
  }
  const ilikeRows = await ilikeRes.json();
  if (Array.isArray(ilikeRows) && ilikeRows.length > 0) {
    return ilikeRows[0];
  }

  return null;
}

export async function fetchTotalLandingsCount() {
  try {
    const rpcRes = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/get_distinct_landings_count`, {
      method: "POST",
      headers: buildSupabaseHeaders({ "Content-Type": "application/json" }),
      body: "{}",
    });
    if (rpcRes.ok) {
      const val = await rpcRes.json();
      const num = parseInt(String(val), 10);
      if (Number.isFinite(num) && num >= 0) return num;
    }
  } catch {}

  const url = `${tableBaseUrl()}?select=id&limit=1`;
  const res = await fetchWithTimeout(url, {
    headers: buildSupabaseHeaders({ Prefer: "count=exact" }),
  });
  if (!res.ok) {
    throw new Error(`Supabase count query HTTP ${res.status}`);
  }
  const contentRange = res.headers.get("content-range") || "";
  const match = contentRange.match(/\/(\d+)$/);
  if (match) return parseInt(match[1], 10);
  const rows = await res.json();
  return Array.isArray(rows) ? rows.length : 0;
}

export async function fetchLandingSlugsChunk(chunkPage = 1, chunkSize = SITEMAP_CHUNK_SIZE) {
  const safePage = Math.max(1, parseInt(String(chunkPage || 1), 10) || 1);
  const startOffset = (safePage - 1) * chunkSize;

  try {
    const rpcRes = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/get_sitemap_slugs_chunk`, {
      method: "POST",
      headers: buildSupabaseHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_limit: chunkSize, p_offset: startOffset }),
    });
    if (rpcRes.ok) {
      const arr = await rpcRes.json();
      if (Array.isArray(arr)) {
        return arr.map((s) => String(s || "").trim()).filter(Boolean);
      }
    }
  } catch {}

  const pageSize = 1000;
  const subPages = Math.ceil(chunkSize / pageSize);
  const base = tableBaseUrl();
  const headers = buildSupabaseHeaders();

  const promises = [];
  for (let i = 0; i < subPages; i++) {
    const offset = startOffset + i * pageSize;
    const url = `${base}?select=Slug&order=id.asc&limit=${pageSize}&offset=${offset}`;
    promises.push(
      fetchWithTimeout(url, { headers }).then(async (res) => {
        if (!res.ok) {
          throw new Error(`Supabase sitemap chunk query HTTP ${res.status} (offset=${offset})`);
        }
        return res.json();
      })
    );
  }

  const batches = await Promise.all(promises);
  const slugs = [];
  for (const batch of batches) {
    if (!Array.isArray(batch)) continue;
    for (const row of batch) {
      const s = row && row.Slug ? String(row.Slug).trim() : "";
      if (s) slugs.push(s);
    }
  }
  return slugs;
}

export async function fetchAllLandingSlugs(maxUrls = SITEMAP_MAX_URLS) {
  const limit = Math.min(Math.max(1, parseInt(String(maxUrls || SITEMAP_MAX_URLS), 10) || SITEMAP_MAX_URLS), SITEMAP_MAX_URLS);

  try {
    const rpcRes = await fetchWithTimeout(`${SUPABASE_URL}/rest/v1/rpc/get_sitemap_slugs_chunk`, {
      method: "POST",
      headers: buildSupabaseHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ p_limit: limit, p_offset: 0 }),
    });
    if (rpcRes.ok) {
      const arr = await rpcRes.json();
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.map((s) => String(s || "").trim()).filter(Boolean);
      }
    }
  } catch {}

  const pageSize = 1000;
  const waveSize = 10;
  const base = tableBaseUrl();
  const headers = buildSupabaseHeaders();
  const uniqueSlugs = new Set();
  let offset = 0;

  while (offset < limit) {
    const remainingPages = Math.ceil((limit - offset) / pageSize);
    const pagesInWave = Math.min(waveSize, remainingPages);
    const promises = [];

    for (let i = 0; i < pagesInWave; i++) {
      const pageOffset = offset + i * pageSize;
      const url = `${base}?select=Slug&order=id.asc&limit=${pageSize}&offset=${pageOffset}`;
      promises.push(
        fetchWithTimeout(url, { headers }).then(async (res) => {
          if (!res.ok) {
            throw new Error(`Supabase sitemap query HTTP ${res.status} (offset=${pageOffset})`);
          }
          return res.json();
        })
      );
    }

    const batches = await Promise.all(promises);
    let reachedEnd = false;
    for (const batch of batches) {
      if (!Array.isArray(batch) || batch.length < pageSize) {
        reachedEnd = true;
      }
      if (!Array.isArray(batch)) continue;
      for (const row of batch) {
        const s = row && row.Slug ? String(row.Slug).trim() : "";
        if (s) uniqueSlugs.add(s);
      }
    }

    if (reachedEnd || uniqueSlugs.size >= limit) break;
    offset += pagesInWave * pageSize;
  }

  return Array.from(uniqueSlugs).sort().slice(0, limit);
}

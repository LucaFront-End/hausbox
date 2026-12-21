import glob
import json
import os
import urllib.parse
import urllib.request
from datetime import datetime
from xml.sax.saxutils import escape as xml_escape

SITE_URL = "https://www.hagash.com"
SUPABASE_URL = os.environ.get(
    "NEXT_PUBLIC_SUPABASE_URL", "https://xhsesjnjikwlzamwxvuh.supabase.co"
).rstrip("/")
SUPABASE_KEY = os.environ.get(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    "sb_publishable_RoMkIeDO7HYK61QAJ8hjKQ_SQXCn-2O",
).strip()
SUPABASE_TABLE = os.environ.get(
    "NEXT_PUBLIC_SUPABASE_LANDINGS_TABLE", "Landing Dinámicas Principal"
).strip()
SITEMAP_MAX_URLS = 50000


def supabase_headers(extra=None):
    headers = {
        "apikey": SUPABASE_KEY,
        "Accept": "application/json",
    }
    if SUPABASE_KEY and not SUPABASE_KEY.startswith("sb_publishable_"):
        headers["Authorization"] = f"Bearer {SUPABASE_KEY}"
    if extra:
        headers.update(extra)
    return headers


def fetch_all_supabase_slugs():
    rpc_url = f"{SUPABASE_URL}/rest/v1/rpc/get_sitemap_slugs_chunk"
    try:
        payload = json.dumps({"p_limit": SITEMAP_MAX_URLS, "p_offset": 0}).encode("utf-8")
        req = urllib.request.Request(
            rpc_url,
            data=payload,
            method="POST",
            headers=supabase_headers({"Content-Type": "application/json"}),
        )
        with urllib.request.urlopen(req, timeout=30) as resp:
            arr = json.loads(resp.read().decode("utf-8"))
        if isinstance(arr, list) and len(arr) > 0:
            return [str(s).strip() for s in arr if str(s or "").strip()]
    except Exception as exc:
        print(f"[WARN] RPC fallback to paginated table fetch: {exc}")

    base = f"{SUPABASE_URL}/rest/v1/{urllib.parse.quote(SUPABASE_TABLE, safe='')}"
    page_size = 1000
    all_slugs = []
    offset = 0

    for _ in range(100):  # up to 100,000 rows
        url = f"{base}?select=Slug&order=id.asc&limit={page_size}&offset={offset}"
        req = urllib.request.Request(url, headers=supabase_headers())
        with urllib.request.urlopen(req, timeout=30) as resp:
            rows = json.loads(resp.read().decode("utf-8"))
        if not rows:
            break
        for row in rows:
            slug = str(row.get("Slug") or "").strip()
            if slug:
                all_slugs.append(slug)
        if len(rows) < page_size:
            break
        offset += page_size

    return all_slugs


def generate_static_sitemap():
    static_pages = [
        {"path": "/", "priority": "1.0", "changefreq": "daily"},
        {"path": "/nosotros", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/precios", "priority": "0.9", "changefreq": "weekly"},
        {"path": "/zonas", "priority": "0.9", "changefreq": "daily"},
        {"path": "/casos-de-exito", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/blog", "priority": "0.8", "changefreq": "weekly"},
        {"path": "/acceso-express", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/cobranza-inteligente", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/comunicacion-avisos", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/comunidad", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/conciliacion-automatizada", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/contabilidad-profesional", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/mensajeria-multicanal", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/pago-mantenimiento", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/reserva-amenidades", "priority": "0.8", "changefreq": "monthly"},
        {"path": "/politica-de-privacidad", "priority": "0.3", "changefreq": "yearly"},
        {"path": "/terminos-y-condiciones", "priority": "0.3", "changefreq": "yearly"},
    ]

    today = datetime.now().strftime("%Y-%m-%d")
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ]
    for page in static_pages:
        xml_lines.extend(
            [
                "  <url>",
                f"    <loc>{SITE_URL}{page['path']}</loc>",
                f"    <lastmod>{today}</lastmod>",
                f"    <changefreq>{page['changefreq']}</changefreq>",
                f"    <priority>{page['priority']}</priority>",
                "  </url>",
            ]
        )
    xml_lines.append("</urlset>")
    with open("sitemap-static.xml", "w", encoding="utf-8") as f:
        f.write("\n".join(xml_lines))
    print(f"[OK] sitemap-static.xml generated with {len(static_pages)} static pages.")


def generate_landings_sitemap():
    print(f"Fetching live slugs from Supabase table '{SUPABASE_TABLE}'...")
    raw_slugs = fetch_all_supabase_slugs()
    slugs = sorted(set(raw_slugs))[:SITEMAP_MAX_URLS]
    print(f"Fetched {len(raw_slugs)} rows ({len(slugs)} globally unique slugs) from Supabase.")

    # Clean retired chunk files
    for old_file in glob.glob("sitemap-landings-*.xml"):
        os.remove(old_file)
        print(f"[REMOVED] {old_file}")

    today = datetime.now().strftime("%Y-%m-%d")
    seen = set()
    parts = [
        '<?xml version="1.0" encoding="UTF-8"?>\n',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n',
    ]
    for slug in slugs:
        if not slug or slug in seen:
            continue
        seen.add(slug)
        loc = xml_escape(f"{SITE_URL}/ciudad/{urllib.parse.quote(slug, safe='')}")
        parts.append(f"<url><loc>{loc}</loc><lastmod>{today}</lastmod></url>\n")
    parts.append("</urlset>")

    xml_content = "".join(parts)
    with open("sitemap-landings.xml", "w", encoding="utf-8") as f:
        f.write(xml_content)
    size_mb = os.path.getsize("sitemap-landings.xml") / (1024 * 1024)
    print(f"[OK] sitemap-landings.xml generated with {len(seen)} URLs ({size_mb:.2f} MB).")
    return len(seen)


def generate_sitemap_index():
    today = datetime.now().strftime("%Y-%m-%d")
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <sitemap>",
        f"    <loc>{SITE_URL}/sitemap-static.xml</loc>",
        f"    <lastmod>{today}</lastmod>",
        "  </sitemap>",
        "  <sitemap>",
        f"    <loc>{SITE_URL}/sitemap-landings.xml</loc>",
        f"    <lastmod>{today}</lastmod>",
        "  </sitemap>",
        "</sitemapindex>",
    ]
    with open("sitemap.xml", "w", encoding="utf-8") as f:
        f.write("\n".join(xml_lines))
    print("[OK] sitemap.xml generated referencing sitemap-static.xml and sitemap-landings.xml.")


if __name__ == "__main__":
    generate_static_sitemap()
    generate_landings_sitemap()
    generate_sitemap_index()

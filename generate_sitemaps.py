import glob
import json
import math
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
SITEMAP_CHUNK_SIZE = 5000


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


def generate_landings_sitemaps():
    print(f"Fetching live slugs from Supabase table '{SUPABASE_TABLE}'...")
    raw_slugs = fetch_all_supabase_slugs()
    slugs = sorted(set(raw_slugs))
    print(f"Fetched {len(raw_slugs)} rows ({len(slugs)} globally unique slugs) from Supabase.")

    # Clean old chunk files and legacy single Wix sitemap-landings.xml
    for old_file in glob.glob("sitemap-landings-*.xml"):
        os.remove(old_file)
    if os.path.exists("sitemap-landings.xml"):
        os.remove("sitemap-landings.xml")

    today = datetime.now().strftime("%Y-%m-%d")
    num_chunks = max(1, math.ceil(len(slugs) / SITEMAP_CHUNK_SIZE))
    total_written = 0

    for chunk_idx in range(num_chunks):
        start = chunk_idx * SITEMAP_CHUNK_SIZE
        end = start + SITEMAP_CHUNK_SIZE
        batch = slugs[start:end]
        seen = set()
        xml_lines = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        ]
        for slug in batch:
            if not slug or slug in seen:
                continue
            seen.add(slug)
            loc = xml_escape(f"{SITE_URL}/ciudad/{urllib.parse.quote(slug, safe='')}")
            xml_lines.extend(
                [
                    "  <url>",
                    f"    <loc>{loc}</loc>",
                    f"    <lastmod>{today}</lastmod>",
                    "    <changefreq>weekly</changefreq>",
                    "    <priority>0.8</priority>",
                    "  </url>",
                ]
            )
            total_written += 1
        xml_lines.append("</urlset>")
        filename = f"sitemap-landings-{chunk_idx + 1}.xml"
        with open(filename, "w", encoding="utf-8") as f:
            f.write("\n".join(xml_lines))
        print(f"[OK] {filename} generated with {len(seen)} URLs.")

    return num_chunks, total_written


def generate_sitemap_index(num_chunks):
    today = datetime.now().strftime("%Y-%m-%d")
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        "  <sitemap>",
        f"    <loc>{SITE_URL}/sitemap-static.xml</loc>",
        f"    <lastmod>{today}</lastmod>",
        "  </sitemap>",
    ]
    for i in range(1, num_chunks + 1):
        xml_lines.extend(
            [
                "  <sitemap>",
                f"    <loc>{SITE_URL}/sitemap-landings-{i}.xml</loc>",
                f"    <lastmod>{today}</lastmod>",
                "  </sitemap>",
            ]
        )
    xml_lines.append("</sitemapindex>")
    with open("sitemap.xml", "w", encoding="utf-8") as f:
        f.write("\n".join(xml_lines))
    print(f"[OK] sitemap.xml generated referencing static + {num_chunks} landing sitemaps.")


if __name__ == "__main__":
    generate_static_sitemap()
    chunks, _ = generate_landings_sitemaps()
    generate_sitemap_index(chunks)

import urllib.request
import urllib.parse
import json
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape as xml_escape
from xml.dom import minidom
from datetime import datetime

SITE_URL = "https://www.hagash.com"
WIX_CLIENT_ID = "ad0088f3-624d-4205-aec9-590fd15e74dd"
WIX_COLLECTION = "LandingsdeCiudad"

def get_wix_token():
    url = "https://www.wixapis.com/oauth2/token"
    payload = json.dumps({"clientId": WIX_CLIENT_ID, "grantType": "anonymous"}).encode('utf-8')
    req = urllib.request.Request(url, data=payload, headers={'Content-Type': 'application/json'})
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode('utf-8'))
        return data['access_token']

def fetch_all_cms_landings(token):
    url = "https://www.wixapis.com/wix-data/v2/items/query"
    all_items = []
    cursor = None
    for _ in range(50):
        query = {"cursorPaging": {"limit": 1000, "cursor": cursor}} if cursor else {"paging": {"limit": 1000}}
        body = json.dumps({
            "dataCollectionId": WIX_COLLECTION,
            "query": query,
            "includeReferencedItems": []
        }).encode('utf-8')
        req = urllib.request.Request(url, data=body, headers={
            'Content-Type': 'application/json',
            'Authorization': f'Bearer {token}'
        })
        with urllib.request.urlopen(req) as resp:
            data = json.loads(resp.read().decode('utf-8'))
            items = data.get('dataItems', [])
            all_items.extend([item.get('data', item) for item in items])
            meta = data.get('pagingMetadata', {})
            if meta.get('hasNext') and meta.get('cursors', {}).get('next'):
                cursor = meta['cursors']['next']
            else:
                break
    return all_items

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
        {"path": "/terminos-y-condiciones", "priority": "0.3", "changefreq": "yearly"}
    ]
    
    today = datetime.now().strftime('%Y-%m-%d')
    
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    ]
    
    for page in static_pages:
        loc = f"{SITE_URL}{page['path']}"
        xml_lines.append('  <url>')
        xml_lines.append(f'    <loc>{loc}</loc>')
        xml_lines.append(f'    <lastmod>{today}</lastmod>')
        xml_lines.append(f'    <changefreq>{page["changefreq"]}</changefreq>')
        xml_lines.append(f'    <priority>{page["priority"]}</priority>')
        xml_lines.append('  </url>')
        
    xml_lines.append('</urlset>')
    
    content = '\n'.join(xml_lines)
    with open('sitemap-static.xml', 'w', encoding='utf-8') as f:
        f.write(content)
    print(f"[OK] sitemap-static.xml generated with {len(static_pages)} static pages.")

def generate_landings_sitemap():
    print("Fetching live CMS items from Wix REST API...")
    token = get_wix_token()
    landings = fetch_all_cms_landings(token)
    print(f"Fetched {len(landings)} items from Wix CMS.")
    
    today = datetime.now().strftime('%Y-%m-%d')
    
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    ]
    
    valid_count = 0
    seen_slugs = set()
    max_lastmod = ""
    for l in landings:
        raw_slug = l.get('slug')
        slug = str(raw_slug).strip() if raw_slug else ""
        if not slug or slug in seen_slugs:
            continue
        seen_slugs.add(slug)

        # Format updated date if available
        updated = l.get('_updatedDate', {}).get('$date') if isinstance(l.get('_updatedDate'), dict) else None
        lastmod = updated[:10] if updated else today
        if lastmod > max_lastmod:
            max_lastmod = lastmod

        loc = xml_escape(f"{SITE_URL}/ciudad/{urllib.parse.quote(slug, safe='')}")
        xml_lines.append('  <url>')
        xml_lines.append(f'    <loc>{loc}</loc>')
        xml_lines.append(f'    <lastmod>{xml_escape(lastmod)}</lastmod>')
        xml_lines.append('    <changefreq>weekly</changefreq>')
        xml_lines.append('    <priority>0.8</priority>')
        xml_lines.append('  </url>')
        valid_count += 1

    xml_lines.append('</urlset>')

    content = '\n'.join(xml_lines)
    with open('sitemap-landings.xml', 'w', encoding='utf-8') as f:
        f.write(content)
    print(f"[OK] sitemap-landings.xml generated dynamically from Wix CMS with {valid_count} landings.")
    return max_lastmod or today

def generate_sitemap_index(landings_lastmod=None):
    today = datetime.now().strftime('%Y-%m-%d')
    landings_date = landings_lastmod or today
    xml_lines = [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
        '  <sitemap>',
        f'    <loc>{SITE_URL}/sitemap-static.xml</loc>',
        f'    <lastmod>{today}</lastmod>',
        '  </sitemap>',
        '  <sitemap>',
        f'    <loc>{SITE_URL}/sitemap-landings.xml</loc>',
        f'    <lastmod>{landings_date}</lastmod>',
        '  </sitemap>',
        '</sitemapindex>'
    ]
    content = '\n'.join(xml_lines)
    with open('sitemap.xml', 'w', encoding='utf-8') as f:
        f.write(content)
    print("[OK] sitemap.xml (Sitemap Index) generated pointing to sitemap-static.xml and sitemap-landings.xml.")

if __name__ == '__main__':
    generate_static_sitemap()
    latest_landings_mod = generate_landings_sitemap()
    generate_sitemap_index(latest_landings_mod)

export default function handler(req, res) {
  const raw = (req.query && (req.query.slug || req.query.c || req.query.ciudad)) || "";
  const slug = String(Array.isArray(raw) ? raw[0] : raw).trim().toLowerCase();
  if (slug) {
    res.setHeader("Cache-Control", "public, s-maxage=86400");
    res.setHeader("Location", `/ciudad/${encodeURIComponent(slug)}`);
    return res.status(308).end();
  }
  res.setHeader("Location", "/zonas");
  return res.status(302).end();
}

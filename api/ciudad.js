import { CIUDAD_HTML } from "./_ciudad-template.js";

const SITE_URL = "https://www.hagash.com";
const WIX_CLIENT_ID = "ad0088f3-624d-4205-aec9-590fd15e74dd";
const WIX_COLLECTION = "LandingsdeCiudad";
const WIX_OAUTH_URL = "https://www.wixapis.com/oauth2/token";
const WIX_DATA_URL = "https://www.wixapis.com/wix-data/v2/items/query";
const WIX_TIMEOUT_MS = 8000;

let cachedToken = null;
let tokenExpiry = 0;

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function escapeAttr(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function safeJsonForScript(obj) {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
}

function getField(obj, ...keys) {
  if (!obj) return "";
  for (const k of keys) {
    if (obj[k] !== undefined && obj[k] !== null && obj[k] !== "") {
      return String(obj[k]);
    }
  }
  return "";
}

function extractFields(item) {
  return {
    slug: getField(item, "slug", "_id"),
    keyword: getField(item, "title", "titulo", "Titulo"),
    fraseDeBusqueda: getField(item, "fraseDeBusqueda", "frase_de_busqueda", "frase"),
    tituloPagina: getField(item, "tituloPgina", "tituloPagina", "titulo_pagina"),
    excerptPagina: getField(item, "excerptPgina", "excerptPagina", "excerpt_pagina"),
    tituloSeo: getField(item, "tituloSeo", "titulo_seo", "Titulo SEO"),
    metadescripcionSeo: getField(item, "metadescripcinSeo", "metadescripcionSeo", "metadescripcion_seo"),
    parrafoSeo: getField(item, "parrafoDeSeo", "prrafoDeSeo", "parrafoSeo", "parrafo_de_seo"),
    whatsapp: getField(
      item,
      "urlDeWhatsapp",
      "urlDeWhatsApp",
      "url_de_whatsapp",
      "urlwhatsapp",
      "urlWhatsApp",
      "whatsappPersonalizado",
      "whatsapp_personalizado",
      "whatsapp"
    ),
    ciudadOEstado: getField(item, "ciudadOEstado", "ciudad_o_estado", "ciudad"),
    pais: getField(item, "pas", "pais", "País"),
  };
}

function computeZona(f) {
  const c = (f.ciudadOEstado || "").trim();
  const p = (f.pais || "").trim();
  if (
    c &&
    p &&
    c.toLowerCase() !== p.toLowerCase() &&
    p.toLowerCase() !== "méxico" &&
    p.toLowerCase() !== "mexico"
  ) {
    return `${c}, ${p}`;
  }
  return c || p || "México";
}

function buildDynamicFaqs(frase, zona) {
  return [
    {
      q: `¿Qué soluciones ofrece HAGASH relacionadas con ${frase} en ${zona}?`,
      a: `En HAGASH ofrecemos soluciones digitales relacionadas con ${frase} en ${zona}, diseñadas para simplificar la administración de condominios, privadas y fraccionamientos. Nuestra plataforma permite centralizar la cobranza, los pagos de mantenimiento, el control de visitas y la comunicación con residentes desde un mismo sistema.`,
    },
    {
      q: `¿Qué beneficios ofrece HAGASH para quienes buscan ${frase} en ${zona}?`,
      a: `Con HAGASH puedes reducir las tareas administrativas, automatizar procesos, mejorar la organización financiera y facilitar la comunicación entre administradores y residentes. Nuestras soluciones relacionadas con ${frase} en ${zona} están orientadas a mejorar la eficiencia operativa de las comunidades residenciales.`,
    },
    {
      q: `¿Qué tipos de desarrollos residenciales pueden utilizar las soluciones de ${frase} en ${zona}?`,
      a: `HAGASH está dirigido a condominios verticales, edificios residenciales, privadas, fraccionamientos, conjuntos habitacionales, comités vecinales y empresas administradoras de propiedades. Si buscas ${frase} en ${zona}, nuestra plataforma puede adaptarse a las necesidades administrativas y operativas de tu comunidad.`,
    },
    {
      q: `¿Cómo ayuda HAGASH a automatizar los procesos relacionados con ${frase} en ${zona}?`,
      a: `HAGASH permite digitalizar procesos como el registro de pagos, la administración de cuotas de mantenimiento, el control de visitas y el envío de avisos a residentes. Mediante nuestras soluciones relacionadas con ${frase} en ${zona}, puedes reducir el uso de hojas de cálculo y centralizar la información administrativa de tu comunidad.`,
    },
    {
      q: `¿HAGASH permite mejorar la seguridad residencial mediante soluciones relacionadas con ${frase} en ${zona}?`,
      a: `Sí. HAGASH cuenta con herramientas digitales para gestionar visitas, registrar accesos y facilitar la comunicación entre residentes, administradores y personal de vigilancia. Si buscas ${frase} en ${zona}, nuestra plataforma puede contribuir a mejorar la organización y el control de los accesos de tu comunidad residencial.`,
    },
    {
      q: `¿Las soluciones de HAGASH relacionadas con ${frase} en ${zona} son fáciles de utilizar?`,
      a: `HAGASH está diseñado para facilitar la administración residencial mediante una plataforma intuitiva y accesible. Los administradores y residentes pueden consultar información y realizar diferentes actividades según sus permisos. Nuestro objetivo es simplificar la adopción de soluciones relacionadas con ${frase} en ${zona}, sin necesidad de conocimientos técnicos avanzados.`,
    },
    {
      q: `¿Cuánto cuestan las soluciones de HAGASH relacionadas con ${frase} en ${zona}?`,
      a: `El costo de las soluciones relacionadas con ${frase} en ${zona} puede variar según el número de viviendas, las características del desarrollo residencial y las funcionalidades requeridas. Contacta a HAGASH para conocer las opciones comerciales disponibles y solicitar una propuesta personalizada para tu condominio, privada o fraccionamiento.`,
    },
    {
      q: `¿Cómo solicitar una demostración de HAGASH relacionada con ${frase} en ${zona}?`,
      a: `Si estás buscando ${frase} en ${zona}, puedes contactar directamente a nuestro equipo de HAGASH mediante WhatsApp y solicitar una demostración de nuestra plataforma. Conoce nuestras funcionalidades y descubre cómo podemos ayudarte a digitalizar y optimizar la administración de tu comunidad residencial.`,
    },
  ];
}

function humanizeSlug(slug) {
  const words = String(slug || "")
    .replace(/[-_]+/g, " ")
    .trim();
  if (!words) return "Software para administrar condominios en México";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

async function fetchWithTimeout(url, options) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WIX_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function getWixToken() {
  const now = Date.now();
  if (cachedToken && now < tokenExpiry) {
    return cachedToken;
  }
  const resp = await fetchWithTimeout(WIX_OAUTH_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ clientId: WIX_CLIENT_ID, grantType: "anonymous" }),
  });
  if (!resp.ok) throw new Error(`Wix OAuth HTTP ${resp.status}`);
  const data = await resp.json();
  cachedToken = data.access_token;
  tokenExpiry = now + 50 * 60 * 1000;
  return cachedToken;
}

async function queryWixBySlug(slugValue) {
  let token = await getWixToken();
  const doQuery = (tok) =>
    fetchWithTimeout(WIX_DATA_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tok}`,
      },
      body: JSON.stringify({
        dataCollectionId: WIX_COLLECTION,
        query: {
          filter: { slug: { $eq: slugValue } },
          paging: { limit: 1 },
        },
        includeReferencedItems: [],
      }),
    });

  let resp = await doQuery(token);
  if (resp.status === 401 || resp.status === 403) {
    cachedToken = null;
    tokenExpiry = 0;
    token = await getWixToken();
    resp = await doQuery(token);
  }
  if (!resp.ok) throw new Error(`Wix Data API HTTP ${resp.status}`);
  const data = await resp.json();
  if (!data.dataItems || data.dataItems.length === 0) return null;
  return data.dataItems[0].data || data.dataItems[0];
}

function replaceMetaById(html, id, attrName, newVal) {
  const re = new RegExp(`(<meta\\b[^>]*\\bid="${id}"[^>]*\\b${attrName}=")([^"]*)("[^>]*>)`, "i");
  return html.replace(re, (_m, pre, _old, post) => `${pre}${escapeAttr(newVal)}${post}`);
}

function replaceLinkHrefById(html, id, newHref) {
  const re = new RegExp(`(<link\\b[^>]*\\bid="${id}"[^>]*\\bhref=")([^"]*)("[^>]*>)`, "i");
  return html.replace(re, (_m, pre, _old, post) => `${pre}${escapeAttr(newHref)}${post}`);
}

function replaceElementHrefByDataCms(html, cmsKey, newHref) {
  const re = new RegExp(`(<a\\b[^>]*\\bdata-cms="${cmsKey}"[^>]*\\bhref=")([^"]*)("[^>]*>)`, "i");
  if (re.test(html)) {
    return html.replace(re, (_m, pre, _old, post) => `${pre}${escapeAttr(newHref)}${post}`);
  }
  const reBefore = new RegExp(`(<a\\b[^>]*\\bhref=")([^"]*)("[^>]*\\bdata-cms="${cmsKey}"[^>]*>)`, "i");
  return html.replace(reBefore, (_m, pre, _old, post) => `${pre}${escapeAttr(newHref)}${post}`);
}

function renderLandingHtml(baseHtml, rawItem, f, options = {}) {
  const slug = (f.slug || options.fallbackSlug || "").trim();
  const zona = computeZona(f);
  const frase = (f.fraseDeBusqueda || f.keyword || "software para administrar condominios").trim();

  const seoTitle =
    f.tituloSeo ||
    `${f.tituloPagina || humanizeSlug(slug)} | Hagash Software para Condominios`;
  const seoDesc =
    f.metadescripcionSeo ||
    `Hagash, el Software para Condominios #1 en México. Soluciones de ${frase} en ${zona} con cobranza, pagos en línea y control residencial inteligente.`;
  const canonicalUrl = slug
    ? `${SITE_URL}/ciudad/${encodeURIComponent(slug)}`
    : `${SITE_URL}/ciudad`;

  const h1Text = f.tituloPagina || humanizeSlug(slug);
  const excerptText =
    f.excerptPagina ||
    `Hagash simplifica la administración de condominios con cobranza inteligente, pagos en línea y control de accesos en ${zona}.`;
  const badgeText = f.ciudadOEstado ? `📍 ${zona}` : "📍 Software #1 en México";
  const parrafo =
    f.parrafoSeo ||
    `Si buscas ${frase} en ${zona}, HAGASH te ayuda a digitalizar la gestión de tu comunidad residencial. La plataforma está orientada a centralizar la administración, los pagos y la comunicación con residentes, facilitando la coordinación entre administradores y residentes.`;

  const faqs = buildDynamicFaqs(frase, zona);
  const faqSchema = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faqs.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.a,
      },
    })),
  };

  let html = baseHtml;

  /* 1. <title>, <meta description>, canonical, OpenGraph, Twitter */
  html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(seoTitle)}</title>`);
  html = html.replace(
    /(<meta\b[^>]*\bname="description"[^>]*\bcontent=")([^"]*)("[^>]*>)/i,
    (_m, pre, _old, post) => `${pre}${escapeAttr(seoDesc)}${post}`
  );
  html = replaceLinkHrefById(html, "cms-canonical", canonicalUrl);
  html = replaceMetaById(html, "cms-og-title", "content", seoTitle);
  html = replaceMetaById(html, "cms-og-description", "content", seoDesc);
  html = replaceMetaById(html, "cms-og-url", "content", canonicalUrl);
  html = replaceMetaById(html, "cms-twitter-title", "content", seoTitle);
  html = replaceMetaById(html, "cms-twitter-description", "content", seoDesc);

  /* 2. Hero badge, H1 (visible: opacity:1), and excerpt (visible: opacity:1) */
  html = html.replace(
    /(<div\b[^>]*\bdata-cms="badge"[^>]*>)[\s\S]*?(<\/div>)/i,
    (_m, open, close) => `${open}\n          ${escapeHtml(badgeText)}\n        ${close}`
  );
  html = html.replace(
    /<h1([^>]*\bdata-cms="tituloPagina"[^>]*)><\/h1>/i,
    (_m, attrs) => `<h1${attrs.replace(/opacity:\s*0\b/i, "opacity:1")}>${escapeHtml(h1Text)}</h1>`
  );
  html = html.replace(
    /<p([^>]*\bdata-cms="excerptPagina"[^>]*)><\/p>/i,
    (_m, attrs) => `<p${attrs.replace(/opacity:\s*0\b/i, "opacity:1")}>${escapeHtml(excerptText)}</p>`
  );

  /* 3. SEO Editorial Band */
  html = html.replace(
    /(<div\b[^>]*\bdata-cms="seoParrafoBadge"[^>]*>)[\s\S]*?(<\/div>)/i,
    (_m, open, close) =>
      `${open}<span class="seo-band-dot"></span><span>Cobertura en ${escapeHtml(zona)}</span>${close}`
  );
  html = html.replace(
    /(<h2\b[^>]*\bdata-cms="seoParrafoTitle"[^>]*>)[\s\S]*?(<\/h2>)/i,
    (_m, open, close) =>
      `${open}Gestión residencial inteligente en <span class="serif seo-band-accent">${escapeHtml(zona)}</span>${close}`
  );
  html = html.replace(
    /(<p\b[^>]*\bdata-cms="parrafoSeo"[^>]*>)[\s\S]*?(<\/p>)/i,
    (_m, open, close) => `${open}${escapeHtml(parrafo)}${close}`
  );
  html = html.replace(
    /(<span\b[^>]*\bdata-cms="seoMapFooterZone"[^>]*>)[\s\S]*?(<\/span>)/i,
    (_m, open, close) => `${open}${escapeHtml(`${zona} · Cobertura Digital Hagash`)}${close}`
  );

  /* 4. FAQs (H2 + 8 items + JSON-LD in <head>) */
  html = html.replace(
    /(<h2\b[^>]*\bdata-cms="faqHeading"[^>]*>)[\s\S]*?(<\/h2>)/i,
    (_m, open, close) => `${open}${escapeHtml(`Preguntas frecuentes sobre ${frase} en ${zona}`)}${close}`
  );
  for (let i = 0; i < faqs.length; i++) {
    const idx = i + 1;
    const qRe = new RegExp(`(<span\\b[^>]*\\bdata-cms-faq-q="${idx}"[^>]*>)[\\s\\S]*?(<\\/span>)`, "i");
    const aRe = new RegExp(`(<p\\b[^>]*\\bdata-cms-faq-a="${idx}"[^>]*>)[\\s\\S]*?(<\\/p>)`, "i");
    html = html.replace(qRe, (_m, open, close) => `${open}${escapeHtml(faqs[i].q)}${close}`);
    html = html.replace(aRe, (_m, open, close) => `${open}${escapeHtml(faqs[i].a)}${close}`);
  }

  /* 5. Dynamic CTA + WhatsApp links (with SW- prefix) */
  html = html.replace(
    /(<h2\b[^>]*\bdata-cms="ctaHeading"[^>]*>)[\s\S]*?(<\/h2>)/i,
    (_m, open, close) => `${open}${escapeHtml(`¿Buscas ${frase} en ${zona}?`)}${close}`
  );
  html = html.replace(
    /(<p\b[^>]*\bdata-cms="ctaDesc"[^>]*>)[\s\S]*?(<\/p>)/i,
    (_m, open, close) =>
      `${open}${escapeHtml(
        `Transforma la administración de tu comunidad residencial con HAGASH. Descubre nuestras soluciones relacionadas con ${frase} en ${zona} y simplifica la cobranza, el control de accesos, la comunicación y la gestión de residentes desde una misma plataforma.`
      )}${close}`
  );

  if (f.whatsapp) {
    html = html.replace(
      /href="https:\/\/api\.whatsapp\.com\/send\/\?phone=5215574374431[^"]*"/gi,
      () => `href="${escapeAttr(f.whatsapp)}"`
    );
  }

  const demoWa =
    f.whatsapp ||
    `https://wa.me/525574374431?text=${encodeURIComponent(
      `SW- Hola quisiera solicitar una demostración de ${frase} en ${zona}`
    )}`;
  const priceWa = `https://wa.me/525574374431?text=${encodeURIComponent(
    `SW- Hola quisiera consultar precios de ${frase} en ${zona}`
  )}`;
  html = replaceElementHrefByDataCms(html, "ctaPrimaryBtn", demoWa);
  html = replaceElementHrefByDataCms(html, "ctaSecondaryBtn", priceWa);

  /* 6. Inject FAQPage JSON-LD (and noindex for 404) into <head> */
  let headInject = `  <script type="application/ld+json" id="cms-faq-schema">${safeJsonForScript(faqSchema)}</script>\n`;
  if (options.notFound) {
    headInject = `  <meta name="robots" content="noindex, follow" />\n${headInject}`;
  }
  html = html.replace(/(?=<\/head>)/i, () => headInject);

  /* 7. Inject SSR payload before wix-integration.js so client hydrates in 0ms without duplicate API call */
  if (rawItem) {
    const ssrScript = `<script id="hagash-ssr-data">window.__HAGASH_SSR_ITEM__ = ${safeJsonForScript(rawItem)};</script>\n  `;
    html = html.replace(/(?=<script\b[^>]*src="\/js\/wix-integration\.js)/i, () => ssrScript);
  }

  return html;
}

export default async function handler(req, res) {
  let rawSlug = "";
  if (req && req.query && req.query.slug) {
    rawSlug = Array.isArray(req.query.slug) ? req.query.slug[0] : req.query.slug;
  } else if (req && req.url) {
    const pathname = req.url.split("?")[0] || "";
    const match = pathname.match(/^\/ciudad\/([^/?#]+)/i);
    if (match && match[1]) rawSlug = match[1];
  }

  let decoded = "";
  try {
    decoded = decodeURIComponent(String(rawSlug || "")).trim();
  } catch {
    decoded = String(rawSlug || "").trim();
  }
  const normalizedSlug = decoded.toLowerCase();

  res.setHeader("Content-Type", "text/html; charset=utf-8");

  if (!normalizedSlug || normalizedSlug === "index" || normalizedSlug.endsWith(".html")) {
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(CIUDAD_HTML);
  }

  try {
    let rawItem = await queryWixBySlug(normalizedSlug);
    if (!rawItem && decoded !== normalizedSlug) {
      rawItem = await queryWixBySlug(decoded);
    }

    if (!rawItem) {
      const notFoundFields = {
        slug: normalizedSlug,
        keyword: humanizeSlug(normalizedSlug),
        fraseDeBusqueda: humanizeSlug(normalizedSlug).toLowerCase(),
        tituloPagina: humanizeSlug(normalizedSlug),
        excerptPagina:
          "Hagash es la plataforma #1 para administración de condominios, privadas y fraccionamientos en México.",
        tituloSeo: `${humanizeSlug(normalizedSlug)} | Hagash Software para Condominios`,
        metadescripcionSeo:
          "Conoce Hagash: software para administrar condominios, cobranza inteligente, pagos en línea y control de accesos.",
        parrafoSeo: "",
        whatsapp: "",
        ciudadOEstado: "",
        pais: "México",
      };
      const html404 = renderLandingHtml(CIUDAD_HTML, null, notFoundFields, {
        notFound: true,
        fallbackSlug: normalizedSlug,
      });
      res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
      return res.status(404).send(html404);
    }

    const fields = extractFields(rawItem);
    const rendered = renderLandingHtml(CIUDAD_HTML, rawItem, fields, {
      fallbackSlug: normalizedSlug,
    });
    res.setHeader("Cache-Control", "public, s-maxage=3600, stale-while-revalidate=86400");
    return res.status(200).send(rendered);
  } catch (err) {
    console.error("[api/ciudad] Wix query failed, returning fallback HTML:", err && err.message ? err.message : err);
    const fallbackFields = {
      slug: normalizedSlug,
      keyword: humanizeSlug(normalizedSlug),
      fraseDeBusqueda: humanizeSlug(normalizedSlug).toLowerCase(),
      tituloPagina: humanizeSlug(normalizedSlug),
      excerptPagina:
        "Hagash simplifica la administración de condominios con cobranza inteligente, pagos en línea y control de accesos.",
      tituloSeo: `${humanizeSlug(normalizedSlug)} | Hagash Software para Condominios`,
      metadescripcionSeo:
        "Hagash, el Software para Condominios #1 en México. Automatiza la cobranza, pagos en línea y administración residencial.",
      parrafoSeo: "",
      whatsapp: "",
      ciudadOEstado: "",
      pais: "México",
    };
    const fallbackHtml = renderLandingHtml(CIUDAD_HTML, null, fallbackFields, {
      fallbackSlug: normalizedSlug,
    });
    res.setHeader("Cache-Control", "public, s-maxage=15, stale-while-revalidate=60");
    return res.status(200).send(fallbackHtml);
  }
}

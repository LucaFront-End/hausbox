/**
 * Hagash — Motor Dinámico Supabase (Landings SEO + Hub /zonas)
 *
 * Arquitectura (estilo Arxem):
 *   - Landings /ciudad/<slug>: hidratación instantánea 0ms desde SSR (window.__HAGASH_SSR_ITEM__),
 *     fallback en vivo desde Supabase PostgREST y refresco silencioso al enfocar pestaña.
 *   - Hub /zonas: paginación real en servidor (24 por página), filtro por los 32 estados
 *     + "México", búsqueda multi-columna con índices GIN pg_trgm y sincronización en URL.
 *   - Leads / Consultas (ConsultasWeb): preserva window.sendFormToFormSubmit y
 *     window.submitInquiryToWix intactos.
 */
(function () {
  'use strict';

  /* ─── CONFIG SUPABASE (Landings Dinámicas) ───────────────── */
  var SUPABASE_URL = 'https://xhsesjnjikwlzamwxvuh.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_RoMkIeDO7HYK61QAJ8hjKQ_SQXCn-2O';
  var SUPABASE_TABLE = 'Landing Dinámicas Principal';
  var SUPABASE_BASE = SUPABASE_URL + '/rest/v1/' + encodeURIComponent(SUPABASE_TABLE);

  /* ─── CONFIG WIX (Solo fallback de ConsultasWeb / Leads) ─── */
  var WIX_CLIENT_ID = 'ad0088f3-624d-4205-aec9-590fd15e74dd';
  var WIX_OAUTH_URL = 'https://www.wixapis.com/oauth2/token';
  var _cachedToken = null;
  var _tokenExpiry = 0;

  var MEXICAN_STATES = [
    'Ciudad de México', 'Estado de México', 'Jalisco', 'Nuevo León',
    'Baja California', 'Guanajuato', 'Quintana Roo', 'Morelos',
    'Puebla', 'Baja California Sur', 'Coahuila', 'Veracruz',
    'Guerrero', 'Hidalgo', 'Michoacán', 'Oaxaca',
    'Tamaulipas', 'Querétaro', 'Sinaloa', 'Sonora',
    'Chiapas', 'Chihuahua', 'Nayarit', 'Yucatán',
    'Tlaxcala', 'Campeche', 'Colima', 'Durango',
    'San Luis Potosí', 'Tabasco', 'Zacatecas', 'Aguascalientes',
    'México'
  ];

  function buildSupabaseHeaders(extra) {
    var headers = {
      'apikey': SUPABASE_KEY,
      'Accept': 'application/json'
    };
    if (SUPABASE_KEY && SUPABASE_KEY.indexOf('sb_publishable_') !== 0) {
      headers['Authorization'] = 'Bearer ' + SUPABASE_KEY;
    }
    if (extra) {
      for (var k in extra) {
        if (Object.prototype.hasOwnProperty.call(extra, k)) {
          headers[k] = extra[k];
        }
      }
    }
    return headers;
  }

  function fetchLandingBySlugSupabase(targetSlug) {
    var slug = String(targetSlug || '').trim().toLowerCase();
    if (!slug) return Promise.resolve(null);

    var exactUrl = SUPABASE_BASE + '?select=*&Slug=eq.' + encodeURIComponent(slug) + '&limit=1';
    return fetch(exactUrl, { headers: buildSupabaseHeaders() })
      .then(function (r) {
        if (!r.ok) throw new Error('Supabase HTTP ' + r.status);
        return r.json();
      })
      .then(function (rows) {
        if (Array.isArray(rows) && rows.length > 0) return rows[0];
        var ilikeUrl = SUPABASE_BASE + '?select=*&Slug=ilike.' + encodeURIComponent(slug) + '&limit=1';
        return fetch(ilikeUrl, { headers: buildSupabaseHeaders() })
          .then(function (r2) {
            if (!r2.ok) throw new Error('Supabase ilike HTTP ' + r2.status);
            return r2.json();
          })
          .then(function (rows2) {
            return Array.isArray(rows2) && rows2.length > 0 ? rows2[0] : null;
          });
      });
  }

  function fetchLandingsHubSupabase(opts) {
    var page = Math.max(1, parseInt(opts.page, 10) || 1);
    var pageSize = Math.max(1, parseInt(opts.pageSize, 10) || 24);
    var offset = (page - 1) * pageSize;
    var stateFilter = (opts.stateFilter || '').trim();
    var search = (opts.search || '').trim();

    var parts = [
      'select=id,' +
      encodeURIComponent('"Slug"') + ',' +
      encodeURIComponent('"Titulo"') + ',' +
      encodeURIComponent('"Título de página"') + ',' +
      encodeURIComponent('"Excerpt"') + ',' +
      encodeURIComponent('"Ciudad o Zona"') + ',' +
      encodeURIComponent('"Estado"')
    ];

    if (stateFilter) {
      parts.push('Estado=eq.' + encodeURIComponent(stateFilter));
    }

    if (search) {
      // Sanitiza caracteres especiales de la sintaxis lógica PostgREST
      var cleanSearch = search.replace(/[(),*"]/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleanSearch) {
        var words = cleanSearch.split(' ').filter(Boolean);
        var wildcard = words.length > 1 ? words.join('*') : cleanSearch;
        var slugPattern = words.length > 1 ? words.join('-') : cleanSearch;
        var orExpr =
          '("Ciudad o Zona".ilike.*' + wildcard + '*' +
          ',Estado.ilike.*' + wildcard + '*' +
          ',"Título de página".ilike.*' + wildcard + '*' +
          ',Titulo.ilike.*' + wildcard + '*' +
          ',Slug.ilike.*' + slugPattern + '*)';
        parts.push('or=' + encodeURIComponent(orExpr));
      }
    }

    parts.push('order=Estado.asc,Titulo.asc');
    parts.push('limit=' + pageSize);
    parts.push('offset=' + offset);

    var url = SUPABASE_BASE + '?' + parts.join('&');
    return fetch(url, {
      headers: buildSupabaseHeaders({ 'Prefer': 'count=exact' })
    }).then(function (r) {
      if (!r.ok) throw new Error('Supabase Hub HTTP ' + r.status);
      var range = r.headers.get('content-range') || '';
      var match = range.match(/\/(\d+)$/);
      var totalCount = match ? parseInt(match[1], 10) : 0;
      return r.json().then(function (rows) {
        return {
          rows: Array.isArray(rows) ? rows : [],
          totalCount: totalCount || (Array.isArray(rows) ? rows.length : 0),
          page: page,
          pageSize: pageSize
        };
      });
    });
  }

  function getWixToken() {
    var now = Date.now();
    if (_cachedToken && now < _tokenExpiry) {
      return Promise.resolve(_cachedToken);
    }
    return fetch(WIX_OAUTH_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId: WIX_CLIENT_ID, grantType: 'anonymous' })
    })
      .then(function (r) {
        if (!r.ok) throw new Error('OAuth token error: ' + r.status);
        return r.json();
      })
      .then(function (data) {
        _cachedToken = data.access_token;
        _tokenExpiry = now + 50 * 60 * 1000;
        return _cachedToken;
      });
  }

  /* ─── UTILIDADES ─────────────────────────────────────────── */
  function getField(obj) {
    if (!obj) return '';
    for (var i = 1; i < arguments.length; i++) {
      var k = arguments[i];
      if (obj[k] !== undefined && obj[k] !== null && obj[k] !== '') {
        return String(obj[k]).trim();
      }
    }
    return '';
  }

  function fetchDynamicEstadosSupabase() {
    return fetch(SUPABASE_URL + '/rest/v1/rpc/get_landing_estados', {
      method: 'POST',
      headers: buildSupabaseHeaders({ 'Content-Type': 'application/json' }),
      body: '{}'
    })
      .then(function (r) {
        if (!r.ok) throw new Error('Supabase estados RPC HTTP ' + r.status);
        return r.json();
      })
      .then(function (rows) {
        if (!Array.isArray(rows) || !rows.length) return null;
        var out = [];
        for (var i = 0; i < rows.length; i++) {
          var name = rows[i] && rows[i].estado ? String(rows[i].estado).trim() : '';
          if (name) out.push(name);
        }
        return out.length ? out : null;
      });
  }

  function normalizeMidSentenceFrase(rawFrase, zona) {
    var f = String(rawFrase || 'software para administrar condominios').trim();
    if (!f) return 'software para administrar condominios';
    if (zona) {
      var escapedZona = String(zona).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      var stripped = f.replace(new RegExp('\\s+en\\s+' + escapedZona + '$', 'i'), '').trim();
      if (stripped) f = stripped;
    }
    var firstWord = f.split(/\s+/)[0] || '';
    if (firstWord.length > 1 && firstWord === firstWord.toUpperCase()) {
      return f;
    }
    return f.charAt(0).toLowerCase() + f.slice(1);
  }

  function extractFields(item) {
    return {
      slug: getField(item, 'Slug', 'slug', '_id', 'id'),
      keyword: getField(item, 'Titulo', 'Título', 'title', 'titulo'),
      fraseDeBusqueda: getField(item, 'Frase de búsqueda', 'Frase de busqueda', 'fraseDeBusqueda', 'frase_de_busqueda', 'frase'),
      tituloPagina: getField(item, 'Título de página', 'Titulo de pagina', 'tituloPgina', 'tituloPagina', 'titulo_pagina'),
      excerptPagina: getField(item, 'Excerpt', 'excerpt', 'Excerpt de página', 'excerptPgina', 'excerptPagina', 'excerpt_pagina'),
      tituloSeo: getField(item, 'Titulo de SEO', 'Título de SEO', 'tituloSeo', 'titulo_seo', 'Titulo SEO'),
      metadescripcionSeo: getField(item, 'Metadescripción', 'Metadescripcion', 'metadescripcinSeo', 'metadescripcionSeo', 'metadescripcion_seo'),
      parrafoSeo: getField(item, 'Párrafo SEO amplio', 'Parrafo SEO amplio', 'parrafoDeSeo', 'prrafoDeSeo', 'parrafoSeo', 'parrafo_de_seo'),
      whatsapp: getField(item, 'Enlace de WhatsApp', 'Enlace de Whatsapp', 'urlDeWhatsapp', 'urlDeWhatsApp', 'url_de_whatsapp', 'urlwhatsapp', 'urlWhatsApp', 'whatsappPersonalizado', 'whatsapp_personalizado', 'whatsapp'),
      ciudadOEstado: getField(item, 'Ciudad o Zona', 'ciudadOEstado', 'ciudad_o_estado', 'ciudad'),
      pais: getField(item, 'Estado', 'estado', 'pas', 'pais', 'País')
    };
  }

  function buildDynamicFaqs(frase, zona) {
    return [
      {
        q: '¿Qué soluciones ofrece HAGASH relacionadas con ' + frase + ' en ' + zona + '?',
        a: 'En HAGASH ofrecemos soluciones digitales relacionadas con ' + frase + ' en ' + zona + ', diseñadas para simplificar la administración de condominios, privadas y fraccionamientos. Nuestra plataforma permite centralizar la cobranza, los pagos de mantenimiento, el control de visitas y la comunicación con residentes desde un mismo sistema.'
      },
      {
        q: '¿Qué beneficios ofrece HAGASH para quienes buscan ' + frase + ' en ' + zona + '?',
        a: 'Con HAGASH puedes reducir las tareas administrativas, automatizar procesos, mejorar la organización financiera y facilitar la comunicación entre administradores y residentes. Nuestras soluciones relacionadas con ' + frase + ' en ' + zona + ' están orientadas a mejorar la eficiencia operativa de las comunidades residenciales.'
      },
      {
        q: '¿Qué tipos de desarrollos residenciales pueden utilizar las soluciones de ' + frase + ' en ' + zona + '?',
        a: 'HAGASH está dirigido a condominios verticales, edificios residenciales, privadas, fraccionamientos, conjuntos habitacionales, comités vecinales y empresas administradoras de propiedades. Si buscas ' + frase + ' en ' + zona + ', nuestra plataforma puede adaptarse a las necesidades administrativas y operativas de tu comunidad.'
      },
      {
        q: '¿Cómo ayuda HAGASH a automatizar los procesos relacionados con ' + frase + ' en ' + zona + '?',
        a: 'HAGASH permite digitalizar procesos como el registro de pagos, la administración de cuotas de mantenimiento, el control de visitas y el envío de avisos a residentes. Mediante nuestras soluciones relacionadas con ' + frase + ' en ' + zona + ', puedes reducir el uso de hojas de cálculo y centralizar la información administrativa de tu comunidad.'
      },
      {
        q: '¿HAGASH permite mejorar la seguridad residencial mediante soluciones relacionadas con ' + frase + ' en ' + zona + '?',
        a: 'Sí. HAGASH cuenta con herramientas digitales para gestionar visitas, registrar accesos y facilitar la comunicación entre residentes, administradores y personal de vigilancia. Si buscas ' + frase + ' en ' + zona + ', nuestra plataforma puede contribuir a mejorar la organización y el control de los accesos de tu comunidad residencial.'
      },
      {
        q: '¿Las soluciones de HAGASH relacionadas con ' + frase + ' en ' + zona + ' son fáciles de utilizar?',
        a: 'HAGASH está diseñado para facilitar la administración residencial mediante una plataforma intuitiva y accesible. Los administradores y residentes pueden consultar información y realizar diferentes actividades según sus permisos. Nuestro objetivo es simplificar la adopción de soluciones relacionadas con ' + frase + ' en ' + zona + ', sin necesidad de conocimientos técnicos avanzados.'
      },
      {
        q: '¿Cuánto cuestan las soluciones de HAGASH relacionadas con ' + frase + ' en ' + zona + '?',
        a: 'El costo de las soluciones relacionadas con ' + frase + ' en ' + zona + ' puede variar según el número de viviendas, las características del desarrollo residencial y las funcionalidades requeridas. Contacta a HAGASH para conocer las opciones comerciales disponibles y solicitar una propuesta personalizada para tu condominio, privada o fraccionamiento.'
      },
      {
        q: '¿Cómo solicitar una demostración de HAGASH relacionada con ' + frase + ' en ' + zona + '?',
        a: 'Si estás buscando ' + frase + ' en ' + zona + ', puedes contactar directamente a nuestro equipo de HAGASH mediante WhatsApp y solicitar una demostración de nuestra plataforma. Conoce nuestras funcionalidades y descubre cómo podemos ayudarte a digitalizar y optimizar la administración de tu comunidad residencial.'
      }
    ];
  }

  function updateFaqSchema(faqs) {
    if (!document.head || !faqs || !faqs.length) return;
    var schemaEl = document.getElementById('cms-faq-schema');
    if (!schemaEl) {
      schemaEl = document.createElement('script');
      schemaEl.type = 'application/ld+json';
      schemaEl.id = 'cms-faq-schema';
      document.head.appendChild(schemaEl);
    }
    var entities = [];
    for (var i = 0; i < faqs.length; i++) {
      entities.push({
        '@type': 'Question',
        name: faqs[i].q,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faqs[i].a
        }
      });
    }
    schemaEl.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: entities
    });
  }

  function setAll(selector, fn) {
    var els = document.querySelectorAll(selector);
    for (var i = 0; i < els.length; i++) fn(els[i]);
    return els.length;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function computeZona(f) {
    var c = (f.ciudadOEstado || '').trim();
    var p = (f.pais || '').trim();
    if (c && p && c.toLowerCase() !== p.toLowerCase() && p.toLowerCase() !== 'méxico' && p.toLowerCase() !== 'mexico') {
      return c + ', ' + p;
    }
    return c || p || 'México';
  }

  function formatNumber(n) {
    try {
      return Number(n || 0).toLocaleString('es-MX');
    } catch (e) {
      return String(n || 0);
    }
  }

  /* ─── HIDRATACIÓN DOM (/ciudad/<slug>) ───────────────────── */
  function hydrateDOM(f) {
    var zona = computeZona(f);

    /* 1. SEO: <title> & OG/Twitter title */
    if (f.tituloSeo) {
      document.title = f.tituloSeo;
      var ogTitleEl = document.getElementById('cms-og-title') || document.querySelector('meta[property="og:title"]');
      if (ogTitleEl) ogTitleEl.setAttribute('content', f.tituloSeo);
      var twTitleEl = document.getElementById('cms-twitter-title') || document.querySelector('meta[name="twitter:title"]');
      if (twTitleEl) twTitleEl.setAttribute('content', f.tituloSeo);
    }

    /* 2. SEO: meta description & OG/Twitter description */
    if (f.metadescripcionSeo) {
      var m = document.querySelector('meta[name="description"]');
      if (m) m.setAttribute('content', f.metadescripcionSeo);
      var ogDescEl = document.getElementById('cms-og-description') || document.querySelector('meta[property="og:description"]');
      if (ogDescEl) ogDescEl.setAttribute('content', f.metadescripcionSeo);
      var twDescEl = document.getElementById('cms-twitter-description') || document.querySelector('meta[name="twitter:description"]');
      if (twDescEl) twDescEl.setAttribute('content', f.metadescripcionSeo);
    }

    /* 3. H1: Titulo página */
    if (f.tituloPagina) {
      setAll('[data-cms="tituloPagina"]', function (el) {
        el.textContent = f.tituloPagina;
        el.style.opacity = '1';
      });
    }

    /* 4. Excerpt Página */
    if (f.excerptPagina) {
      setAll('[data-cms="excerptPagina"]', function (el) {
        el.textContent = f.excerptPagina;
        el.style.opacity = '1';
      });
    }

    /* 5. Badge */
    var badge = f.ciudadOEstado ? ('📍 ' + zona) : '📍 Software #1 en México';
    setAll('[data-cms="badge"]', function (el) { el.textContent = badge; });

    /* 6. WhatsApp links */
    if (f.whatsapp) {
      window.currentLandingWhatsapp = f.whatsapp;
      setAll('a[href*="whatsapp"], a[href*="wa.me"], a.floating-whatsapp, .floating-whatsapp-container a, .mobile-cta-btn, .nav-mobile-cta a', function (el) {
        el.href = f.whatsapp;
      });
    }

    /* 7. Keyword */
    if (f.keyword) setAll('[data-cms="keyword"]', function (el) { el.textContent = f.keyword; });

    /* 8. Frase y Zona dinámicas para Párrafo SEO, Mapa, FAQs y CTA */
    var frase = normalizeMidSentenceFrase(f.fraseDeBusqueda || f.keyword, zona);

    setAll('[data-cms="seoParrafoBadge"]', function (el) {
      el.innerHTML = '<span class="seo-band-dot"></span><span>Cobertura en ' + escapeHtml(zona) + '</span>';
    });
    setAll('[data-cms="seoParrafoTitle"]', function (el) {
      el.innerHTML = 'Gestión residencial inteligente en <span class="serif seo-band-accent">' + escapeHtml(zona) + '</span>';
    });
    var parrafo = f.parrafoSeo || ('Si buscas ' + frase + ' en ' + zona + ', HAGASH te ayuda a digitalizar la gestión de tu comunidad residencial. La plataforma está orientada a centralizar la administración, los pagos y la comunicación con residentes, facilitando la coordinación entre administradores y residentes.');
    setAll('[data-cms="parrafoSeo"]', function (el) { el.textContent = parrafo; });
    setAll('[data-cms="seoMapFooterZone"]', function (el) { el.textContent = zona + ' · Cobertura Digital Hagash'; });
    if (typeof window.renderHagashStateMap === 'function') {
      window.renderHagashStateMap({ state: f.pais || f.ciudadOEstado || '', city: f.ciudadOEstado || '', zona: zona });
    }

    setAll('[data-cms="faqHeading"]', function (el) {
      el.textContent = 'Preguntas frecuentes sobre ' + frase + ' en ' + zona;
    });
    var faqs = buildDynamicFaqs(frase, zona);
    for (var fi = 0; fi < faqs.length; fi++) {
      setAll('[data-cms-faq-q="' + (fi + 1) + '"]', (function (qText) {
        return function (el) { el.textContent = qText; };
      })(faqs[fi].q));
      setAll('[data-cms-faq-a="' + (fi + 1) + '"]', (function (aText) {
        return function (el) { el.textContent = aText; };
      })(faqs[fi].a));
    }
    updateFaqSchema(faqs);

    setAll('[data-cms="ctaHeading"]', function (el) {
      el.textContent = '¿Buscas ' + frase + ' en ' + zona + '?';
    });
    setAll('[data-cms="ctaDesc"]', function (el) {
      el.textContent = 'Transforma la administración de tu comunidad residencial con HAGASH. Descubre nuestras soluciones relacionadas con ' + frase + ' en ' + zona + ' y simplifica la cobranza, el control de accesos, la comunicación y la gestión de residentes desde una misma plataforma.';
    });
    var demoWa = f.whatsapp || ('https://wa.me/525574374431?text=' + encodeURIComponent('SW- Hola quisiera solicitar una demostración de ' + frase + ' en ' + zona));
    var priceWa = 'https://wa.me/525574374431?text=' + encodeURIComponent('SW- Hola quisiera consultar precios de ' + frase + ' en ' + zona);
    setAll('[data-cms="ctaPrimaryBtn"]', function (el) { el.href = demoWa; });
    setAll('[data-cms="ctaSecondaryBtn"]', function (el) { el.href = priceWa; });

    /* 9. Canonical & OpenGraph URL limpias (/ciudad/<slug>) */
    if (f.slug) {
      var canonicalHref = 'https://www.hagash.com/ciudad/' + encodeURIComponent(f.slug);
      var canEl = document.querySelector('link[rel="canonical"]');
      if (!canEl && document.head) {
        canEl = document.createElement('link');
        canEl.setAttribute('rel', 'canonical');
        document.head.appendChild(canEl);
      }
      if (canEl) canEl.setAttribute('href', canonicalHref);
      var ogUrlEl = document.querySelector('meta[property="og:url"]');
      if (ogUrlEl) ogUrlEl.setAttribute('content', canonicalHref);
    }

    window.currentLandingSlug = f.slug;
    window.currentLandingCity = (f.ciudadOEstado ? zona : '') || f.keyword || 'General';
  }

  function extractTargetSlug() {
    var pathname = window.location.pathname || '';
    var pathMatch = pathname.match(/^\/ciudad\/([^\/?#]+)/i);
    if (pathMatch && pathMatch[1]) {
      var decoded = '';
      try { decoded = decodeURIComponent(pathMatch[1]); } catch (e) { decoded = pathMatch[1]; }
      decoded = decoded.toLowerCase().trim();
      if (decoded && decoded !== 'index' && decoded.indexOf('.html') === -1) {
        return decoded;
      }
    }

    var params = new URLSearchParams(window.location.search);
    var querySlug = (params.get('slug') || params.get('c') || params.get('ciudad') || '').toLowerCase().trim();
    if (querySlug) return querySlug;

    var rawSearch = (window.location.search || '').replace(/^\?/, '').trim();
    if (rawSearch && rawSearch.indexOf('=') === -1 && /^[a-z0-9\-_%]+$/i.test(rawSearch)) {
      try { return decodeURIComponent(rawSearch).toLowerCase().trim(); } catch (e) { return rawSearch.toLowerCase().trim(); }
    }

    return '';
  }

  /* ─── LANDING DINÁMICA (/ciudad/<slug>) ──────────────────── */
  function initCityLanding() {
    var targetSlug = extractTargetSlug();

    if (!targetSlug) {
      hydrateDOM({
        slug: '',
        keyword: 'software para administrar condominios',
        fraseDeBusqueda: 'software para administrar condominios',
        tituloPagina: 'Software para administrar condominios en México',
        excerptPagina: 'Con HAGASH puedes centralizar la administración, los pagos y la comunicación con residentes desde una misma plataforma.',
        ciudadOEstado: '',
        pais: 'México'
      });
      return;
    }

    var cleanPath = '/ciudad/' + encodeURIComponent(targetSlug);
    if (window.location.pathname !== cleanPath || window.location.search) {
      try {
        window.history.replaceState(null, '', cleanPath + (window.location.hash || ''));
      } catch (e) { }
    }

    var lastSerialized = '';

    function applyRowIfChanged(row, label) {
      if (!row) return;
      var serialized = JSON.stringify(row);
      if (serialized === lastSerialized) return;
      lastSerialized = serialized;
      hydrateDOM(extractFields(row));
      if (label) console.log('[Hagash Supabase] ' + label + ':', targetSlug);
    }

    if (window.__HAGASH_SSR_ITEM__) {
      var ssrFields = extractFields(window.__HAGASH_SSR_ITEM__);
      if (ssrFields.slug && ssrFields.slug.toLowerCase() === targetSlug.toLowerCase()) {
        applyRowIfChanged(window.__HAGASH_SSR_ITEM__, '⚡ Hidratado desde SSR');
        // Refresco silencioso al enfocar pestaña (patrón Arxem)
        window.addEventListener('focus', function () {
          fetchLandingBySlugSupabase(targetSlug)
            .then(function (freshRow) {
              if (freshRow) applyRowIfChanged(freshRow, '🔄 Actualizado en vivo al enfocar');
            })
            .catch(function () { });
        });
        return;
      }
    }

    fetchLandingBySlugSupabase(targetSlug)
      .then(function (row) {
        if (row) {
          applyRowIfChanged(row, '✅ Cargado en vivo desde Supabase');
        } else {
          console.warn('[Hagash Supabase] No se encontró fila para slug:', targetSlug);
        }
      })
      .catch(function (err) {
        console.warn('[Hagash Supabase] Error al consultar landing:', err.message || err);
      });
  }

  /* ─── HUB DE ZONAS PAGINADO EN SERVIDOR (zonas.html) ────── */
  function initZonesHub() {
    var container = document.getElementById('zones-grid');
    if (!container) return;

    var countEl = document.getElementById('zones-count');
    var metaEl = document.getElementById('zones-results-meta');
    var searchForm = document.getElementById('zones-search-form');
    var searchInput = document.getElementById('zones-search');
    var clearBtn = document.getElementById('zones-search-clear');
    var resetBtn = document.getElementById('zones-reset-filters');
    var statesBar = document.getElementById('zones-states-bar');
    var paginationEl = document.getElementById('zones-pagination');

    var PAGE_SIZE = 24;
    var urlParams = new URLSearchParams(window.location.search);
    var state = {
      page: Math.max(1, parseInt(urlParams.get('p') || '1', 10) || 1),
      stateFilter: (urlParams.get('estado') || '').trim(),
      search: (urlParams.get('q') || '').trim()
    };

    if (searchInput && state.search) {
      searchInput.value = state.search;
    }

    var debounceTimer = null;
    var activeReqId = 0;

    function syncUrlState() {
      var p = new URLSearchParams();
      if (state.stateFilter) p.set('estado', state.stateFilter);
      if (state.search) p.set('q', state.search);
      if (state.page > 1) p.set('p', String(state.page));
      var qs = p.toString();
      var nextUrl = window.location.pathname + (qs ? '?' + qs : '');
      try {
        window.history.replaceState(null, '', nextUrl);
      } catch (e) { }
    }

    function updateControlVisibility() {
      if (clearBtn) {
        clearBtn.classList.toggle('visible', Boolean(searchInput && searchInput.value.trim()));
      }
      if (resetBtn) {
        resetBtn.classList.toggle('visible', Boolean(state.stateFilter || state.search));
      }
    }

    var activeStates = MEXICAN_STATES.slice();

    function renderStatePills() {
      if (!statesBar) return;
      var html = '<button type="button" class="zone-state-pill' + (!state.stateFilter ? ' active' : '') + '" data-estado="">Todos los estados</button>';
      for (var i = 0; i < activeStates.length; i++) {
        var st = activeStates[i];
        var isActive = state.stateFilter.toLowerCase() === st.toLowerCase();
        html += '<button type="button" class="zone-state-pill' + (isActive ? ' active' : '') + '" data-estado="' + escapeHtml(st) + '">' + escapeHtml(st) + '</button>';
      }
      statesBar.innerHTML = html;

      var btns = statesBar.querySelectorAll('.zone-state-pill');
      for (var j = 0; j < btns.length; j++) {
        btns[j].addEventListener('click', function () {
          var chosen = this.getAttribute('data-estado') || '';
          state.stateFilter = (state.stateFilter === chosen && chosen !== '') ? '' : chosen;
          state.page = 1;
          renderStatePills();
          loadHub(false);
        });
      }
    }

    function refreshStatesFromSupabase() {
      fetchDynamicEstadosSupabase()
        .then(function (liveStates) {
          if (!liveStates) return;
          if (JSON.stringify(liveStates) !== JSON.stringify(activeStates)) {
            activeStates = liveStates;
            renderStatePills();
          }
        })
        .catch(function () {});
    }

    function renderSkeletons() {
      var html = '';
      for (var i = 0; i < 6; i++) html += '<div class="zones-skeleton"></div>';
      container.innerHTML = html;
    }

    function renderCards(rows) {
      if (!rows.length) {
        container.innerHTML =
          '<div class="zones-state-msg">' +
          '<h3 style="font-size:18px;font-weight:600;color:#0f172a;margin-bottom:8px">Sin resultados para esta búsqueda</h3>' +
          '<p>Prueba con otra ciudad, servicio o selecciona "Todos los estados".</p>' +
          '</div>';
        return;
      }

      var html = '';
      for (var i = 0; i < rows.length; i++) {
        var f = extractFields(rows[i]);
        if (!f.slug) continue;
        var badgeLabel = f.ciudadOEstado ? computeZona(f) : (f.pais || 'México');
        var title = f.tituloPagina || f.keyword || f.slug;
        html += '<article class="zone-card">' +
          '<div>' +
          '<div class="zone-card__badge">📍 ' + escapeHtml(badgeLabel) + '</div>' +
          '<h3 class="zone-card__title">' + escapeHtml(title) + '</h3>' +
          '<p class="zone-card__excerpt">' + escapeHtml(f.excerptPagina || '') + '</p>' +
          '</div>' +
          '<a href="/ciudad/' + encodeURIComponent(f.slug) + '" class="zone-card-link">Explorar solución local →</a>' +
          '</article>';
      }
      container.innerHTML = html;
    }

    function renderPagination(totalCount) {
      if (!paginationEl) return;
      var totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
      if (totalPages <= 1) {
        paginationEl.innerHTML = '';
        return;
      }

      var curr = state.page;
      var pages = [];
      pages.push(1);
      if (curr > 3) pages.push('...');
      for (var p = Math.max(2, curr - 1); p <= Math.min(totalPages - 1, curr + 1); p++) {
        pages.push(p);
      }
      if (curr < totalPages - 2) pages.push('...');
      pages.push(totalPages);

      var html = '<button type="button" class="zones-page-btn" data-page="' + (curr - 1) + '"' + (curr <= 1 ? ' disabled' : '') + '>← Anterior</button>';
      for (var i = 0; i < pages.length; i++) {
        if (pages[i] === '...') {
          html += '<span class="zones-page-ellipsis">…</span>';
        } else {
          html += '<button type="button" class="zones-page-btn' + (pages[i] === curr ? ' active' : '') + '" data-page="' + pages[i] + '">' + pages[i] + '</button>';
        }
      }
      html += '<button type="button" class="zones-page-btn" data-page="' + (curr + 1) + '"' + (curr >= totalPages ? ' disabled' : '') + '>Siguiente →</button>';
      paginationEl.innerHTML = html;

      var btns = paginationEl.querySelectorAll('button[data-page]');
      for (var j = 0; j < btns.length; j++) {
        btns[j].addEventListener('click', function () {
          var target = parseInt(this.getAttribute('data-page'), 10);
          if (!target || target === state.page || target < 1 || target > totalPages) return;
          state.page = target;
          loadHub(false);
          var controls = document.querySelector('.zones-controls-card');
          if (controls) controls.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
      }
    }

    function loadHub(silent) {
      var reqId = ++activeReqId;
      syncUrlState();
      updateControlVisibility();
      if (!silent) {
        renderSkeletons();
        if (metaEl) metaEl.textContent = 'Buscando en Supabase...';
      }

      fetchLandingsHubSupabase({
        page: state.page,
        pageSize: PAGE_SIZE,
        stateFilter: state.stateFilter,
        search: state.search
      })
        .then(function (res) {
          if (reqId !== activeReqId) return;
          var total = res.totalCount;
          var from = total === 0 ? 0 : (state.page - 1) * PAGE_SIZE + 1;
          var to = Math.min(total, state.page * PAGE_SIZE);

          if (countEl) {
            countEl.textContent = '📍 ' + formatNumber(total) + ' Landings activas' + (state.stateFilter ? ' en ' + state.stateFilter : ' en México');
          }
          if (metaEl) {
            metaEl.textContent = total === 0
              ? '0 resultados'
              : 'Mostrando ' + formatNumber(from) + '–' + formatNumber(to) + ' de ' + formatNumber(total);
          }

          renderCards(res.rows);
          renderPagination(total);
        })
        .catch(function (err) {
          if (reqId !== activeReqId) return;
          console.warn('[Hagash Supabase] Error en /zonas:', err.message || err);
          if (metaEl) metaEl.textContent = 'Error de conexión';
          container.innerHTML =
            '<div class="zones-state-msg">' +
            '<h3 style="font-size:18px;font-weight:600;color:#0f172a;margin-bottom:8px">No fue posible cargar las zonas</h3>' +
            '<p>Verifica tu conexión e intenta nuevamente.</p>' +
            '</div>';
        });
    }

    if (searchForm) {
      searchForm.addEventListener('submit', function (e) {
        e.preventDefault();
        if (debounceTimer) clearTimeout(debounceTimer);
        state.search = searchInput ? searchInput.value.trim() : '';
        state.page = 1;
        loadHub(false);
      });
    }

    if (searchInput) {
      searchInput.addEventListener('input', function () {
        updateControlVisibility();
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(function () {
          state.search = searchInput.value.trim();
          state.page = 1;
          loadHub(false);
        }, 280);
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', function () {
        if (searchInput) searchInput.value = '';
        state.search = '';
        state.page = 1;
        loadHub(false);
        if (searchInput) searchInput.focus();
      });
    }

    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        if (searchInput) searchInput.value = '';
        state.search = '';
        state.stateFilter = '';
        state.page = 1;
        renderStatePills();
        loadHub(false);
      });
    }

    renderStatePills();
    refreshStatesFromSupabase();
    loadHub(false);

    window.addEventListener('focus', function () {
      refreshStatesFromSupabase();
      loadHub(true);
    });
  }

  /* ─── ENVÍO DE FORMULARIOS A FORMSUBMIT.CO (INTACTO) ────── */
  window.sendFormToFormSubmit = function (data) {
    var payload = {
      _subject: data.subject || ('Nueva Consulta Web - ' + (data.formSource || data.origen || 'Hagash')),
      _cc: 'test1@dilodigitalmx.com',
      _template: 'table',
      _language: 'es',
      _captcha: 'false',
      'Nombre': data.name || data.nombre || 'No especificado',
      'Correo Electrónico': data.email || data.correo || 'No especificado',
      'Teléfono': data.phone || data.telefono || 'No especificado',
      'Tipo de Propiedad': data.propertyType || data.propiedad || 'N/A',
      'Número de Unidades': data.units || data.unidades || 'N/A',
      'Ciudad': data.city || data.ciudad || window.currentLandingCity || 'N/A',
      'Costo Estimado': data.estimatedCost || data.costo || 'N/A',
      'Moneda': data.currency || data.moneda || 'MXN',
      'Origen de Formulario': data.formSource || data.origen || ('Landing: ' + (window.currentLandingSlug || 'Web'))
    };

    fetch('https://formsubmit.co/ajax/contacto@hagash.com', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
      },
      body: JSON.stringify(payload)
    })
      .then(function (r) { return r.json(); })
      .then(function (res) {
        console.log('[Hagash FormSubmit] ✅ Formulario enviado exitosamente a contacto@hagash.com y CC test1@dilodigitalmx.com:', res);
      })
      .catch(function (err) {
        console.warn('[Hagash FormSubmit] Error al enviar a FormSubmit:', err);
      });
  };

  /* ─── ENVÍO DE CONSULTAS AL CMS DE WIX (FALLBACK INTACTO) ── */
  if (!window.submitInquiryToWix) {
    var _fallbackInquiryCache = {};
    var _fallbackPersisted = {};

    function _fallbackUUID() {
      if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
        try { return crypto.randomUUID(); } catch (e) { }
      }
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0, v = c === 'x' ? r : (r & 0x3 | 0x8);
        return v.toString(16);
      });
    }

    window.submitInquiryToWix = function (data) {
      if (!data) return Promise.resolve();
      var itemId = data.id || data._id || data.itemId || _fallbackUUID();
      data.id = itemId;

      _fallbackInquiryCache[itemId] = Object.assign(_fallbackInquiryCache[itemId] || {}, data);
      var fullData = _fallbackInquiryCache[itemId];
      var isUpdate = Boolean(data.isUpdate || _fallbackPersisted[itemId]);

      if (!data.skipEmail && typeof window.sendFormToFormSubmit === 'function') {
        window.sendFormToFormSubmit(fullData);
      }

      return getWixToken()
        .then(function (token) {
          var parsedUnits = 0;
          if (fullData.units !== undefined && fullData.units !== null && fullData.units !== '') {
            parsedUnits = parseInt(fullData.units, 10) || 0;
          } else if (fullData.unidades !== undefined && fullData.unidades !== null && fullData.unidades !== '') {
            parsedUnits = parseInt(fullData.unidades, 10) || 0;
          }

          var payload = {
            dataCollectionId: 'ConsultasWeb',
            dataItem: {
              id: itemId,
              data: {
                _id: itemId,
                nombre: (fullData.name || fullData.nombre || '').trim(),
                correo: (fullData.email || fullData.correo || '').trim(),
                telefono: (fullData.phone || fullData.telefono || '').trim(),
                propiedad: (fullData.propertyType || fullData.propiedad || '').trim(),
                unidades: parsedUnits,
                ciudad: (fullData.city || fullData.ciudad || window.currentLandingCity || '').trim(),
                costo: (fullData.estimatedCost || fullData.costo || '').trim(),
                moneda: (fullData.currency || fullData.moneda || 'MXN').trim(),
                origen: (fullData.formSource || fullData.origen || ('Landing: ' + (window.currentLandingSlug || 'Web'))).trim()
              }
            }
          };

          var targetUrl = isUpdate ? ('https://www.wixapis.com/wix-data/v2/items/' + encodeURIComponent(itemId)) : 'https://www.wixapis.com/wix-data/v2/items';
          var method = isUpdate ? 'PUT' : 'POST';

          return fetch(targetUrl, {
            method: method,
            headers: {
              'Content-Type': 'application/json',
              'Authorization': 'Bearer ' + token
            },
            body: JSON.stringify(payload),
            keepalive: true
          })
            .then(function (r) {
              if (isUpdate && r.status === 404) {
                return fetch('https://www.wixapis.com/wix-data/v2/items', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                  body: JSON.stringify(payload),
                  keepalive: true
                });
              }
              if (!isUpdate && r.status === 409) {
                return fetch('https://www.wixapis.com/wix-data/v2/items/' + encodeURIComponent(itemId), {
                  method: 'PUT',
                  headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + token },
                  body: JSON.stringify(payload),
                  keepalive: true
                });
              }
              return r;
            });
        })
        .then(function (r) {
          if (!r.ok) throw new Error('Insert/Update error: ' + r.status);
          _fallbackPersisted[itemId] = true;
          console.log('[Hagash CMS] ✅ Consulta ' + (isUpdate ? 'actualizada' : 'creada') + ' en el CMS de Wix via REST. ID:', itemId);
          return { success: true, id: itemId };
        })
        .catch(function (err) {
          console.warn('[Hagash CMS] Error al enviar consulta:', err);
          return { success: false, id: itemId, error: err };
        });
    };
  }

  /* ─── AUTOEJECUTAR ──────────────────────────────────────── */
  function run() {
    var path = window.location.pathname;
    if (path === '/ciudad' || path.indexOf('/ciudad/') === 0 || path.indexOf('ciudad.html') > -1 || !!extractTargetSlug()) {
      initCityLanding();
    }
    if (path === '/zonas' || path.indexOf('/zonas/') === 0 || path.indexOf('zonas.html') > -1 || document.getElementById('zones-grid')) {
      initZonesHub();
    }
    console.log('[Hagash Supabase] ✅ Script v3.0.0 inicializado.');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }

})();

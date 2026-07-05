/* ===================================================
   sw.js — Service Worker Brin de Stef
   Stratégies :
     Statiques (CSS/JS/img) → Cache-First
     Pages HTML             → Network-First + fallback cache
     Google Fonts           → Cache-First + mise en cache à la volée
     Supabase / Stripe      → Network Only
   =================================================== */

const CACHE_VERSION = 'brindestef-v2';
const CACHE_STATIC  = `${CACHE_VERSION}-static`;
const CACHE_PAGES   = `${CACHE_VERSION}-pages`;
const CACHE_FONTS   = `${CACHE_VERSION}-fonts`;

const STATIC_ASSETS = [
  '/assets/css/brindestef-public.css',
  '/assets/js/tailwind-config.js',
  '/assets/js/main.js',
  '/assets/js/products.js',
  '/assets/js/cart.js',
  '/assets/js/index.js',
  '/assets/js/boutique.js',
  '/assets/js/checkout.js',
  '/assets/js/compte.js',
  '/assets/js/contact.js',
  '/assets/js/mot-de-passe-oublie.js',
  '/assets/js/nouveau-mot-de-passe.js',
  '/assets/js/commande-validee.js',
  '/assets/img/favicon-32x32.png',
  '/assets/img/apple-touch-icon.png',
  '/assets/img/android-chrome-512x512.png',
  '/manifest.json',
];

const PUBLIC_PAGES = [
  '/',
  '/index.html',
  '/boutique.html',
  '/a-propos.html',
  '/contact.html',
  '/cgv.html',
  '/mentions-legales.html',
];

/* ── INSTALL ── */
self.addEventListener('install', (event) => {
  event.waitUntil(
    Promise.all([
      caches.open(CACHE_STATIC).then(c => c.addAll(STATIC_ASSETS)),
      caches.open(CACHE_PAGES).then(c =>
        Promise.allSettled(PUBLIC_PAGES.map(url => c.add(url)))
      ),
    ]).then(() => self.skipWaiting())
  );
});

/* ── ACTIVATE — Nettoyage anciens caches ── */
self.addEventListener('activate', (event) => {
  const KEEP = [CACHE_STATIC, CACHE_PAGES, CACHE_FONTS];
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(k => !KEEP.includes(k)).map(k => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

/* ── FETCH ── */
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  /* Network Only : Supabase, Stripe, Netlify Functions */
  if (
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('stripe.com') ||
    url.pathname.startsWith('/.netlify/')
  ) {
    return;
  }

  /* Google Fonts : Cache-First avec mise en cache à la volée */
  if (url.hostname.includes('fonts.googleapis.com') || url.hostname.includes('fonts.gstatic.com')) {
    event.respondWith(
      caches.open(CACHE_FONTS).then(cache =>
        cache.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request).then(response => {
            cache.put(request, response.clone());
            return response;
          });
        })
      )
    );
    return;
  }

  /* Tailwind CDN : Cache-First */
  if (url.hostname.includes('cdn.tailwindcss.com')) {
    event.respondWith(
      caches.open(CACHE_STATIC).then(cache =>
        cache.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request).then(response => {
            cache.put(request, response.clone());
            return response;
          });
        })
      )
    );
    return;
  }

  /* Assets statiques (CSS, JS, images) : Cache-First */
  if (
    url.pathname.startsWith('/assets/') ||
    url.pathname.startsWith('/images/')
  ) {
    event.respondWith(
      caches.open(CACHE_STATIC).then(cache =>
        cache.match(request).then(cached => {
          if (cached) return cached;
          return fetch(request).then(response => {
            if (response.ok) cache.put(request, response.clone());
            return response;
          }).catch(() => cached || new Response('', { status: 408 }));
        })
      )
    );
    return;
  }

  /* Pages HTML : Network-First avec fallback cache */
  if (request.mode === 'navigate' || request.headers.get('Accept')?.includes('text/html')) {
    event.respondWith(
      fetch(request)
        .then(response => {
          if (response.ok) {
            caches.open(CACHE_PAGES).then(c => c.put(request, response.clone()));
          }
          return response;
        })
        .catch(() => caches.match(request).then(cached => cached || caches.match('/index.html')))
    );
    return;
  }
});

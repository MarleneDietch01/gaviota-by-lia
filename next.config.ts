import type { NextConfig } from 'next';

/**
 * Content-Security-Policy.
 *
 * -----------------------------------------------------------------------------
 * SIN NONCES, A PROPÓSITO
 * -----------------------------------------------------------------------------
 * El método con nonce (recomendado por Next para la CSP más estricta) exige
 * que TODAS las páginas se rendericen dinámicamente en cada petición: el sitio
 * pierde el pre-renderizado estático que ya está optimizado a fondo para
 * rendimiento (ver `docs/STORE_IMPLEMENTATION_STATUS.md`). Es un trade-off que
 * no compensa hoy: no hay contenido generado por usuarios ni
 * `dangerouslySetInnerHTML` en ningún componente (verificado en la auditoría
 * de seguridad), así que el riesgo real de inyección de script inline es bajo.
 *
 * `unsafe-inline` en `script-src`/`style-src` es la consecuencia de esa
 * decisión: sin nonce, es la única forma de que los scripts inline que Next
 * inyecta (el payload de RSC en streaming, `__NEXT_DATA__`) sigan
 * ejecutándose. La CSP igual aporta: restringe a un listado explícito de
 * dominios de dónde puede cargarse CUALQUIER script/imagen/conexión externa —
 * bloquea la inyección de un dominio no autorizado, que es el vector más
 * común en la práctica (script de un CDN comprometido, tracker no aprobado).
 *
 * Dominios permitidos, y por qué cada uno:
 *   · js.stripe.com / api.stripe.com  -> Stripe Checkout es una redirección de
 *     página completa (`window.location.href`), no un iframe embebido, así
 *     que hoy no se carga Stripe.js en el DOM — se permite igual porque Fase 4
 *     (Payment/Card Element embebido) sí lo necesitaría sin tener que volver
 *     a tocar esta lista.
 *   · *.supabase.co en `connect-src` -> `reset-password-form.tsx` usa el
 *     cliente de Supabase del NAVEGADOR (`createBrowserSupabaseClient()`),
 *     así que esa llamada sale directo del cliente a la API de Supabase Auth,
 *     no pasa por el servidor. Sin este dominio, restablecer la contraseña se
 *     rompería en silencio (la petición fallaría por CSP, no por un error de
 *     Supabase) — se detectó probando la propia CSP, no antes.
 *   · *.supabase.co en `img-src` -> el catálogo (`lib/catalog/products.ts`)
 *     sirve las fotos subidas desde /admin/products directo del bucket
 *     público de Storage (`https://<proyecto>.supabase.co/storage/v1/...`),
 *     no de `public/`. Sin este dominio la imagen se pide igual pero el
 *     navegador la bloquea por CSP — se ve como una foto rota en la tienda,
 *     no como un error de subida. Detectado subiendo una foto real y
 *     comprobando el resultado en /shop, no asumido.
 *   · www.googletagmanager.com en `script-src` -> `<GoogleAnalytics>`
 *     (`components/analytics/google-analytics.tsx`) carga gtag.js desde ahí.
 *     Solo se renderiza cuando `NEXT_PUBLIC_GA_ID` está definida, así que en
 *     local (sin la variable) este dominio no llega a usarse.
 *   · *.google-analytics.com en `connect-src` -> gtag.js manda los beacons de
 *     evento por `fetch`/XHR a `www.google-analytics.com/g/collect`, y en
 *     cuentas con Consent Mode regional puede resolver a un subdominio tipo
 *     `region1.google-analytics.com` — de ahí el comodín en vez del host
 *     exacto.
 *
 * PayPal se retiró el 2026-09-04 (decisión de la propietaria) — con él se fue
 * también su dominio de esta lista (`*.paypal.com`/`*.paypalobjects.com`).
 * -----------------------------------------------------------------------------
 */
const isDev = process.env.NODE_ENV === 'development';

// Supabase local (`supabase start`) sirve la API y Storage por HTTP en este
// puerto. Solo en desarrollo: sin esto el navegador bloquea sus peticiones.
const localSupabase = isDev ? ' http://127.0.0.1:54821' : '';

const cspDirectives = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline' https://js.stripe.com https://www.googletagmanager.com${isDev ? " 'unsafe-eval'" : ''}`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' blob: data: https://*.supabase.co${localSupabase}`,
  `font-src 'self' data:`,
  `connect-src 'self' https://api.stripe.com https://*.supabase.co https://*.google-analytics.com${localSupabase}`,
  `frame-src 'self' https://js.stripe.com`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
  `upgrade-insecure-requests`,
];

const securityHeaders = [
  { key: 'Content-Security-Policy', value: cspDirectives.join('; ') },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-DNS-Prefetch-Control', value: 'on' },
  {
    key: 'Permissions-Policy',
    value: 'camera=(), microphone=(), geolocation=(), interest-cohort=()',
  },
  {
    key: 'Strict-Transport-Security',
    value: 'max-age=63072000; includeSubDomains; preload',
  },
];

/**
 * Redirecciones desde el sitio Shopify anterior.
 * Ver docs/CONTENT_INVENTORY.md §8.
 */
const legacyRedirects = [
  ['/pages/quienes-somos', '/our-story'],
  ['/pages/conoce-nuestra-fundadora', '/founder'],
  ['/pages/contact', '/contact'],
  ['/collections/all', '/shop'],
  ['/collections/productos', '/shop'],
  ['/collections/frontpage', '/shop'],
  ['/collections/kits', '/categories/sets'],
  ['/kits', '/categories/sets'],
  ['/routine', '/rituals'],
  ['/account/favorites', '/wishlist'],
  ['/policies/shipping-policy', '/shipping-policy'],
  ['/policies/refund-policy', '/refund-policy'],
  ['/policies/privacy-policy', '/privacy-policy'],
  ['/policies/terms-of-service', '/terms'],
  ['/policies/contact-information', '/contact'],
  ['/blogs/news', '/journal'],
  // El handle original de la Crema Hidratante era, literalmente, "new".
  ['/products/new', '/products/crema-hidratante'],
  ['/products/aceite-masculino-anti-estrias', '/products/aceite-anti-estrias-masculino'],
  ['/products/kit-anti-estrias-y-aclaracion', '/products/kit-gaviota-completo'],
  // Discontinued — removed from the catalog entirely (owner decision).
  ['/products/sunscreen', '/shop'],
  // Used to point at /track-order, but that page is a placeholder — no order
  // lookup and no shipped-with-tracking email exist yet (see SHIPPING_TODO.md
  // §7). Sending old Shopify tracking-link traffic to a page that can't
  // actually answer "where's my package" is worse than sending it to a human.
  // Revisit once real order tracking exists.
  ['/apps/track123', '/contact'],
  // El título original usaba caracteres Unicode matemáticos, que dejaban una
  // URL percent-encoded ilegible e incompartible.
  [
    '/products/%F0%9D%90%88%F0%9D%90%8D%F0%9D%90%86%F0%9D%90%91%F0%9D%90%8E%F0%9D%90%96%F0%9D%90%8D-%F0%9D%90%87%F0%9D%90%80%F0%9D%90%88%F0%9D%90%91-%F0%9D%90%92%F0%9D%90%84%F0%9D%90%91%F0%9D%90%94%F0%9D%90%8C',
    // El sérum se retiró de la venta (decisión de la propietaria, dic 2026).
    '/shop',
  ],
];

const nextConfig: NextConfig = {
  reactStrictMode: true,

  images: {
    // Fotos de producto subidas desde /admin/products viven en el bucket
    // público de Supabase Storage, no en `public/` — sin esto, `next/image`
    // rechaza la URL entera y la foto sale rota en la tienda (ver el
    // comentario de `img-src` en la CSP de arriba: es el mismo bug con dos
    // capas, next/image y CSP, y hay que arreglar ambas).
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: '/storage/v1/object/public/**',
      },
      // Supabase local (supabase start) sirve Storage desde 127.0.0.1. Solo en
      // desarrollo: sin esto, cualquier imagen subida desde /admin/products
      // hace que next/image lance y la página de edición devuelve 500.
      ...(isDev
        ? [
            {
              protocol: 'http' as const,
              hostname: '127.0.0.1',
              pathname: '/storage/v1/object/public/**',
            },
          ]
        : []),
    ],
    // Next 16 bloquea que el optimizador de imágenes descargue de una IP
    // privada (protección SSRF). En producción las fotos vienen de
    // *.supabase.co (IP pública) y no aplica; en local, sin esto, la vista
    // previa de Storage sale rota (400). Solo en desarrollo.
    dangerouslyAllowLocalIP: isDev,
    formats: ['image/avif', 'image/webp'],
    // Ajustados a los puntos de ruptura reales del diseño (360/390/430/768/
    // 1024/1280/1536), no a los valores por defecto.
    deviceSizes: [360, 390, 430, 640, 768, 1024, 1280, 1536, 1920, 2400],
    imageSizes: [64, 96, 128, 200, 256, 384, 600],
    // Next 16 restringe `qualities` a [75] por defecto y devuelve 400 ante
    // cualquier otro valor. Sin declararlas aquí, `quality={90}` es imposible.
    //
    // Por qué 90 y no 75: medido sobre el hero (1400×1750), el optimizador
    // retiene a q=75 solo el 83 % de la micro-textura (0.175 bpp). A q=88-92
    // sube al 93-94 % por ~22 KB más. En una marca cuyo producto ES la piel
    // fotografiada, ese 10 % es la diferencia entre pelo definido y manchas.
    //   75 -> secundarias y decorativas
    //   90 -> hero, editoriales grandes y packshots
    qualities: [75, 90],
  },

  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },

  async redirects() {
    return [
      ...legacyRedirects.map(([source, destination]) => ({
        source: source as string,
        destination: destination as string,
        permanent: true,
      })),
      { source: '/:lang(en|es)/sets', destination: '/:lang/categories/sets', permanent: true },
      // Catch-alls for any old Shopify collection/page handle not covered
      // above. Must come after the specific redirects: Next.js resolves
      // `redirects()` in array order and stops at the first match, so a
      // catch-all listed first would swallow every specific one below it.
      { source: '/collections/:slug', destination: '/shop', permanent: true },
      { source: '/pages/:slug', destination: '/', permanent: true },
    ];
  },
};

export default nextConfig;

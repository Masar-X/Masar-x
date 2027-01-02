import { NextRequest, NextResponse } from "next/server";
import createMiddleware from "next-intl/middleware";
import { defineRouting } from "next-intl/routing";

// Context7 Ask (spec 069): append `Link … rel="search"`. Single-sourced from
// masarx-shared/context7. See addSecurityHeaders.
import { context7LinkHeaderValue } from "masarx-shared/context7";

import { updateSession } from "./lib/supabase/proxy";
import { logger } from "./lib/logger";
import { isDesktopHostForbidden, isLocalHost } from "./lib/desktop-host";

const routing = defineRouting({
  locales: ["ar", "en"],
  defaultLocale: "ar",
  localePrefix: "always",
  // Keep localeDetection enabled so an explicit NEXT_LOCALE cookie choice is
  // honored by next-intl. Accept-Language is stripped via
  // withoutAcceptLanguage() below so first-time visitors always land on /ar.
  localeDetection: true,
});

const intlMiddleware = createMiddleware(routing);

// spec 040: exported for unit tests — behavior unchanged.
export function isRedirectResponse(response: NextResponse | null | undefined) {
  if (!response) return false;
  if (response.headers.has("location")) return true;
  return [301, 302, 303, 307, 308].includes(response.status);
}

// spec 040: exported for unit tests — behavior unchanged.
export function generateNonce(): string {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, "0")).join("");
}

// isLocalHost lives in ./lib/desktop-host (shared with the desktop Host
// guard, spec 041 R18).

// spec 040: exported for unit tests — behavior unchanged.
export function getCspHeader(nonce: string, host: string | null = null): string {
  // Use a more robust check for production environment at the edge
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  const isDev = !isProd;
  const isLocal = isLocalHost(host);

  const cspDirectives = [
    // Allow YouTube and Google Video in default-src to cover media/workers
    "default-src 'self' https://*.youtube.com https://*.googlevideo.com",

    // script-src: nonce for inline scripts; unsafe-eval only in dev (react-refresh / HMR
    // needs eval). In production we add 'wasm-unsafe-eval' instead — a much narrower
    // directive that only permits WebAssembly compilation/instantiation, so the
    // dotlottie-web WASM can be compiled even if Vercel serves it with the wrong
    // MIME type (which forces the library to fall back from instantiateStreaming
    // to instantiate, the latter requiring WebAssembly access). Much safer than
    // the full 'unsafe-eval' because arbitrary eval() is still blocked.
    `script-src 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-eval'" : " 'wasm-unsafe-eval'"} https://cdn.jsdelivr.net https://www.googletagmanager.com https://www.youtube.com https://s.ytimg.com`,

    // style-src: unsafe-inline is required because:
    //   1. Nonces cannot be applied to `style="…"` attributes (only to <style> elements).
    //   2. The app uses many dynamic inline styles (progress bars, animations, etc.).
    //   When a nonce IS present alongside unsafe-inline, CSP3 ignores unsafe-inline for
    //   <style> elements but unsafe-inline is still the only way to allow style attributes.
    //   Dropping the nonce from style-src keeps the rule straightforward.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",

    // img-src: allow all https sources for remote images (Cloudinary, Supabase, Google, etc.)
    "img-src 'self' data: blob: https:",

    "font-src 'self' https://fonts.gstatic.com data:",

    // connect-src: all external API / realtime / CDN endpoints the app talks to
    [
      "connect-src 'self'",
      "https://*.supabase.co",
      "wss://*.supabase.co",
      "https://*.googleapis.com",
      "https://*.googleusercontent.com",
      "https://fonts.googleapis.com",
      "https://fonts.gstatic.com",
      "https://raw.githubusercontent.com",
      "https://www.google-analytics.com",
      "https://*.vercel.app",
      "https://res.cloudinary.com",
      "https://*.youtube.com",
      "https://*.googlevideo.com",
      "https://api.puter.com",
      "wss://api.puter.com",
      "https://*.puter.com",
      "wss://*.puter.com",
      "https://lottie.host",
      "https://cdn.jsdelivr.net",
    ].join(" "),

    // frame-src: YouTube embeds + Cloudinary document reader iframes
    // (the desktop workspace embeds PDF/image URLs served from
    // https://res.cloudinary.com — see apps/web/src/components/desktop/workspace/
    // DocumentReader.tsx and apps/web/src/lib/cloudinary.ts).
    "frame-src 'self' https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://*.youtube.com https://res.cloudinary.com",

    // worker-src: blob workers (e.g. PDF.js, Lottie)
    "worker-src 'self' blob:",

    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    // `upgrade-insecure-requests` is correct for production (real Vercel HTTPS
    // domain) but breaks the Electron desktop runtime: the local Next.js
    // server is plain HTTP on 127.0.0.1:<port>, and upgrading to HTTPS makes
    // Chromium emit ERR_SSL_PROTOCOL_ERROR. Suppress only for loopback hosts.
    ...(isLocal ? [] : ["upgrade-insecure-requests"]),
  ];

  return cspDirectives.join("; ");
}

// spec 040 exported-for-tests pattern; also unit-tested for Context7 (spec 069).
export function addSecurityHeaders(response: NextResponse, nonce: string, host: string | null = null): void {
  // CSP with nonce. Pass the request Host so we can suppress
  // `upgrade-insecure-requests` for the desktop's loopback server (see
  // getCspHeader).
  response.headers.set("Content-Security-Policy", getCspHeader(nonce, host));
  response.headers.set("x-nonce", nonce);

  // Security headers
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()",
  );

  // Context7 Ask (spec 069): advertise the search endpoint on EVERY page
  // response. `append` (never `set`) so we sit NEXT TO any existing `Link`
  // header — next-intl emits `rel="alternate"` hreflang links and React/Next
  // emit `rel="preload"`/`rel="preconnect"`; replacing them would break i18n
  // and resource hints. Requirement suggests next.config `headers()`, but Next
  // 16 `headers()` has no append and last-match-wins for the same key, which
  // would clobber those existing `Link` headers; proxy-append is correct.
  response.headers.append("Link", context7LinkHeaderValue());
}

// Set-Cookie values must move one header at a time: `headers.get("set-cookie")`
// returns the edge runtime's comma-joined view of every Set-Cookie on the
// source response, and re-appending that string collapses Supabase's chunked
// session cookies (`sb-*-auth-token.0/.1` + verifier) into a single
// unparseable header (audit H1). `getSetCookie()` returns them individually.
// spec 040: exported for unit tests — behavior unchanged.
export function appendSetCookies(target: Headers, source: Headers): void {
  for (const cookie of source.getSetCookie()) {
    target.append("set-cookie", cookie);
  }
}

// Middleware such as next-intl returns request-header overrides as
// `x-middleware-override-headers` plus one `x-middleware-request-*` header per
// overridden value (next-intl sets X-NEXT-INTL-LOCALE so server components
// resolve the locale from the URL). The response copy in `proxy` skips
// `x-middleware-*` so our own override list (x-nonce, x-pathname, CSP)
// survives; merge the other middleware's overridden request values into the
// forwarded headers first so they are part of that list instead of lost.
export function mergeMiddlewareRequestHeaders(target: Headers, source: Headers): void {
  const prefix = "x-middleware-request-";
  source.forEach((value: string, key: string) => {
    const lowerKey = key.toLowerCase();
    if (lowerKey.startsWith(prefix)) {
      target.set(lowerKey.slice(prefix.length), value);
    }
  });
}

// #543: Masar X is Arabic-first. Strip Accept-Language before calling
// intlMiddleware so a browser's OS language (e.g. en-US on mobile/cloud
// browsers) cannot override defaultLocale ("ar") for a first-time visitor,
// while keeping next-intl's localeDetection enabled so NEXT_LOCALE cookies
// continue to remember an explicit language switch.
// spec 040: exported for unit tests.
export function withoutAcceptLanguage(request: NextRequest): NextRequest {
  if (!request.headers.has("accept-language")) return request;
  const headers = new Headers(request.headers);
  headers.delete("accept-language");
  return new NextRequest(request.url, {
    method: request.method,
    headers,
  });
}

export default async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const nonce = generateNonce();
  const host = request.headers.get("host");

  // R18 (spec 041): desktop loopback Host guard — DNS-rebinding defense for
  // the standalone server the Electron app spawns. Only active in desktop
  // mode; missing Host fails closed. See ./lib/desktop-host.
  if (isDesktopHostForbidden(host)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  try {
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-pathname", pathname);
    requestHeaders.set("x-nonce", nonce);

    const sessionResponse = await updateSession(request);
    const intlResponse = intlMiddleware(withoutAcceptLanguage(request));

    if (intlResponse && isRedirectResponse(intlResponse)) {
      intlResponse.headers.set("x-pathname", pathname);
      addSecurityHeaders(intlResponse, nonce, host);

      appendSetCookies(intlResponse.headers, sessionResponse.headers);

      return intlResponse;
    }

    if (isRedirectResponse(sessionResponse)) {
      sessionResponse.headers.set("x-pathname", pathname);
      addSecurityHeaders(sessionResponse, nonce, host);

      if (intlResponse) {
        appendSetCookies(sessionResponse.headers, intlResponse.headers);
      }

      return sessionResponse;
    }

    // Rebuild from the post-updateSession request: updateSession may have
    // rotated the auth cookies via request.cookies.set, and the downstream
    // RSC/Server-Action render must see the refreshed cookies — forwarding
    // the pre-refresh clone made the server re-refresh with an already
    // consumed token, which Supabase's reuse detection can punish by
    // revoking the whole session family (audit H2, the "randomly logged
    // out" signature).
    const forwardedHeaders = new Headers(request.headers);
    forwardedHeaders.set("x-pathname", pathname);
    forwardedHeaders.set("x-nonce", nonce);
    // Next reads the nonce for its own inline scripts (the Turbopack chunk
    // bootstrap and the RSC payload pushes) from the request's
    // `content-security-policy` header. Setting the CSP on the response alone
    // leaves those scripts nonce-less, and the browser blocks them, so the app
    // never hydrates. The response header keeps its own copy below.
    forwardedHeaders.set("content-security-policy", getCspHeader(nonce, host));

    // next-intl's X-NEXT-INTL-LOCALE override travels on its response as
    // x-middleware-request-*; carry it into our forwarded headers before the
    // override list is built below (the copy loop skips x-middleware-*).
    if (intlResponse) {
      mergeMiddlewareRequestHeaders(forwardedHeaders, intlResponse.headers);
    }

    const finalResponse = NextResponse.next({
      request: {
        headers: forwardedHeaders,
      },
    });

    const baseResponse = intlResponse ?? sessionResponse;
    baseResponse.headers.forEach((value: string, key: string) => {
      const lowerKey = key.toLowerCase();
      if (lowerKey === "set-cookie") return;
      // Next transports middleware request-header overrides in
      // `x-middleware-override-headers` plus one `x-middleware-request-*` per
      // overridden header. Copying those onto the response replaces the
      // override list `NextResponse.next` built above with the narrower one
      // next-intl built, which drops `x-nonce` and `x-pathname`: the render
      // then sees no nonce and CSP blocks every inline script. Only the
      // platform reads these headers; keep ours intact.
      if (lowerKey.startsWith("x-middleware-")) return;
      finalResponse.headers.set(key, value);
    });

    if (intlResponse) {
      appendSetCookies(finalResponse.headers, intlResponse.headers);
    }
    appendSetCookies(finalResponse.headers, sessionResponse.headers);

    finalResponse.headers.set("x-pathname", pathname);
    addSecurityHeaders(finalResponse, nonce, host);
    return finalResponse;
  } catch (error) {
    // On proxy error, log and pass through to page (don't block request)
    logger.error("Proxy error", error, {
      pathname,
    });

    // Return a response that allows the request to proceed
    // The page can handle any remaining auth checks
    const fallbackNonce = generateNonce();
    const fallbackHost = request.headers.get("host");

    // The fallback forwards the request WITH the same nonce it signs the
    // CSP with — previously the forwarded headers carried no x-nonce while
    // the CSP nonce existed, so ThemeScript and every inline bootstrap
    // script were blocked on the error path (audit M1).
    const fallbackHeaders = new Headers(request.headers);
    fallbackHeaders.set("x-pathname", pathname);
    fallbackHeaders.set("x-nonce", fallbackNonce);
    fallbackHeaders.set(
      "content-security-policy",
      getCspHeader(fallbackNonce, fallbackHost),
    );

    const fallbackResponse = NextResponse.next({
      request: {
        headers: fallbackHeaders,
      },
    });
    fallbackResponse.headers.set("x-middleware-error", "true");
    addSecurityHeaders(fallbackResponse, fallbackNonce, fallbackHost);

    return fallbackResponse;
  }
}

export const config = {
  matcher: [
    // sw.js is excluded so the PWA ServiceWorker can register from
    // /sw.js without being locale-redirected by next-intl. ServiceWorker
    // spec forbids scripts behind redirects, so any redirect on the SW
    // URL breaks registration on production.
    //
    // .wasm is excluded so the dotlottie-web WebAssembly blob at
    // /dotlottie-player.wasm is served by Next.js as a static file
    // instead of being routed through the proxy. Without this,
    // next-intl's locale detection treats the request as a missing
    // locale and returns the HTML 404 page (which starts with
    // `<!DOCTYPE html>`), and the library's WebAssembly.instantiate()
    // blows up with "expected magic word 00 61 73 6d, found 3c 21
    // 44 4f" because it's trying to parse HTML as a binary module.
    //
    // Media + text extensions are excluded for the same class of reason
    // (spec 048): /zane/*.mp4 avatar clips hit next-intl's locale
    // redirect and came back as the HTML 404 page on production while
    // the .png poster (already excluded) loaded, and /llms.txt 404ed
    // the same way. Static media/text files under public/ must bypass
    // the proxy and be served straight from the CDN.
    //
    // manifest.webmanifest is excluded for the same class of reason
    // (spec 052): the generated app/manifest.ts route must not be
    // locale-redirected, or PWA installs get the HTML 404 page.
    // manifest.json stays excluded so the next.config rewrite to the
    // generated route also bypasses the proxy.
    "/((?!api|_next/static|_next/image|favicon.ico|manifest.json|manifest.webmanifest|robots.txt|sitemap.xml|animations|sw\\.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|wasm|mp4|webm|mp3|ogg|wav|txt)$).*)",
  ],
};

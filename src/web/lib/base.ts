// Where the app is served on its host: at the root, as every install serves it, or under the path it
// was built for (`vite build --base`), as the public site serves the browser demo at /demo/. The
// app's own paths never hold it: the router adds it to the address and takes it off again
// (main.tsx), lib/base-links.ts adds it to every link the page shows, and a whole address made to
// copy, such as a shared chat's, carries it.

/** The base without its trailing slash: '' at the root of the host, '/demo' under the site. */
export const BASE = import.meta.env.BASE_URL.replace(/\/$/, '')

/** The app's own path of an address on this host, '/demo/inbox' as '/inbox'; null outside the app. */
export function appPath(pathname: string): string | null {
  if (!BASE) return pathname
  if (pathname === BASE) return '/'
  return pathname.startsWith(`${BASE}/`) ? pathname.slice(BASE.length) : null
}

/** A whole address of one of the app's paths, to copy: `https://host/demo/question/q1`. */
export const appUrl = (path: string, origin = globalThis.location?.origin ?? '') =>
  `${origin}${BASE}${path}`

/** The address with a trailing slash taken off a path under the base, or null when it has none to lose. */
export function withoutTrailingSlash(
  { pathname, search, hash }: { pathname: string; search: string; hash: string },
  base = BASE,
): string | null {
  if (!base || pathname === `${base}/` || !pathname.startsWith(`${base}/`)) return null
  if (!pathname.endsWith('/')) return null
  return `${pathname.replace(/\/+$/, '')}${search}${hash}`
}

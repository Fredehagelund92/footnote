// Under a base (lib/base.ts, as the browser demo is built for /demo/), the app's links still
// name its pages from the host's root: the pages, the mock and the service all write "/inbox". The
// router reads and writes the address with the base, and this keeps every link on the page under
// it too, so a link shows, copies and opens in a new tab at the address it goes to. Only an app
// built under a base runs it (main.tsx).

/** The address a link names, under the base: '/inbox' as '/demo/inbox'. Others stay as they are. */
export function underBase(base: string, href: string): string {
  if (!href.startsWith('/') || href.startsWith('//')) return href
  if (href === base || href.startsWith(`${base}/`) || href.startsWith(`${base}?`)) return href
  return `${base}${href}`
}

function keep(base: string, a: Element) {
  const href = a.getAttribute('href')
  if (href === null) return
  const based = underBase(base, href)
  if (based !== href) a.setAttribute('href', based)
}

/** Keeps every link in `root` under `base` from now on: those there now, and each one drawn or changed. */
export function keepLinksUnder(base: string, root: Element = document.body) {
  for (const a of root.querySelectorAll('a[href]')) keep(base, a)
  new MutationObserver((changes) => {
    for (const change of changes) {
      if (change.type === 'attributes') {
        if (change.target instanceof HTMLAnchorElement) keep(base, change.target)
        continue
      }
      for (const node of change.addedNodes) {
        if (!(node instanceof Element)) continue
        if (node instanceof HTMLAnchorElement) keep(base, node)
        for (const a of node.querySelectorAll('a[href]')) keep(base, a)
      }
    }
  }).observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['href'] })
}

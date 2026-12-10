import css from './demo-bar.css?inline'
import { demoBar } from './browser-demo'

// The bar over every screen of the browser demo (browser-demo.ts): what it is, and the way to the
// real thing. It is drawn before the app starts, outside it, so the first paint has it and no
// screen of the app, its sign-in and its error pages included, is without it.

/** Draws the bar at the top of the page and keeps --demo-bar at its height. */
export function showDemoBar() {
  const style = document.createElement('style')
  style.textContent = css
  document.head.append(style)

  const bar = document.createElement('aside')
  bar.dataset.demoBar = ''
  bar.setAttribute('aria-label', demoBar.label)
  const line = document.createElement('p')
  const lead = document.createElement('strong')
  lead.textContent = demoBar.lead
  const link = Object.assign(document.createElement('a'), {
    href: demoBar.href,
    target: '_blank',
    rel: 'noreferrer',
    textContent: demoBar.link,
  })
  line.append(lead, ` ${demoBar.rest} `, link)
  bar.append(line)
  document.body.prepend(bar)

  const root = document.documentElement
  new ResizeObserver(() =>
    root.style.setProperty('--demo-bar', `${bar.getBoundingClientRect().height}px`),
  ).observe(bar)
}

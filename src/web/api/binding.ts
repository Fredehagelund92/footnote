import { createMockApi } from './mock'
import { browserDemo } from './mock/browser-demo'

// The binding this build talks to: the mock binding, as the golden journeys, the unit tests and the
// browser demo use (mock/browser-demo.ts). A build with VITE_API_MODE=http reads binding-http.ts in
// its place (vite.config.ts), so neither build carries the other.

export function binding() {
  const mock = createMockApi({ browserDemo })
  return { api: mock.api, controls: mock.controls }
}

/**
 * `footnote dev --live`: real models in place of the scripted ones. The service reads its provider's
 * key from the environment (the person's shell or .env.local). A key that is missing is asked for at
 * the terminal, never shown as it is typed, and kept only when the person says so, in a file of
 * their own that only they can read. Without a terminal it is refused, naming the variable. No key
 * is ever printed or logged: it goes to the service's environment and, when kept, to that file.
 */
import { randomBytes } from 'node:crypto'
import { chmod, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

/**
 * The providers a key can be asked for, as src/server/modules/models/providers.ts lists them: the
 * variable of its key, of a bearer token a gateway takes instead, and of its address.
 */
export const providerKeys: Readonly<
  Record<
    string,
    { operator: string; key: string; token?: string; address: string; keyOptional?: true }
  >
> = {
  anthropic: {
    operator: 'Anthropic',
    key: 'ANTHROPIC_API_KEY',
    token: 'ANTHROPIC_AUTH_TOKEN',
    address: 'ANTHROPIC_BASE_URL',
  },
  'vercel-gateway': {
    operator: 'Vercel',
    key: 'VERCEL_AI_GATEWAY_API_KEY',
    address: 'VERCEL_AI_GATEWAY_BASE_URL',
  },
  // A server of its own at OPENAI_BASE_URL (Ollama on this computer) may take no key.
  openai: {
    operator: 'OpenAI',
    key: 'OPENAI_API_KEY',
    address: 'OPENAI_BASE_URL',
    keyOptional: true,
  },
}

/** Every role's provider when nothing names another (the service's defaultModel). */
export const DEFAULT_PROVIDER = 'anthropic'

/** The one-line start's models and their prices, which the service reads with real models. */
const MODEL_SETTINGS = [
  'FOOTNOTE_MODEL',
  'FOOTNOTE_MODEL_PRICES',
  'FOOTNOTE_JUDGE_MODEL',
  'FOOTNOTE_JUDGE_MODEL_PRICES',
]

/** Every variable a provider reads: its key, token and address. */
const PROVIDER_VARIABLES = new Set(
  Object.values(providerKeys).flatMap((p) => [p.key, p.address, ...(p.token ? [p.token] : [])]),
)

/** The folder of the person's own footnote settings: FOOTNOTE_CONFIG_DIR, else the system's. */
export function configDir(
  env: Record<string, string | undefined>,
  platform: string = process.platform,
  home: string = homedir(),
): string {
  if (env.FOOTNOTE_CONFIG_DIR) return resolve(env.FOOTNOTE_CONFIG_DIR)
  if (platform === 'darwin') return join(home, 'Library', 'Application Support', 'footnote')
  return join(env.XDG_CONFIG_HOME || join(home, '.config'), 'footnote')
}

/** The file a model key is kept in, when the person says so: theirs, for every checkout. */
export const keysFile = (env: Record<string, string | undefined>) =>
  join(configDir(env), 'model-keys.env')

/** The keys kept in the file, as NAME=value lines; a line that is not a provider's is skipped. */
export async function readKeys(file: string): Promise<Record<string, string>> {
  let text: string
  try {
    text = await readFile(file, 'utf8')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {}
    throw error
  }
  const keys: Record<string, string> = {}
  for (const line of text.split('\n')) {
    const at = line.indexOf('=')
    const name = line.slice(0, at).trim()
    const value = line.slice(at + 1).trim()
    if (at > 0 && PROVIDER_VARIABLES.has(name) && value) keys[name] = value
  }
  return keys
}

/**
 * Keeps a key in the file, beside the ones kept already: the folder and the file for this user
 * only (0700, 0600), written whole or not at all.
 */
export async function keepKey(file: string, name: string, value: string): Promise<void> {
  if (!PROVIDER_VARIABLES.has(name)) throw new Error(`${name} is not a model provider's variable`)
  if (/[\r\n]/.test(value)) throw new Error('A key is one line')
  const keys = { ...(await readKeys(file)), [name]: value }
  const folder = join(file, '..')
  await mkdir(folder, { recursive: true, mode: 0o700 })
  const next = `${file}.${randomBytes(6).toString('hex')}`
  try {
    await writeFile(
      next,
      '# Model keys footnote dev --live reads, kept at your word. Delete this file to forget them.\n' +
        Object.entries(keys)
          .map(([key, kept]) => `${key}=${kept}\n`)
          .join(''),
      { mode: 0o600 },
    )
    await chmod(next, 0o600)
    await rename(next, file)
  } finally {
    await rm(next, { force: true })
  }
}

/** The providers the models use: the one-line start's, else the default. */
export function liveProviders(env: Record<string, string | undefined>): string[] {
  const named = [env.FOOTNOTE_MODEL, env.FOOTNOTE_JUDGE_MODEL]
    .filter((model): model is string => !!model && model.indexOf(':') > 0)
    .map((model) => model.slice(0, model.indexOf(':')))
  return [...new Set(named.length ? named : [DEFAULT_PROVIDER])]
}

/** The first provider the models use that has no key, and the variable to ask for; else null. */
export function missingKey(
  env: Record<string, string | undefined>,
  providers: readonly string[],
): { provider: string; variable: string; operator: string } | null {
  for (const provider of providers) {
    const entry = providerKeys[provider]
    // A provider footnote does not know is the service's to refuse, by name.
    if (!entry) continue
    if (env[entry.key] || (entry.token && env[entry.token])) continue
    if (entry.keyOptional && env[entry.address]) continue
    return { provider, variable: entry.key, operator: entry.operator }
  }
  return null
}

/** Where questions and answers go: each provider's operator, or the server at its own address. */
export function destinations(
  env: Record<string, string | undefined>,
  providers: readonly string[],
): string[] {
  return providers.map((provider) => {
    const entry = providerKeys[provider]
    if (!entry) return provider
    const address = env[entry.address]
    return address && URL.canParse(address)
      ? `the server at ${new URL(address).host}`
      : entry.operator
  })
}

/** What the service is given for real models: MODELS=live, and the model variables set. */
export function liveEnv(env: Record<string, string | undefined>): Record<string, string> {
  const given: Record<string, string> = { MODELS: 'live' }
  for (const name of [...PROVIDER_VARIABLES, ...MODEL_SETTINGS])
    if (env[name]) given[name] = env[name]
  return given
}

export type Live = {
  /** The service's model variables: never printed. */
  env: Record<string, string>
  /** Where questions and answers go, as people read it. */
  to: string[]
  /** The kept keys it uses, by variable, and their file: what to change when one is refused. */
  kept?: { file: string; variables: string[] }
}

export type LiveIo = {
  env: Record<string, string | undefined>
  say(line: string): void
  /** A question whose answer is not shown; absent without a terminal. */
  secret?(question: string): Promise<string>
  ask?(question: string): Promise<string>
}

/**
 * The model variables for footnote dev --live: from the environment, then from the keys the person
 * kept; a key still missing is asked for, and kept only after a yes. A refusal names the variable.
 */
export async function liveModels(io: LiveIo): Promise<Live | { refused: string }> {
  const file = keysFile(io.env)
  // A variable set in the shell or .env.local wins over a kept key; an empty one counts as unset.
  const saved = await readKeys(file)
  const env: Record<string, string | undefined> = { ...saved }
  for (const [name, value] of Object.entries(io.env)) if (value) env[name] = value
  const providers = liveProviders(env)
  const missing = missingKey(env, providers)
  if (missing) {
    const { variable, operator } = missing
    if (!io.secret)
      return {
        refused: `footnote dev --live needs ${variable}, the ${operator} key, and there is no terminal to ask for it: set it in your shell or .env.local, or run footnote dev --live at a terminal.`,
      }
    const key = (
      await io.secret(
        `footnote dev --live needs ${variable}, the ${operator} key. Paste it here (it is not shown): `,
      )
    ).trim()
    if (!key)
      return { refused: `No key was given, so nothing was started. ${variable} is not set.` }
    if (/\s/.test(key)) return { refused: `That is not a key: ${variable} has no spaces.` }
    env[variable] = key
    const keep = io.ask
      ? (
          await io.ask(
            `Keep it in ${file}, which only you can read, so footnote dev --live does not ask again? Type yes to keep it: `,
          )
        )
          .trim()
          .toLowerCase() === 'yes'
      : false
    if (keep) {
      await keepKey(file, variable, key)
      io.say(`Kept ${variable} in ${file}. Delete that file to forget it.`)
    } else io.say(`${variable} is used for this run only.`)
  }
  const variables = Object.keys(saved).filter((name) => env[name] === saved[name])
  return {
    env: liveEnv(env),
    to: destinations(env, providers),
    ...(variables.length ? { kept: { file, variables } } : {}),
  }
}

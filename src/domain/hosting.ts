/**
 * What the person who hosts the app sets where it runs, in a file or a variable, as Settings,
 * Hosting shows it to an Admin: every variable the service reads, and the one the web app reads
 * when it is built, in the groups of docs/configuration.md. The service sends only the values
 * (src/server/config/hosting.ts), and only for the variables listed here; the names and the groups
 * are the same for every install. A variable marked `secret` is never sent, only whether it is set.
 */

/** When a change of the value takes effect: after a restart, after a new build of the web app, or both. */
export type HostingEffect = 'restart' | 'build' | 'both'

export type HostingVariable = {
  /** The variable's name, as the file or the environment holds it. */
  key: string
  /** What it sets, in plain words: the row's name. */
  name: string
  /** A line on what it does, when the name needs one. */
  hint?: string
  /** A key, a token or an address with a password: shown only as set or not set. */
  secret?: true
  /** Read when the web app is built rather than when it starts. Unset: after a restart. */
  effect?: Exclude<HostingEffect, 'restart'>
  /** It only starts a value: once the app runs, an Admin's change of that value wins. */
  starts?: true
}

export type HostingGroup = {
  id: string
  title: string
  description: string
  /** The page of the public docs that says more, by its slug (docs/<slug>.md), and its title. */
  doc: string
  guide: string
  variables: readonly HostingVariable[]
  /** One more line under the group, for what it leaves out. */
  note?: string
}

export const hostingGroups = [
  {
    id: 'service',
    title: 'The service',
    description: 'How it runs: its mode, its address, how much it logs and its background jobs.',
    doc: 'configuration',
    guide: 'Service settings',
    variables: [
      {
        key: 'NODE_ENV',
        name: 'Mode',
        hint: 'Production turns off the people picker and the demo.',
      },
      { key: 'HOST', name: 'Address it listens on' },
      { key: 'PORT', name: 'Port it listens on' },
      { key: 'LOG_LEVEL', name: 'How much it writes to its log' },
      {
        key: 'FOOTNOTE_JOBS',
        name: 'Background jobs',
        hint: 'off runs none: syncs, checks and clean-up wait.',
      },
    ],
  },
  {
    id: 'database',
    title: 'The database',
    description: 'The connections it uses. Each holds a password, so only whether it is set shows.',
    doc: 'configuration',
    guide: 'Service settings',
    variables: [
      { key: 'DATABASE_URL', name: "The app's own database role", secret: true },
      {
        key: 'DATABASE_URL_SERVE',
        name: 'The restricted role that serves agents',
        hint: 'Unset, it is the role above with its user changed.',
        secret: true,
      },
    ],
    note: 'The commands that prepare the database also read DATABASE_URL_MIGRATE, DATABASE_URL_BOOTSTRAP, DATABASE_URL_SEED and SEED_DEMO. The running app does not, so they are not listed.',
  },
  {
    id: 'sign-in',
    title: 'Sign-in',
    description: 'How people sign in, and how long a browser stays signed in.',
    doc: 'company-sign-in',
    guide: 'Set up company sign-in',
    variables: [
      {
        key: 'FOOTNOTE_AUTH',
        name: 'How people sign in',
        hint: 'oidc is the company account. dev and demo are a people picker.',
      },
      { key: 'FOOTNOTE_DEV_PEOPLE_FILE', name: "The people picker's list of people" },
      { key: 'FOOTNOTE_OIDC_ISSUER', name: "The company account's provider (issuer)" },
      { key: 'FOOTNOTE_OIDC_CLIENT_ID', name: "This app's id at the provider" },
      {
        key: 'FOOTNOTE_OIDC_CLIENT_SECRET_FILE',
        name: "File with this app's secret at the provider",
        hint: 'The secret stays in the file. Only its path shows.',
      },
      { key: 'FOOTNOTE_OIDC_REDIRECT_URL', name: 'Address the provider sends people back to' },
      { key: 'FOOTNOTE_OIDC_SCOPES', name: 'What sign-in asks the provider for (scopes)' },
      { key: 'FOOTNOTE_OIDC_GROUPS_CLAIM', name: "Where the provider lists a person's groups" },
      { key: 'FOOTNOTE_OIDC_ADMIN_GROUPS', name: 'Groups that join as Admin without an invite' },
      { key: 'FOOTNOTE_OIDC_MEMBER_GROUPS', name: 'Groups that join as Member without an invite' },
      { key: 'FOOTNOTE_OIDC_NAME', name: "The provider's name on the sign-in button" },
      { key: 'FOOTNOTE_SESSION_IDLE_HOURS', name: 'Hours unused before a browser is signed out' },
      {
        key: 'FOOTNOTE_SESSION_MAX_DAYS',
        name: 'Days after sign-in before a browser is signed out',
      },
      {
        key: 'FOOTNOTE_WEB_ORIGINS',
        name: "The app's addresses",
        hint: 'The first is its public address. Links go there.',
      },
      {
        key: 'FOOTNOTE_TRUSTED_PROXIES',
        name: 'Proxies whose forwarded address it believes',
        hint: 'Unset behind a proxy, every caller shares one request limit.',
      },
    ],
  },
  {
    id: 'agents',
    title: 'Agent sign-in',
    description: 'How agents connect and sign in, and how long they stay connected.',
    doc: 'agent-sign-in-settings',
    guide: 'Agent sign-in settings',
    variables: [
      { key: 'MCP_RESOURCE_URL', name: 'The address agents connect to' },
      {
        key: 'FOOTNOTE_LOGIN_SERVER',
        name: 'Which login server agents use',
        hint: 'builtin runs it here. external trusts another one. off turns it off.',
      },
      { key: 'FOOTNOTE_OAUTH_ISSUER', name: "The login server's address (issuer)" },
      { key: 'FOOTNOTE_OAUTH_CONSENT_URL', name: 'Page where a person approves an agent' },
      { key: 'FOOTNOTE_OAUTH_SIGNING_KEY_FILE', name: 'File with the key that signs agent tokens' },
      {
        key: 'FOOTNOTE_OAUTH_PREVIOUS_KEY_FILES',
        name: 'Earlier signing keys, kept after a change of key',
      },
      {
        key: 'FOOTNOTE_OAUTH_DYNAMIC_REGISTRATION',
        name: 'Agents may register themselves',
        hint: 'Off in production unless it is set to on.',
      },
      {
        key: 'FOOTNOTE_OAUTH_REFRESH_IDLE_HOURS',
        name: 'Hours unused before an agent is signed out',
      },
      {
        key: 'FOOTNOTE_OAUTH_CONNECTION_DAYS',
        name: 'Days an agent stays connected after sign-in',
      },
      {
        key: 'MCP_DEV_KEY_FILE',
        name: 'File with the key for dev tokens',
        hint: 'Production refuses dev tokens.',
      },
      { key: 'MCP_AUTH_ISSUER', name: 'Another login server: whose tokens it trusts' },
      { key: 'MCP_AUTH_JWKS_URL', name: 'Another login server: where its keys are' },
      {
        key: 'FOOTNOTE_MCP_APPS',
        name: "Draft card in an agent's chat (a trial)",
        hint: "on shows a read-only card of the person's draft.",
      },
    ],
  },
  {
    id: 'models',
    title: 'Models',
    description: 'Whether real models answer, with which keys, and the models they start with.',
    doc: 'model-providers',
    guide: 'Choose a model provider',
    variables: [
      {
        key: 'MODELS',
        name: 'Real models or scripted ones',
        hint: 'live sends questions to the provider. mock sends nothing.',
      },
      { key: 'ANTHROPIC_API_KEY', name: 'Anthropic key', secret: true },
      {
        key: 'ANTHROPIC_AUTH_TOKEN',
        name: "A gateway's token, in place of the Anthropic key",
        secret: true,
      },
      { key: 'ANTHROPIC_BASE_URL', name: 'Address of a server that speaks Anthropic' },
      { key: 'VERCEL_AI_GATEWAY_API_KEY', name: 'Vercel AI Gateway key', secret: true },
      { key: 'VERCEL_AI_GATEWAY_BASE_URL', name: 'Vercel AI Gateway address' },
      { key: 'OPENAI_API_KEY', name: 'OpenAI key', secret: true },
      { key: 'OPENAI_BASE_URL', name: 'Address of a server that speaks OpenAI' },
      { key: 'FOOTNOTE_MODEL', name: 'Model every role starts with', starts: true },
      {
        key: 'FOOTNOTE_MODEL_PRICES',
        name: 'Its prices, for a model the provider does not list',
        starts: true,
      },
      { key: 'FOOTNOTE_JUDGE_MODEL', name: 'Model the test judge starts with', starts: true },
      { key: 'FOOTNOTE_JUDGE_MODEL_PRICES', name: "The judge's prices", starts: true },
    ],
  },
  {
    id: 'connectors',
    title: 'Connectors',
    description: 'The definitions the server reads itself, and what connectors may reach.',
    doc: 'configuration',
    guide: 'Service settings',
    variables: [
      {
        key: 'CUBE_MODEL_DIR',
        name: 'Folder of model files',
        hint: 'Unset, the server has no model folder of its own.',
      },
      { key: 'FOOTNOTE_SERVER_FOLDERS', name: 'Folders on the server, by connector' },
      { key: 'FOOTNOTE_DOMAIN_OVERRIDES', name: 'File that maps views to domains' },
      { key: 'CUBE_RENAMES_FILE', name: 'File of renamed members, old to new' },
      {
        key: 'CUBE_VIEWS_FILE',
        name: 'File of the views to read',
        hint: 'It applies until an Admin chooses the views in Integrations.',
        starts: true,
      },
      { key: 'CUBE_COMPILE_TIMEOUT_SECONDS', name: 'Seconds the model may take to compile' },
      { key: 'CUBE_COMPILE_MEMORY_MB', name: 'Memory the model may use to compile, in MB' },
      {
        key: 'FOOTNOTE_EGRESS_PRIVATE_HOSTS',
        name: 'Private hosts connectors may reach over https',
        hint: 'An Admin cannot add one in the app.',
      },
      {
        key: 'FOOTNOTE_SECRETS_DIR',
        name: 'Folder that keeps the tokens of added sources',
        hint: 'Unset, a source that needs a token cannot be added.',
      },
    ],
  },
  {
    id: 'product',
    title: 'The product',
    description:
      "Its name, this install's label, where support mail goes, and three test switches.",
    doc: 'configuration',
    guide: 'Service settings',
    variables: [
      {
        key: 'FOOTNOTE_PRODUCT_NAME',
        name: "The product's name",
        hint: 'The web app and the docs take it when they are built.',
        effect: 'both',
      },
      { key: 'FOOTNOTE_PROFILE_LABEL', name: 'A name for this install, in the header' },
      {
        key: 'FOOTNOTE_SUPPORT_EMAIL',
        name: 'Where Contact support writes',
        hint: "Unset, it opens the project's issues on GitHub.",
        effect: 'build',
      },
      {
        key: 'FOOTNOTE_METRICS_TOKEN',
        name: 'Token a scraper presents at /metrics',
        hint: 'Unset turns /metrics off.',
        secret: true,
      },
      {
        key: 'FOOTNOTE_FIXED_TODAY',
        name: 'A fixed today, for demos and tests',
        hint: 'Refused in production.',
      },
      {
        key: 'FOOTNOTE_WEB_READ_LOOPBACK',
        name: 'Read pages on this computer, for tests',
        hint: 'Refused in production.',
      },
      {
        key: 'FOOTNOTE_LAB_DRIVERS',
        name: 'Tell agents drivers, for the drivers test',
        hint: 'On for the demo unless off. Refused in production.',
      },
    ],
  },
] as const satisfies readonly HostingGroup[]

export type HostingKey = (typeof hostingGroups)[number]['variables'][number]['key']

/** Every variable, in the page's order. */
export const hostingVariables: readonly HostingVariable[] = hostingGroups.flatMap(
  (g): readonly HostingVariable[] => g.variables,
)

/** The variables the web app reads when it is built: the service does not know their values. */
export const builtVariables = hostingVariables
  .filter((v) => v.effect === 'build')
  .map((v) => v.key as HostingKey)

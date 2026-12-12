import { defineManifest } from '../../domain/define-manifest.ts'

/**
 * Databricks metric views: the measures and fields of the metric views in one Unity Catalog
 * catalog, read through Unity Catalog's REST API with plain GETs, so a read starts no SQL
 * warehouse. A read signs in as a service principal (OAuth, a token that reads Unity Catalog
 * only) or with a personal access token, lists the metric views of the schemas it is given, and
 * reads each one's YAML and columns. Its marks see each calculation (CON-505). It writes nothing.
 *
 * It was built from Databricks' documentation and public samples, and has not yet been run
 * against a live workspace: README.md lists what is still to confirm, and `unverified.ts` holds
 * every assumption about Databricks' answers in one place.
 */
export const manifest = defineManifest({
  id: 'databricks-metric-views',
  version: '1.0.0',
  footnote: '^3.3',
  kind: 'definitions',
  tool: 'Databricks',
  title: 'Databricks metric views',
  summary:
    'Measures and fields of the metric views in a Unity Catalog catalog, read through its API without a SQL warehouse.',
  icon: 'database',
  docs: './README.md',
  maintainer: { name: 'Core team' },
  support: 'core',
  maturity: 'experimental',
  refPrefix: 'databricks',
  config: {
    fields: [
      {
        key: 'address',
        kind: 'address',
        label: 'Workspace address',
        description: 'The address of the Databricks workspace, as your browser shows it.',
        required: true,
        placeholder: 'https://dbc-a1b2c3d4-e5f6.cloud.databricks.com',
      },
      {
        key: 'catalog',
        kind: 'text',
        label: 'Catalog',
        description: 'The Unity Catalog catalog that holds the metric views.',
        required: true,
        placeholder: 'main',
        pattern: '^[^\\s./`]{1,255}$',
        patternMessage: 'Give one catalog’s name, with no dots or spaces.',
      },
      {
        key: 'schemas',
        kind: 'text',
        label: 'Schemas',
        description:
          'The schemas to read, separated by commas. Leave it empty to read every schema of the catalog the sign-in may use.',
        placeholder: 'sales, marketing',
        pattern: '^\\s*[^\\s,./`]{1,255}(\\s*,\\s*[^\\s,./`]{1,255}){0,49}\\s*$',
        patternMessage: 'Give at most 50 schema names, separated by commas.',
        maxLength: 2_000,
      },
      {
        key: 'signIn',
        kind: 'radio',
        label: 'Sign in with',
        description: 'How we sign in to the workspace.',
        required: true,
        default: 'oauth',
        options: [
          {
            value: 'oauth',
            label: 'A service principal',
            description:
              'Its OAuth secret is traded for a token that can only read Unity Catalog, for one read.',
          },
          {
            value: 'token',
            label: 'A personal access token',
            description: 'Sent as it is with each request. Give it the narrowest scope you can.',
          },
        ],
      },
      {
        key: 'clientId',
        kind: 'text',
        label: 'Application ID',
        description: 'The service principal’s application ID, as its page in Databricks shows it.',
        required: true,
        placeholder: '00000000-0000-0000-0000-000000000000',
        pattern: '^[A-Za-z0-9-]{1,100}$',
        patternMessage:
          'Give the application ID as Databricks shows it: letters, digits and dashes.',
        visibleIf: { field: 'signIn', equals: 'oauth' },
      },
    ],
  },
  secrets: [
    {
      key: 'clientSecret',
      label: 'OAuth secret',
      description:
        'The service principal’s OAuth secret. We send it only to the workspace, to ask for a token that reads Unity Catalog for one read, keep it in a secret store and never show it again.',
      required: true,
      boundTo: ['address', 'clientId'],
      visibleIf: { field: 'signIn', equals: 'oauth' },
    },
    {
      key: 'token',
      label: 'Access token',
      description:
        'A personal access token. We send it only to the workspace, keep it in a secret store and never show it again.',
      required: true,
      boundTo: ['address'],
      visibleIf: { field: 'signIn', equals: 'token' },
    },
  ],
  access: [
    'USE CATALOG on the catalog, USE SCHEMA on each schema, and SELECT on each metric view to read. Unity Catalog shows a metric view’s YAML only to whoever may select from it.',
    'SELECT on a metric view also lets the sign-in query its figures. We never do: a read uses Unity Catalog’s API alone, starts no SQL warehouse and writes nothing.',
    'With a service principal we ask for a token that can only read Unity Catalog, for one read.',
  ],
  // The workspace is the one host: its API, and, for a service principal, its token endpoint.
  egress: { hosts: [{ fromField: 'address', signIn: true }] },
  capabilities: {
    discover: false,
    // A digest of what the listing said is its cursor: metric views that did not change are not mapped again.
    incremental: true,
    deletions: 'full-listing',
    domain: 'hint',
    marks: 'meaning',
    mergeDimensions: 'never',
  },
  schedule: { default: 'PT1H', minimum: 'PT15M' },
  staleAfter: 'PT6H',
  limits: { timeoutSeconds: 300, maxRecords: 100_000 },
  warnings: {
    not_a_workspace: {
      level: 'warning',
      title: 'This is not a Databricks workspace',
      detail:
        'Copy the workspace’s address from your browser, such as https://dbc-a1b2c3d4-e5f6.cloud.databricks.com.',
    },
    schema_not_found: {
      level: 'warning',
      title: 'A schema was not found',
      detail:
        'The catalog has no schema of that name the sign-in may use. The read is in part, so what was read of it before stays as it was.',
    },
    scope_refused: {
      level: 'warning',
      title: 'The OAuth secret cannot read Unity Catalog',
      detail:
        'Make an OAuth secret whose scopes include unity-catalog, with read access, or all APIs.',
    },
    unreadable_view: {
      level: 'warning',
      title: 'A metric view could not be read',
      detail:
        'Its YAML or its columns are not what Databricks writes for a metric view. It is left out, and the read is in part, so what was read of it before stays as it was.',
    },
    unknown_version: {
      level: 'info',
      title: 'A metric view of a version we do not know',
      detail:
        'It is read as far as its keys are ones we know. A newer Databricks may mean more by it.',
    },
    description_cut: {
      level: 'info',
      title: 'A description was cut',
      detail: 'Only the first 500 characters of a description are kept, as a copy.',
    },
    unkept_name: {
      level: 'info',
      title: 'A name we cannot keep',
      detail:
        'A measure or field whose name holds a dot, or is too long for a reference, is left out. Rename it to read it.',
    },
    same_name: {
      level: 'warning',
      title: 'Two members share a name',
      detail: 'Databricks names them without regard to case. Only the first is kept.',
    },
  },
  markVersion: 1,
})

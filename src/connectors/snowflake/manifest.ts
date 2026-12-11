import { defineManifest } from '../../domain/define-manifest.ts'

const live = { field: 'location', equals: 'account' }
const inGit = { field: 'location', equals: 'git' }
/** A Snowflake identifier as SQL takes it: unquoted, or in double quotes. */
const identifier = '^([A-Za-z_][A-Za-z0-9_$]{0,254}|"[^"]{1,255}")$'
const identifierMessage =
  'Give the name as Snowflake takes it in SQL: letters, digits, _ and $, or the whole name in double quotes.'

/**
 * Snowflake semantic views: the public dimensions and metrics of the semantic views in one schema,
 * read from Snowflake through its SQL API with a key-pair user that can see their definitions and
 * nothing else, or from the YAML a pipeline exported to a Git repository or a folder on the
 * server. A read takes each view's definition: never data, sample values or a query, and it writes
 * nothing to Snowflake. Built from Snowflake's documentation and public samples, not yet verified
 * against a live account (README, "Not yet confirmed").
 */
export const manifest = defineManifest({
  id: 'snowflake',
  version: '1.0.0',
  footnote: '^3.3',
  kind: 'definitions',
  tool: 'Snowflake',
  title: 'Snowflake semantic views',
  summary:
    'Metrics and dimensions, read from the definitions of the semantic views in a Snowflake schema.',
  icon: 'database',
  docs: './README.md',
  maintainer: { name: 'Core team' },
  support: 'core',
  maturity: 'experimental',
  refPrefix: 'snowflake',
  config: {
    fields: [
      {
        key: 'location',
        kind: 'radio',
        label: 'Where the views are read',
        description:
          'Read each view from Snowflake, or from the YAML your pipeline exports with SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW.',
        required: true,
        options: [
          {
            value: 'account',
            label: 'Snowflake account',
            description:
              'Through the SQL API, as a user that can see the views’ definitions and no data.',
            recipe: {
              lead: 'Make a role that can see the semantic views and query nothing, and a service user that signs in with a key pair. Give us the private key below.',
              code: `CREATE ROLE footnote_reader;
GRANT USAGE ON DATABASE analytics TO ROLE footnote_reader;
GRANT USAGE ON SCHEMA analytics.semantic TO ROLE footnote_reader;
GRANT REFERENCES ON ALL SEMANTIC VIEWS IN SCHEMA analytics.semantic
  TO ROLE footnote_reader;
GRANT REFERENCES ON FUTURE SEMANTIC VIEWS IN SCHEMA analytics.semantic
  TO ROLE footnote_reader;
CREATE USER footnote_svc TYPE = SERVICE DEFAULT_ROLE = footnote_reader
  RSA_PUBLIC_KEY = '<the public key, without its first and last lines>';
GRANT ROLE footnote_reader TO USER footnote_svc;`,
            },
          },
          {
            value: 'git',
            label: 'Git repository',
            description: 'A folder your pipeline commits each view’s YAML to, one file a view.',
            recipe: {
              lead: 'Export each view from your pipeline, one file a view, then make a token that can read this repository and nothing else.',
              code: `snow sql --format JSON -q "SELECT SYSTEM\\$READ_YAML_FROM_SEMANTIC_VIEW(
  'analytics.semantic.revenue') AS yaml" | jq -r '.[0].YAML' \\
  > semantic/revenue.yaml
git add semantic
git diff --cached --quiet || git commit -m "Update the semantic views"
git push`,
            },
          },
          {
            value: 'folder',
            label: 'Server folder',
            description: 'A folder of exported views on the machine that runs this service.',
            serverOnly: true,
            recipe: {
              lead: 'Whoever runs the service names a folder that holds one YAML file for each view, in FOOTNOTE_SERVER_FOLDERS. It then shows here as one of the server’s own sources.',
              code: `FOOTNOTE_SERVER_FOLDERS='{"snowflake":"/path/to/semantic-views"}'`,
            },
          },
        ],
      },
      {
        key: 'address',
        kind: 'address',
        label: 'Account address',
        description:
          'The address you reach your Snowflake account at, as its account details show it. We send statements there and nowhere else.',
        required: true,
        placeholder: 'https://myorg-myaccount.snowflakecomputing.com',
        visibleIf: live,
      },
      {
        key: 'user',
        kind: 'text',
        label: 'User',
        description: 'The Snowflake user that signs in with the key below.',
        required: true,
        placeholder: 'FOOTNOTE_SVC',
        pattern: '^[A-Za-z0-9_.@$+-]{1,255}$',
        patternMessage: 'Give the user’s name, as SHOW USERS lists it.',
        visibleIf: live,
      },
      {
        key: 'database',
        kind: 'text',
        label: 'Database',
        description: 'The database that holds the semantic views.',
        required: true,
        placeholder: 'ANALYTICS',
        pattern: identifier,
        patternMessage: identifierMessage,
        visibleIf: live,
      },
      {
        key: 'schema',
        kind: 'text',
        label: 'Schema',
        description:
          'The schema that holds the semantic views. We read every view in it the user can see.',
        required: true,
        placeholder: 'SEMANTIC',
        pattern: identifier,
        patternMessage: identifierMessage,
        visibleIf: live,
      },
      {
        key: 'role',
        kind: 'text',
        label: 'Role',
        description: 'The role the statements run as. Leave it empty for the user’s default role.',
        pattern: identifier,
        patternMessage: identifierMessage,
        advanced: true,
        visibleIf: live,
      },
      {
        key: 'warehouse',
        kind: 'text',
        label: 'Warehouse',
        description:
          'Reading a definition should need no warehouse. Name one only if Snowflake asks for it: a read then runs a few seconds on it.',
        pattern: identifier,
        patternMessage: identifierMessage,
        advanced: true,
        visibleIf: live,
      },
      {
        key: 'account',
        kind: 'text',
        label: 'Account identifier',
        description:
          'The account the key signs in to, such as MYORG-MYACCOUNT. Leave it empty to take it from the address, up to its first dot.',
        pattern: '^[A-Za-z0-9_-]{1,255}$',
        patternMessage: 'Use letters, digits, _ and -, such as MYORG-MYACCOUNT.',
        advanced: true,
        visibleIf: live,
      },
      {
        key: 'repository',
        kind: 'address',
        label: 'Repository',
        description: 'The https address of the Git repository that holds the views’ YAML.',
        required: true,
        placeholder: 'https://git.example.com/analytics/semantic-views.git',
        visibleIf: inGit,
      },
      {
        key: 'ref',
        kind: 'ref',
        label: 'Branch, tag or commit',
        description:
          'We read the files as they are there. A tag or a commit stays the same, and a branch moves with each change.',
        required: true,
        default: 'main',
        visibleIf: inGit,
      },
      {
        key: 'folder',
        kind: 'path',
        label: 'Folder',
        description:
          'The folder that holds one YAML file for each view, such as semantic. Leave it empty when they are at the top.',
        visibleIf: inGit,
      },
      {
        key: 'username',
        kind: 'text',
        label: 'User name for the token',
        description:
          'Some Git hosts ask for a user name with the token, and most take any. If you leave it empty, we send x-access-token.',
        pattern: '^[A-Za-z0-9._@+-]{1,100}$',
        patternMessage: 'Use letters, digits and . _ @ + - only.',
        advanced: true,
        visibleIf: inGit,
      },
    ],
  },
  secrets: [
    {
      key: 'privateKey',
      label: 'Private key',
      description:
        'The user’s private key, unencrypted, in PKCS #8 (rsa_key.p8). We sign each request with it, keep it in a secret store and never show it again.',
      required: true,
      file: true,
      boundTo: ['address', 'user', 'account'],
      visibleIf: live,
    },
    {
      key: 'token',
      label: 'Read-only token',
      description:
        'A token that can read this repository and nothing else. We keep it in a secret store and never show it again. Leave it empty for a public repository.',
      boundTo: ['repository'],
      visibleIf: inGit,
    },
  ],
  access: [
    'A role with REFERENCES on the semantic views: it sees their definitions and queries no data. We never write to Snowflake.',
    'A read sends only SHOW SEMANTIC VIEWS and SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW, and keeps no SQL, sample value, verified query or instruction.',
    'Or read access to the repository that holds the exported views, and nothing in Snowflake.',
  ],
  // The SQL API takes each statement as a POST to the account, with a token signed by the key.
  egress: {
    hosts: [{ fromField: 'address', signIn: true }, { fromField: 'repository' }],
    git: true,
  },
  capabilities: {
    discover: false,
    // A read whose views are as the last read found them changes nothing.
    incremental: true,
    deletions: 'full-listing',
    domain: 'hint',
    marks: 'meaning',
    // Each view's tables are its own: `orders/status` of one view is not another's.
    mergeDimensions: 'never',
    serverFolder: true,
  },
  schedule: { default: 'PT1H', minimum: 'PT15M' },
  staleAfter: 'PT6H',
  limits: { timeoutSeconds: 120, maxRecords: 100_000 },
  warnings: {
    not_a_semantic_view: {
      level: 'warning',
      title: 'This is not a semantic view’s YAML',
      detail:
        'Export each view with SYSTEM$READ_YAML_FROM_SEMANTIC_VIEW, one file a view, and point the folder at them.',
    },
    unreadable_view: {
      level: 'warning',
      title: 'A view could not be read',
      detail:
        'Snowflake did not give its definition, or gave one we do not read. It is left out, and the read is in part, so what was read of it before stays as it was.',
    },
    unresolved_metric: {
      level: 'warning',
      title: 'A member is built on something the view does not hold',
      detail:
        'It is left out, and the read is in part, so what was read of it before stays as it was.',
    },
    same_name: {
      level: 'warning',
      title: 'Two members or views share a name',
      detail: 'Only one is kept: a metric over a dimension. Rename one of them to read both.',
    },
    unusable_name: {
      level: 'warning',
      title: 'A name we cannot keep',
      detail:
        'A name with a space, a dot or a sign other than _ and - is left out. Rename it in Snowflake to read it.',
    },
    description_cut: {
      level: 'info',
      title: 'A description was cut',
      detail: 'Only the first 500 characters of a description are kept, as a copy.',
    },
    unknown_type: {
      level: 'info',
      title: 'A type we do not know',
      detail: 'The definition is kept with no type. A newer Snowflake may have added it.',
    },
    imports_views: {
      level: 'info',
      title: 'This view imports other views',
      detail:
        'Only the members it defines itself are read here. Read an imported view from its own schema to read its members.',
    },
    warehouse_needed: {
      level: 'warning',
      title: 'Snowflake asks for a warehouse',
      detail:
        'Name an extra-small warehouse the role may use, under More settings. A read runs a few seconds on it.',
    },
    statement_refused: {
      level: 'warning',
      title: 'Snowflake refused a statement',
      detail: 'Check that the role can see the schema and its semantic views, then read again.',
    },
    key_encrypted: {
      level: 'warning',
      title: 'The private key is encrypted',
      detail:
        'Give the key unencrypted, in PKCS #8: openssl pkcs8 -topk8 -nocrypt. We keep it in a secret store.',
    },
    key_pkcs1: {
      level: 'warning',
      title: 'The private key is in the older RSA form',
      detail:
        'Turn it into PKCS #8: openssl pkcs8 -topk8 -nocrypt -in rsa_key.pem -out rsa_key.p8.',
    },
    not_a_key: {
      level: 'warning',
      title: 'This is not an RSA private key',
      detail: 'Give the private key file, rsa_key.p8, that begins with BEGIN PRIVATE KEY.',
    },
  },
  markVersion: 1,
})

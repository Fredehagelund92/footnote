import js from '@eslint/js'
import betterTailwind from 'eslint-plugin-better-tailwindcss'
import { boundaryConfigs, serverOnlyImports } from './eslint.boundaries.js'
import { webClassRules, webClassRulesExcept } from './eslint.class-rules.js'
import marketNames, { marketDemoWorld } from './eslint.market-names.js'
import motion from './eslint.motion.js'
import { plainWordsConfigs } from './eslint.plain-words.js'
import productName from './eslint.product-name.js'
import reportedWrites, { writesStillToReport } from './eslint.reported-writes.js'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

/*
  Guard rails for UI code (see CONTRIBUTING.md). The Tailwind rules read the real theme from
  src/web/styles/index.css, so a class that tokens.css does not define is reported as unknown.
*/

const restrict = (rules) => rules.map(({ pattern, message }) => ({ pattern, message }))

/*
  The web app (src/web) follows design contract v2. Its pages may switch on the viewport; anything
  that can sit in the dock reads its container instead (contract 3.6). These are the dock's own
  parts.
*/
const webFiles = ['src/web/**/*.{ts,tsx}']
const webDockFiles = [
  'src/web/components/footnote/fact-peek.tsx',
  'src/web/components/footnote/definition-peek.tsx',
  'src/web/components/footnote/peek.tsx',
  'src/web/components/footnote/where-panel.tsx',
  'src/web/components/footnote/share-answer.tsx',
  'src/web/components/footnote/answer.tsx',
  'src/web/components/obs/answer-panel.tsx',
  'src/web/components/agent-preview.tsx',
]

const bannedImports = [
  {
    group: ['@radix-ui/*', 'radix-ui'],
    message: 'Components are built on Base UI. Do not mix a second component base.',
  },
  { group: ['vaul'], message: 'vaul is unmaintained. Use the Drawer or Sheet from components/ui.' },
  { group: ['framer-motion'], message: 'Use CSS transitions, or Motion through LazyMotion.' },
  { group: ['@magicui/*', 'magicui-cli'], message: 'No decorative animated component sets.' },
  ...serverOnlyImports,
]
const iconImports = {
  group: ['lucide-react', 'lucide-react/*'],
  message: 'Import icons from "@/components/icons" so there is one icon module.',
}
const webBannedImports = [
  ...bannedImports,
  iconImports,
  {
    regex: '^sonner$',
    message: 'Say it with "@/lib/toast": each toast keeps its own time, with a bar and Close.',
  },
]

const styleProperties =
  '/^(padding|margin|gap|rowGap|columnGap|color|background|backgroundColor|borderColor|fill|stroke)/'

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'src/web/routeTree.gen.ts',
      'src/web/lib/cn-tables.gen.ts',
      // Deliberately wrong code that tests/lint/guard-rails.test.ts lints on purpose.
      'tests/lint/fixtures/**',
      // The private overlay is never committed (.gitignore).
      'overlay/**',
      // The site, with its dependencies kept out of the app's (site/README.md).
      'site/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      // TanStack Router signals not found and redirects by throwing its own objects.
      '@typescript-eslint/only-throw-error': [
        'error',
        {
          allow: [
            {
              from: 'package',
              package: '@tanstack/router-core',
              name: ['NotFoundError', 'Redirect'],
            },
          ],
        },
      ],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },
  {
    files: ['**/*.js', '**/*.mjs'],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    // vite.config.ts puts the storage key in place of THEME_KEY when it inlines the file.
    files: ['src/web/theme-bootstrap.js'],
    languageOptions: { globals: { ...globals.browser, THEME_KEY: 'readonly' } },
  },
  {
    files: [
      '*.{js,ts}',
      'scripts/**',
      'src/server/**',
      'tests/e2e/**',
      'tests/e2e-seed/**',
      'tests/e2e-own/**',
      'tests/lint/**',
      'tests/server/**',
      'tests/integration/**',
      'tests/figures/**',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  {
    files: webFiles,
    languageOptions: { globals: { ...globals.browser } },
    plugins: { 'react-hooks': reactHooks },
    rules: { ...reactHooks.configs.flat.recommended.rules },
  },
  {
    files: webFiles,
    plugins: { 'better-tailwindcss': betterTailwind, motion },
    settings: {
      'better-tailwindcss': {
        entryPoint: 'src/web/styles/index.css',
        cwd: import.meta.dirname,
      },
    },
    rules: {
      ...betterTailwind.configs['correctness-error']?.rules,
      // Classes a stylesheet of the app's own styles by name rather than as a utility: the
      // editor's (components/editor/style.css and static-renderer/style.css), Context by time's
      // (pages/context-time.css), History's (components/footnote/history-window.css and
      // version-history.css), the Ask composer's placeholder, a mention in the editor, and
      // sonner's toaster.
      'better-tailwindcss/no-unknown-classes': [
        'error',
        {
          ignore: ['^rte-', '^time-', '^history-', '^ask-composer$', '^mention-node$', '^toaster$'],
        },
      ],
      'better-tailwindcss/enforce-consistent-class-order': 'error',
      'better-tailwindcss/no-duplicate-classes': 'error',
      'better-tailwindcss/no-restricted-classes': [
        'error',
        { restrict: restrict(webClassRulesExcept('viewport-variant')) },
      ],
      'motion/animate-none': 'error',
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            ...webBannedImports,
            {
              group: ['@/api/mock', '@/api/mock/*', '**/api/mock', '**/api/mock/*'],
              message:
                'Read and write through "@/api" and its queries; only the api folder knows the mock binding.',
            },
          ],
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector: `JSXAttribute[name.name='style'] > JSXExpressionContainer > ObjectExpression > Property[key.name=${styleProperties}]`,
          message: 'Spacing and colour come from tokens. Use utility classes, not inline style.',
        },
      ],
    },
  },
  {
    // A write the screen lets go of says what happens when it fails (eslint.reported-writes.js).
    files: webFiles,
    ignores: writesStillToReport,
    plugins: { writes: reportedWrites },
    rules: { 'writes/reported': 'error' },
  },
  {
    // Market is a dimension like any other: no code names it (eslint.market-names.js).
    files: ['src/**/*.{ts,tsx}'],
    ignores: marketDemoWorld,
    plugins: { dimensions: marketNames },
    rules: { 'dimensions/market-names': 'error' },
  },
  {
    // The api folder binds the mock binding behind FootnoteApi, so it may import it.
    files: ['src/web/api/**/*.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: webBannedImports }] },
  },
  {
    // The boundaries test's front-end fixtures (tests/lint/boundaries.test.ts) meet the app's
    // import bans, as src/web does.
    files: ['tests/lint/fixtures/boundaries/src/web/**/*.{ts,tsx}'],
    rules: { 'no-restricted-imports': ['error', { patterns: webBannedImports }] },
  },
  {
    // The one place in the app that may import the icon library.
    files: ['src/web/components/icons.ts'],
    rules: { 'no-restricted-imports': ['error', { patterns: bannedImports }] },
  },
  {
    // The two places that may import the toast library: the toaster, and the toasts.
    files: ['src/web/lib/toast.tsx', 'src/web/components/ui/sonner.tsx'],
    rules: { 'no-restricted-imports': ['error', { patterns: [...bannedImports, iconImports] }] },
  },
  {
    // The few places whose width is the thing that moves: the sidebar's fold, which a person's own
    // press keeps (docs/design/motion.md), and two bars that show a share or a count.
    files: [
      'src/web/components/ui/sidebar.tsx',
      'src/web/components/obs/facet-rail.tsx',
      'src/web/pages/inbox-run-mode.tsx',
    ],
    rules: {
      'better-tailwindcss/no-restricted-classes': [
        'error',
        { restrict: restrict(webClassRulesExcept('viewport-variant', 'layout-motion')) },
      ],
    },
  },
  {
    files: webDockFiles,
    rules: {
      'better-tailwindcss/no-restricted-classes': ['error', { restrict: restrict(webClassRules) }],
    },
  },
  {
    // A string model in AI SDK 7 routes through Vercel AI Gateway (plan section 3.1). Models come
    // from the model port as explicit objects (src/server/modules/models). A model setting names
    // its provider next to the model (`{ provider, model }`), which the port turns into an object.
    files: ['src/server/**/*.ts', 'tests/server/**/*.ts', 'tests/lint/fixtures/string-model.ts'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "ObjectExpression:not(:has(> Property[key.name='provider'])) > Property[key.name='model'] > :matches(Literal[value=/./], TemplateLiteral)",
          message:
            'Pass an explicit model object from the model port; a string model routes through an AI gateway.',
        },
      ],
    },
  },
  {
    // The product's name comes from one setting (docs/product-name.md).
    files: [
      ...['web', 'domain', 'contract', 'server', 'cli', 'connectors'].map(
        (dir) => `src/${dir}/**/*.{ts,tsx}`,
      ),
      'tests/lint/fixtures/product-name*.{ts,tsx}',
    ],
    ignores: ['src/domain/brand.ts'],
    plugins: { brand: productName },
    rules: { 'brand/no-product-name': 'error' },
  },
  // The words people read come from the glossary: src/domain/words.ts (docs/design/copy.md).
  ...plainWordsConfigs,
  ...boundaryConfigs,
)

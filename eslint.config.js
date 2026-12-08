import { includeIgnoreFile } from '@eslint/compat'
import js from '@eslint/js'
import { loadConfig } from '@sveltejs/load-config'
import perfectionist from 'eslint-plugin-perfectionist'
import svelte from 'eslint-plugin-svelte'
import unicorn from 'eslint-plugin-unicorn'
import { defineConfig } from 'eslint/config'
import globals from 'globals'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript-eslint'

const loadedSvelteConfig = await loadConfig('./', { traverse: false })
// Without this, a vite.config.ts that fails to load would lint .svelte files with no project config and no warning.
if (!loadedSvelteConfig || 'error' in loadedSvelteConfig) {
	throw new Error('Could not load the Svelte config from vite.config.ts', {
		cause: loadedSvelteConfig?.error,
	})
}
const svelteConfig = loadedSvelteConfig.config

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const gitignorePath = path.resolve(__dirname, '.gitignore')

export default defineConfig(
	perfectionist.configs['recommended-natural'],
	js.configs.recommended,
	ts.configs.recommended,
	unicorn.configs.recommended,
	svelte.configs.recommended,
	svelte.configs.prettier,
	{
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node,
			},
		},
	},

	includeIgnoreFile(gitignorePath),

	{
		// houserules-owned files, refreshed by `npx houserules update`
		ignores: [
			'**/.claude/agents/**',
			'**/.claude/debug/**',
			'.claude/houserules.config.json',
			'.claude/houserules.manifest.json',
			'.claude/houserules.md',
			'**/.claude/mcp/**',
			'**/.claude/output-styles/**',
			'**/.claude/plans/**',
			'**/.claude/reference/**',
			'**/.claude/rules/**',
			'**/.claude/scripts/**',
			'.claude/settings.ci.json',
			'**/.claude/skills/**',
			'**/.claude/state/**',
			'**/.claude/templates/**',
		],
	},

	{
		// Vendored upstream solver, kept byte-identical. See its VENDORED.md.
		ignores: ['src/lib/motion/ik/closed-chain-ik/**'],
	},

	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				extraFileExtensions: ['.svelte'],
				parser: ts.parser,
				projectService: true,
				svelteConfig,
			},
		},
	},

	{
		name: 'viam/base',
		rules: {
			'no-useless-assignment': 'off',
		},
	},

	{
		name: 'viam/svelte/svelte-base',
		rules: {
			// Off because this currently has false positives
			'svelte/prefer-svelte-reactivity': 'off',
		},
	},

	{
		name: 'viam/perfectionist',
		rules: {
			'perfectionist/sort-array-includes': 'off',
			'perfectionist/sort-classes': 'off',
			'perfectionist/sort-decorators': 'off',
			'perfectionist/sort-enums': 'off',
			'perfectionist/sort-export-attributes': 'off',
			'perfectionist/sort-exports': 'off',
			'perfectionist/sort-heritage-clauses': 'off',
			'perfectionist/sort-interfaces': 'off',
			'perfectionist/sort-intersection-types': 'off',
			'perfectionist/sort-jsx-props': 'off',
			'perfectionist/sort-maps': 'off',
			'perfectionist/sort-modules': 'off',
			'perfectionist/sort-named-exports': 'off',
			'perfectionist/sort-object-types': 'off',
			'perfectionist/sort-objects': 'off',
			'perfectionist/sort-sets': 'off',
			'perfectionist/sort-switch-case': 'off',
			'perfectionist/sort-union-types': 'off',
			'perfectionist/sort-variable-declarations': 'off',

			'perfectionist/sort-imports': [
				'error',
				{
					internalPattern: ['^[$#]'],
				},
			],
		},
	},

	{
		name: 'viam/unicorn',
		rules: {
			'unicorn/consistent-function-scoping': 'off',
			'unicorn/custom-error-definition': 'error',
			'unicorn/escape-case': 'off',
			'unicorn/filename-case': 'off',
			'unicorn/no-for-loop': 'off',
			'unicorn/no-hex-escape': 'off',
			'unicorn/no-null': 'off',
			'unicorn/no-object-as-default-parameter': 'off',
			'unicorn/no-process-exit': 'off',
			'unicorn/no-unused-properties': 'error',
			'unicorn/no-useless-undefined': 'off',
			'unicorn/number-literal-case': 'off',
			'unicorn/numeric-separators-style': 'off',
			'unicorn/prefer-add-event-listener': 'off',
			'unicorn/prefer-blob-reading-methods': 'off',
			'unicorn/prefer-code-point': 'off',
			'unicorn/prefer-modern-math-apis': 'off',
			'unicorn/prefer-string-replace-all': 'error',
			'unicorn/prefer-switch': 'off',
			'unicorn/prefer-top-level-await': 'off',
			'unicorn/name-replacements': 'off',
			'unicorn/no-asterisk-prefix-in-documentation-comments': 'off',
			'unicorn/single-line-block-comment-style': 'off',
			'unicorn/prevent-abbreviations': 'off',
			'unicorn/require-module-specifiers': 'off',
			'unicorn/prefer-global-this': 'off',
			'unicorn/no-nested-ternary': 'off',
			'unicorn/consistent-boolean-name': 'off',
			'unicorn/consistent-class-member-order': 'off',
			'unicorn/max-nested-calls': 'off',
			'unicorn/no-break-in-nested-loop': 'off',
			'unicorn/no-computed-property-existence-check': 'off',
			'unicorn/no-declarations-before-early-exit': 'off',
			'unicorn/no-empty-file': 'off',
			'unicorn/no-global-object-property-assignment': 'off',
			'unicorn/no-incorrect-template-string-interpolation': 'off',
			'unicorn/no-mismatched-map-key': 'off',
			'unicorn/no-non-function-verb-prefix': 'off',
			'unicorn/no-optional-chaining-on-undeclared-variable': 'off',
			'unicorn/no-this-outside-of-class': 'off',
			'unicorn/no-top-level-assignment-in-function': 'off',
			'unicorn/no-unnecessary-parameters': 'off',
			'unicorn/no-unreadable-for-of-expression': 'off',
			'unicorn/no-unreadable-object-destructuring': 'off',
			'unicorn/no-useless-template-literals': 'off',
			'unicorn/prefer-await': 'off',
			'unicorn/prefer-default-parameters': 'off',
			'unicorn/prefer-global-number-constants': 'off',
			'unicorn/prefer-iterator-helpers': 'off',
			'unicorn/prefer-iterator-to-array': 'off',
			'unicorn/prefer-logical-operator-over-ternary': 'off',
			'unicorn/prefer-minimal-ternary': 'off',
			'unicorn/prefer-number-coercion': 'off',
			'unicorn/prefer-number-is-safe-integer': 'off',
			'unicorn/prefer-options-parameter': 'off',
			'unicorn/prefer-path2d': 'off',
			'unicorn/prefer-scoped-selector': 'off',
			'unicorn/prefer-simple-condition-first': 'off',
			'unicorn/prefer-ternary': 'off',
			'unicorn/prefer-then-catch': 'off',
			'unicorn/no-subtraction-comparison': 'off',
			'unicorn/no-useless-coercion': 'off',
			'unicorn/prefer-private-class-fields': 'off',
			'unicorn/prefer-split-limit': 'off',
			'unicorn/require-css-escape': 'off',
			'unicorn/consistent-conditional-object-spread': 'off',
			'unicorn/prefer-smaller-scope': 'off',
			'unicorn/require-array-sort-compare': 'off',

			// TODO
			// 'unicorn/filename-case': [
			// 	'error',
			// 	{
			// 		cases: {
			// 			camelCase: true,
			// 			pascalCase: true,
			// 		},
			// 	},
			// ],
		},
	},

	{
		name: 'viam/no-barrel-imports',
		files: ['src/lib/**'],
		// The barrels themselves, which legitimately re-export their own directory.
		ignores: ['src/lib/index.ts', 'src/lib/lib.ts', 'src/lib/plugins/index.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: '#lib',
							message:
								"Import the module directly (e.g. '#lib/components/overlay/Portals/DashboardPortal.svelte'). '#lib' re-exports App.svelte, so reaching for it from inside src/lib creates a core <-> plugin import cycle.",
						},
						{
							name: '#lib/lib',
							message:
								"Import the module directly (e.g. '#lib/loaders/pcd/index.js'). '#lib/lib.js' is a published entry point, not for internal use.",
						},
						{
							name: '#lib/plugins',
							message:
								"Import the plugin module directly (e.g. '#lib/plugins/Logs/useLogs.svelte'). The barrel pulls in every plugin, so reaching for it from inside src/lib loads plugins the importing module never uses.",
						},
					],
					patterns: [
						{
							// `group` takes gitignore syntax, where a leading `#` starts a comment, so `#lib` paths need a regex.
							regex: String.raw`^#lib/(index|lib|plugins/index)\.`,
							message:
								'Barrel import spelled via its index file. Import the module directly instead.',
						},
					],
				},
			],
		},
	}
)

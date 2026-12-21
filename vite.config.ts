import { sentrySvelteKit } from '@sentry/sveltekit/vite'
import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { svelteTesting } from '@testing-library/svelte/vite'
import { playwright } from '@vitest/browser-playwright'
import dns from 'node:dns'
import devtoolsJson from 'vite-plugin-devtools-json'
import mkcert from 'vite-plugin-mkcert'
import { defineConfig } from 'vitest/config'

import packageJson from './package.json' with { type: 'json' }

dns.setDefaultResultOrder('verbatim')

const https = process.argv.includes('--https')

export default defineConfig({
	plugins: [
		sentrySvelteKit({
			org: 'viam',
			// Sentry project slug, not the package name. It stays until the project is
			// renamed in Sentry; a mismatch silently breaks symbolication.
			project: 'motion-tools',
			// Must match `release` in hooks.client.ts. The default is the git HEAD SHA, which no
			// event references, so uploaded maps would never be applied to a stack trace.
			release: { name: packageJson.version },
			// Symbolication needs these uploaded, not served. Deletion is not gated on the auth
			// token, so a build without one still keeps them out of the deployed site.
			sourcemaps: { filesToDeleteAfterUpload: ['./build/**/*.map'] },
		}),
		devtoolsJson(),
		...(https ? [mkcert()] : []),
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess(),
			adapter: adapter(),
			paths: {
				// SvelteKit requires no trailing slash here.
				// Set by the pr-preview workflow to /visualization/pr-preview/pr-<N>
				// so the static build resolves assets under that subpath.
				// SvelteKit rejects a value without a leading slash when it loads the config.
				base: (process.env.BASE_PATH ?? '') as '' | `/${string}`,
			},
		}),
		svelteTesting({ resolveBrowser: false }),
	],

	define: {
		BACKEND_IP: JSON.stringify('localhost'),
		DRAW_SERVICE_PORT: JSON.stringify(process.env.DRAW_SERVICE_PORT || '3030'),
	},
	resolve: {
		// test-widgets and this package must share one three, or `instanceof` checks fail across them.
		dedupe: ['three'],
	},
	optimizeDeps: {
		rolldownOptions: {},
		// @testing-library/svelte is excluded so its Svelte components are not pre-bundled.
		// Its CJS grandchild aria-query must still be optimized or Rolldown will not expose
		// its named exports.
		// The collision tests import rapier3d-compat directly. Discovering it mid-run makes
		// Vite re-optimize and reload the test worker, which vitest flags as flaky.
		// The vendored IK solver's dependencies are discovered the same way by the IK tests, and
		// the environment map loaders by the environment map dropper's tests.
		include: [
			'@testing-library/svelte > @testing-library/dom',
			'@dimforge/rapier3d-compat',
			'gl-matrix',
			'linear-solve',
			'svd-js',
			'three/examples/jsm/loaders/EXRLoader.js',
			'three/examples/jsm/loaders/HDRLoader.js',
		],
		exclude: ['@testing-library/svelte'],
	},
	build: {
		target: 'esnext',
	},

	server: {
		host: true,
		port: Number.parseInt(process.env.STATIC_PORT || '5173', 10),
		// `electron:dev` waits on this exact port, so falling back to another would load whatever else holds it.
		strictPort: true,
		allowedHosts: true,
		cors: true,
		https: https ? {} : undefined,

		fs: {
			allow: ['./package.json'],
		},
	},

	ssr: {
		noExternal: ['camera-controls'],
	},

	test: {
		clearMocks: true,
		projects: [
			{
				extends: true,
				test: {
					name: 'browser',
					browser: {
						enabled: true,
						headless: true,
						provider: playwright(),
						instances: [{ browser: 'chromium' }],
					},
					include: ['src/**/*.{test,spec}.{js,ts}'],
					exclude: ['src/**/*.scene.spec.ts'],
					setupFiles: ['./vitest-setup-client.ts'],
				},
			},
			{
				// Mounts the real scene, so it runs without the global Threlte mocks the `browser` project sets up.
				extends: true,
				test: {
					name: 'browser-scene',
					browser: {
						enabled: true,
						headless: true,
						provider: playwright(),
						instances: [{ browser: 'chromium' }],
					},
					include: ['src/**/*.scene.spec.ts'],
					setupFiles: ['./vitest-setup-scene.ts'],
				},
			},
			{
				// The Electron main process runs on Node, not in a page, so it gets no browser or SvelteKit plugins.
				test: {
					name: 'electron',
					clearMocks: true,
					environment: 'node',
					include: ['electron/**/*.{test,spec}.ts'],
				},
			},
		],
	},
})

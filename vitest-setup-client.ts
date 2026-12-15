import '@testing-library/jest-dom/vitest'
import { vi } from 'vitest'

vi.mock('@threlte/core/webgpu', () => ({
	useTask: vi.fn(() => ({ start: vi.fn(), stop: vi.fn() })),
	useThrelte: vi.fn(() => ({
		scene: {
			getObjectByName: vi.fn(() => undefined),
			getObjectByProperty: vi.fn(() => ({
				clone: vi.fn(() => ({ traverse: vi.fn() })),
			})),
		},
		invalidate: vi.fn(),
	})),
	isInstanceOf: vi.fn(() => false),
	T: vi.fn(),
}))

// @threlte/extras components call into Threlte context that needs a <Canvas> parent,
// which these isolated component tests do not have.
vi.mock('@threlte/extras/webgpu', () => ({
	PortalTarget: vi.fn(),
	HTML: vi.fn(),
	View: vi.fn(),
}))

// Isolated component tests mount no portal targets. `DomPortal` renders its children in place
// instead, because the shared DetailsPanel renders its whole UI through it.
vi.mock(
	'#lib/components/overlay/Portals/DomPortal.svelte',
	() => import('#lib/__tests__/__fixtures__/MockPortal.svelte')
)
// With every portal rendering in place, a target has nothing to receive.
vi.mock(
	'#lib/components/overlay/Portals/DomPortalTarget.svelte',
	() => import('#lib/__tests__/__fixtures__/MockPortal.svelte')
)

vi.mock('#lib/hooks/useFrames.svelte.js', () => ({
	useFrames: vi.fn(() => ({ current: [], fetching: false })),
}))
vi.mock('#lib/hooks/useConfigFrames.svelte.js', () => ({
	useConfigFrames: vi.fn(() => ({
		unsetFrames: [],
		current: {},
	})),
}))
vi.mock('#lib/hooks/useResourceByName.svelte.js', () => ({
	useResourceByName: vi.fn(() => ({ current: {} })),
}))
vi.mock('#lib/hooks/useFragmentInfo.svelte.js', () => ({
	useFragmentInfo: vi.fn(() => ({ current: {} })),
}))
// Its `GetVersion` query needs a QueryClient that isolated component tests do not provide.
vi.mock('#lib/hooks/useCanCreateCylinder.svelte.js', () => ({
	useCanCreateCylinder: vi.fn(() => ({ current: false })),
}))
vi.mock('#lib/hooks/usePartConfig.svelte.js', () => ({
	usePartConfig: vi.fn(() => ({
		current: { components: [] },
		set: vi.fn(),
	})),
	LocalPartConfigState: {
		dirty: 'DIRTY',
		clean: 'CLEAN',
		discarded: 'DISCARDED',
		saved: 'SAVED',
	},
}))

vi.mock('#lib/hooks/useLinked.svelte.js', () => ({
	useLinkedEntities: vi.fn(() => ({ current: [] })),
}))

// Panels that render a point-of-view box mount without <SceneProviders>. Nothing is excluded.
vi.mock('#lib/hooks/useViewExclusions.js', () => ({
	provideViewExclusions: vi.fn(),
	useViewExclusions: vi.fn(() => ({
		register: () => () => {},
		drawWithout: (_entities: unknown, draw: () => void) => draw(),
	})),
}))

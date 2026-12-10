import { vi } from 'vitest'

import type { PartConfigContext } from '#lib/hooks/usePartConfig.svelte.js'

/** A readable, editable config with no components, for `usePartConfig` to return. */
export const createPartConfigFixture = (
	overrides: Partial<PartConfigContext> = {}
): PartConfigContext => ({
	current: { components: [] },
	isReady: true,
	isDirty: false,
	hasEditPermissions: true,
	hasConfigSource: true,
	canSave: true,
	canSetAnyProperty: false,
	createComponent: vi.fn(),
	createComponents: vi.fn(),
	updateComponent: vi.fn(),
	updateComponents: vi.fn(),
	deleteComponent: vi.fn(),
	deleteComponents: vi.fn(),
	createFrame: vi.fn(),
	deleteFrame: vi.fn(),
	deleteFrames: vi.fn(),
	batchEdits: vi.fn((edit: () => void) => edit()),
	updateFrame: vi.fn(),
	save: vi.fn(),
	discardChanges: vi.fn(),
	canUndoFrameEdit: false,
	canRedoFrameEdit: false,
	undoFrameEdit: vi.fn(),
	redoFrameEdit: vi.fn(),
	beginFrameEditHistoryEntry: vi.fn(),
	endFrameEditHistoryEntry: vi.fn(),
	...overrides,
})

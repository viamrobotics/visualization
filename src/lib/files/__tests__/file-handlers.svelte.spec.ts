import { describe, expect, it } from 'vitest'

import { createFileHandlers, type FileExporter, type FileImporter } from '../useFileHandlers.svelte'

const importer = {
	label: 'Point cloud',
	extensions: ['pcd'],
	load: () => Promise.resolve({ success: true }),
} satisfies FileImporter

const exporter = {
	label: 'URDF + MJCF',
	description: 'zip',
	run: () => Promise.resolve(),
} satisfies FileExporter

describe('createFileHandlers', () => {
	it('lists importers in registration order until each unregisters', () => {
		const fileHandlers = createFileHandlers()
		const other = { ...importer, label: 'Mesh' }

		const unregister = fileHandlers.registerImporter(importer)
		fileHandlers.registerImporter(other)
		expect(fileHandlers.importers).toEqual([importer, other])

		unregister()
		expect(fileHandlers.importers).toEqual([other])
	})

	it('lists exporters until each unregisters', () => {
		const fileHandlers = createFileHandlers()

		const unregister = fileHandlers.registerExporter(exporter)
		expect(fileHandlers.exporters).toEqual([exporter])

		unregister()
		expect(fileHandlers.exporters).toEqual([])
	})
})

import type { FileDropper, FileDropperResult, FileDropperSuccess } from '#lib/fileDropper.js'
import type { FileImporter, ImportResult } from '#lib/files/useFileHandlers.svelte.js'

import { matchedExtension } from '#lib/files/importer-accepts.js'

import { environmentMapDropper } from './environment-map-dropper'
import { Extensions, Prefixes } from './file-names'
import { loadGltfFromDrop } from './load-gltf-from-drop'
import { pcdDropper } from './pcd-dropper'
import { plyDropper } from './ply-dropper'
import { snapshotDropper } from './snapshot-dropper'
import { stlDropper } from './stl-dropper'

/** What a `.gltf` references outside itself: buffers and the image formats glTF allows. */
const GLTF_ASSET_EXTENSIONS = ['bin', 'png', 'jpg', 'jpeg', 'webp', 'ktx2'] as const

type Spawn = (result: FileDropperSuccess) => ImportResult

interface LooseFormat extends Omit<FileImporter, 'load' | 'claimsDrop'> {
	dropper: FileDropper
}

const readContent = (file: File, extension: string): Promise<string | ArrayBuffer> =>
	extension === Extensions.JSON ? file.text() : file.arrayBuffer()

const toImportResult = (result: FileDropperResult, spawn: Spawn): ImportResult =>
	result.success ? spawn(result) : { success: false, message: result.error.message }

/** An importer for a format whose files each load on their own. */
const createLooseImporter = ({ dropper, ...format }: LooseFormat, spawn: Spawn): FileImporter => ({
	...format,
	load: async ({ file }) => {
		const extension = matchedExtension(format, file.name) ?? ''
		const content = await readContent(file, extension)
		const result = await dropper({ name: file.name, extension, prefix: format.prefix, content })
		return toImportResult(result, spawn)
	},
})

const createUrdfImporter = (spawn: Spawn): FileImporter => ({
	label: 'URDF',
	extensions: [Extensions.URDF],
	claimsDrop: true,
	load: async (entry, drop) => {
		// Loaded on demand: urdf-loader pulls in the Collada loader, which nothing else needs.
		const { urdfDropper } = await import('./urdf-dropper')
		return toImportResult(await urdfDropper(entry, drop), spawn)
	},
})

const createGltfImporter = (spawn: Spawn): FileImporter => ({
	label: 'glTF model',
	extensions: [Extensions.GLB, Extensions.GLTF],
	assetExtensions: GLTF_ASSET_EXTENSIONS,
	load: async (entry, drop) => {
		const { result, missing } = await loadGltfFromDrop(entry, drop)
		const imported = toImportResult(result, spawn)
		if (!imported.success || missing.length === 0) return imported

		return {
			success: true,
			warning: `${entry.file.name} loaded without ${missing.join(', ')}, which were not found. Open the model's folder to include them.`,
		}
	},
})

/** The formats `<FileDrop />` loads. `spawn` puts a parsed file into the scene. */
export const createFileImporters = (spawn: Spawn): FileImporter[] => [
	createLooseImporter(
		{ label: 'Point cloud', extensions: [Extensions.PCD], dropper: pcdDropper },
		spawn
	),
	createLooseImporter(
		{ label: 'PLY mesh', extensions: [Extensions.PLY], dropper: plyDropper },
		spawn
	),
	createLooseImporter(
		{ label: 'STL mesh', extensions: [Extensions.STL], dropper: stlDropper },
		spawn
	),
	createGltfImporter(spawn),
	createLooseImporter(
		{
			label: 'Environment map',
			extensions: [Extensions.HDR, Extensions.EXR],
			dropper: environmentMapDropper,
		},
		spawn
	),
	createUrdfImporter(spawn),
	createLooseImporter(
		{
			label: 'Snapshot',
			extensions: [Extensions.JSON, Extensions.PB, Extensions.PB_GZ],
			prefix: Prefixes.Snapshot,
			hidden: true,
			dropper: snapshotDropper,
		},
		spawn
	),
]

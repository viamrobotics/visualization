import { LoadingManager } from 'three'

import type { ImportFileEntry } from '#lib/files/import-file-entry.js'

import { FileDropperError, type FileDropperResult, parseFailure } from '#lib/fileDropper.js'
import { createGltfLoader } from '#lib/loaders/gltf.js'

import { createTrailingPathLookup } from './trailing-path-lookup'

/** URIs the browser can already fetch. Only relative URIs point into the drop. */
const FETCHABLE_URI = /^(?:data|blob|https?):/i

/**
 * Stands in for a file the drop lacks. Returning the relative URI would fetch it from the app's own
 * origin, and a server that answers unknown paths with `index.html` would hand back HTML as a buffer.
 */
const MISSING_FILE_URL = 'data:,'

/** A malformed escape such as `%ZZ` makes `decodeURIComponent` throw, so the raw URI is looked up instead. */
const decodeUri = (uri: string): string => {
	try {
		return decodeURIComponent(uri)
	} catch {
		return uri
	}
}

interface GltfDropLoad {
	result: FileDropperResult
	/** URIs the model referenced that the drop does not hold. */
	missing: string[]
}

/**
 * Parses a `.glb` or `.gltf`, resolving each external buffer and texture it references to the
 * dropped file with the same trailing path. A missing buffer fails the parse. A missing texture
 * only loses that texture, since `GLTFLoader` logs it and carries on.
 */
export const loadGltfFromDrop = async (
	entry: ImportFileEntry,
	drop: ImportFileEntry[]
): Promise<GltfDropLoad> => {
	const { name } = entry.file
	const lookup = createTrailingPathLookup(drop)
	const objectUrls: string[] = []
	const missing: string[] = []

	const manager = new LoadingManager()
	manager.setURLModifier((uri) => {
		if (FETCHABLE_URI.test(uri)) return uri

		const asset = lookup(decodeUri(uri))
		if (asset === undefined) {
			missing.push(uri)
			return MISSING_FILE_URL
		}

		const objectUrl = URL.createObjectURL(asset.file)
		objectUrls.push(objectUrl)
		return objectUrl
	})

	try {
		// `parse` sniffs the GLB magic bytes and decodes anything else as glTF JSON.
		const gltf = await createGltfLoader(manager).parseAsync(await entry.file.arrayBuffer(), '')
		return { result: { success: true, name, type: 'gltf', gltf }, missing }
	} catch (error) {
		if (missing.length === 0) return { result: parseFailure(name, error), missing }

		const message = `${name} failed to load: ${missing.join(', ')} not found. Open the model's folder to include it.`
		return {
			result: { success: false, error: new FileDropperError(message, { cause: error }) },
			missing,
		}
	} finally {
		// The parse resolves only after every buffer and texture has loaded, so nothing reads these again.
		for (const objectUrl of objectUrls) URL.revokeObjectURL(objectUrl)
	}
}

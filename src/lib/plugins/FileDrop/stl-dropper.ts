import { isArrayBuffer } from 'lodash-es'

import { type FileDropper, FileDropperError } from '#lib/fileDropper.js'
import { parseStlInput } from '#lib/stl.js'

/** `parseStlInput` answers malformed input with an empty geometry, so no position attribute means it failed. */
export const stlDropper: FileDropper = async ({ name, content }) => {
	if (!isArrayBuffer(content)) {
		return { success: false, error: new FileDropperError(`${name} failed to load.`) }
	}

	const geometry = parseStlInput(new Uint8Array(content))
	if (!geometry.hasAttribute('position')) {
		return {
			success: false,
			error: new FileDropperError(`${name} failed to parse: it holds no triangles.`),
		}
	}

	return { success: true, name, type: 'stl', stl: geometry }
}

import { isArrayBuffer } from 'lodash-es'
import { type DataTextureLoader, EquirectangularReflectionMapping } from 'three'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader.js'
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js'

import { type FileDropper, FileDropperError, parseFailure } from '#lib/fileDropper.js'

import { Extensions } from './file-names'

const createLoader = (extension: string): DataTextureLoader =>
	extension === Extensions.EXR ? new EXRLoader() : new HDRLoader()

/** Parses an `.hdr` or `.exr` into an equirectangular texture. Both loaders throw on a malformed file. */
export const environmentMapDropper: FileDropper = async ({ name, extension, content }) => {
	if (!isArrayBuffer(content)) {
		return { success: false, error: new FileDropperError(`${name} failed to load.`) }
	}

	try {
		const texture = createLoader(extension).createDataTexture(content)
		texture.mapping = EquirectangularReflectionMapping
		return { success: true, name, type: 'environment', texture }
	} catch (error) {
		return parseFailure(name, error)
	}
}

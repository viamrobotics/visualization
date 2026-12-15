import type { LoadingManager } from 'three'

import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

import { assetLoadingManager } from './asset-loading'

const DRACO_DECODER_PATH = 'https://www.gstatic.com/draco/versioned/decoders/1.5.6/'

const dracoLoader = new DRACOLoader()
dracoLoader.setDecoderPath(DRACO_DECODER_PATH)

/**
 * A GLTF loader sharing the app's Draco decoder, so every model decodes the same way. Pass a
 * `manager` to resolve a model's external buffers and textures somewhere other than the network.
 */
export const createGltfLoader = (manager?: LoadingManager): GLTFLoader => {
	const loader = new GLTFLoader(manager)
	loader.setDRACOLoader(dracoLoader)
	return loader
}

/**
 * The one GLTF loader for models that load from URLs or carry their own buffers. URL loads report
 * to `assetLoadingManager` on their own. Wrap a `parseAsync` call in `trackAssetLoad`, since three
 * reports nothing for a parse.
 */
export const gltfLoader = createGltfLoader(assetLoadingManager)

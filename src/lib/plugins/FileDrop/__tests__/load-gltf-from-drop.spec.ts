import { BoxGeometry, Mesh, MeshBasicMaterial, Scene } from 'three'
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js'
import { describe, expect, it } from 'vitest'

import type { ImportFileEntry } from '#lib/files/import-file-entry.js'

import { loadGltfFromDrop } from '../load-gltf-from-drop'

interface GltfJson {
	buffers: { uri: string }[]
}

const buildScene = (): Scene => {
	const scene = new Scene()
	const box = new Mesh(new BoxGeometry(), new MeshBasicMaterial())
	box.name = 'box'
	scene.add(box)
	return scene
}

const buildEntry = (path: string, content: BlobPart): ImportFileEntry => ({
	path,
	file: new File([content], path.split('/').at(-1) ?? path),
})

/** A `.gltf` whose one buffer lives in a sibling `scene.bin`, the way exporters write a folder. */
const buildSplitGltf = async (
	binUri = 'scene.bin'
): Promise<{ gltf: ImportFileEntry; bin: ImportFileEntry }> => {
	const json = (await new GLTFExporter().parseAsync(buildScene())) as unknown as GltfJson
	const dataUri = json.buffers[0].uri
	const response = await fetch(dataUri)
	const bytes = await response.arrayBuffer()
	json.buffers[0].uri = binUri

	return {
		gltf: buildEntry('model/scene.gltf', JSON.stringify(json)),
		bin: buildEntry('model/scene.bin', bytes),
	}
}

describe('loadGltfFromDrop', () => {
	it('parses a GLB into a scene holding its meshes', async () => {
		const glb = (await new GLTFExporter().parseAsync(buildScene(), {
			binary: true,
		})) as ArrayBuffer
		const entry = buildEntry('model.glb', glb)

		const { result } = await loadGltfFromDrop(entry, [entry])

		if (!result.success || result.type !== 'gltf') throw new Error('expected a gltf result')
		expect(result.gltf.scene.getObjectByName('box')).toBeInstanceOf(Mesh)
	})

	it('resolves a .gltf buffer from a sibling file in the drop', async () => {
		const { gltf, bin } = await buildSplitGltf()

		const { result, missing } = await loadGltfFromDrop(gltf, [gltf, bin])

		if (!result.success || result.type !== 'gltf') throw new Error('expected a gltf result')
		expect(result.gltf.scene.getObjectByName('box')).toBeInstanceOf(Mesh)
		expect(missing).toEqual([])
	})

	it('names the missing buffer when the drop lacks it', async () => {
		const { gltf } = await buildSplitGltf()

		const { result } = await loadGltfFromDrop(gltf, [gltf])

		if (result.success) throw new Error('expected a failure')
		expect(result.error.message).toBe(
			"scene.gltf failed to load: scene.bin not found. Open the model's folder to include it."
		)
	})

	it('names a buffer whose URI is malformed percent-encoding', async () => {
		const { gltf } = await buildSplitGltf('mesh%ZZ.bin')

		const { result } = await loadGltfFromDrop(gltf, [gltf])

		if (result.success) throw new Error('expected a failure')
		expect(result.error.message).toBe(
			"scene.gltf failed to load: mesh%ZZ.bin not found. Open the model's folder to include it."
		)
	})

	it('fails bytes that are not glTF', async () => {
		const entry = buildEntry('model.glb', 'not a model')

		const { result } = await loadGltfFromDrop(entry, [entry])

		expect(result.success).toBe(false)
	})
})

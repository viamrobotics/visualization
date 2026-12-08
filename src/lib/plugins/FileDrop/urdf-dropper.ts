import {
	BufferGeometry,
	LoadingManager,
	Matrix4,
	Mesh,
	type Object3D,
	Quaternion,
	Vector3,
} from 'three'
import { ColladaLoader } from 'three/examples/jsm/loaders/ColladaLoader.js'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import URDFLoader, { type URDFRobot, type URDFVisual } from 'urdf-loader'

import type { ImportFileEntry } from '#lib/files/import-file-entry.js'

import { FileDropperError, type FileDropperResult, parseFailure } from '#lib/fileDropper.js'

import type { UrdfPart, UrdfPartShape } from './urdf-part'

import { createTrailingPathLookup } from './trailing-path-lookup'

const MM_PER_METER = 1000

type AssetLookup = (reference: string) => ImportFileEntry | undefined

const isVisual = (object: Object3D): object is URDFVisual =>
	(object as Partial<URDFVisual>).isURDFVisual === true

const isMesh = (object: Object3D): object is Mesh => (object as Partial<Mesh>).isMesh === true

const childElement = (parent: Element, name: string): Element | undefined =>
	[...parent.children].find((child) => child.nodeName.toLowerCase() === name)

const parseTuple = (value: string | null): number[] =>
	(value ?? '').trim().split(/\s+/).filter(Boolean).map(Number)

const parseNumber = (element: Element, attribute: string): number =>
	Number(element.getAttribute(attribute) ?? 0) || 0

const errorMessage = (error: unknown): string =>
	error instanceof Error ? error.message : String(error)

/**
 * A URDF `<texture>` or a Collada image names its file by URL, which the loaders would fetch from
 * any host the dropped file names. Only geometry is kept, so every request is pointed at an
 * empty data URL.
 */
const textureFreeManager = (): LoadingManager => {
	const manager = new LoadingManager()
	manager.setURLModifier(() => 'data:,')
	return manager
}

const loadMesh = async (reference: string, lookup: AssetLookup): Promise<Object3D> => {
	const asset = lookup(reference)
	if (!asset) throw new Error('not found among the dropped files')

	const extension = asset.path.split('.').at(-1)?.toLowerCase()
	switch (extension) {
		case 'stl': {
			return new Mesh(new STLLoader().parse(await asset.file.arrayBuffer()))
		}
		case 'dae': {
			const collada = new ColladaLoader(textureFreeManager()).parse(await asset.file.text(), '')
			if (!collada) throw new Error('not a valid Collada file')
			return collada.scene
		}
		default: {
			throw new Error(`.${extension} meshes are not supported`)
		}
	}
}

/**
 * Builds the robot with every joint at zero and waits for its meshes. A mesh that cannot be
 * loaded is skipped and described in `warnings`, so the rest of the robot still displays.
 */
const loadRobot = async (
	document: Document,
	lookup: AssetLookup,
	warnings: string[]
): Promise<URDFRobot> => {
	const pending: Promise<void>[] = []
	const loader = new URDFLoader(textureFreeManager())
	// `package://name/path` resolves to `name/path`, which the lookup matches by trailing segments.
	loader.packages = (packageName) => packageName
	loader.loadMeshCb = (reference, _manager, _material, done) => {
		pending.push(
			loadMesh(reference, lookup).then(
				(mesh) => done(mesh),
				(error: unknown) => {
					warnings.push(`${reference}: ${errorMessage(error)}`)
				}
			)
		)
	}

	const robot = loader.parse(document)
	await Promise.all(pending)
	robot.updateMatrixWorld(true)
	return robot
}

/** The geometry under a mesh visual, merged and moved into the visual's unscaled frame. */
const bakeMeshGeometry = (visual: URDFVisual, pose: Matrix4): BufferGeometry | undefined => {
	const inversePose = pose.clone().invert()
	const pieces: BufferGeometry[] = []

	visual.traverse((object) => {
		if (!isMesh(object) || !object.geometry.getAttribute('position')) return

		const piece = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone()
		for (const name of Object.keys(piece.attributes)) {
			if (name !== 'position') piece.deleteAttribute(name)
		}
		piece.morphAttributes = {}
		piece.clearGroups()
		piece.applyMatrix4(new Matrix4().multiplyMatrices(inversePose, object.matrixWorld))
		pieces.push(piece)
	})

	// A visual whose mesh failed to load has nothing under it.
	if (pieces.length === 0) return undefined

	const merged = pieces.length === 1 ? pieces[0] : mergeGeometries(pieces)
	if (!merged) return undefined

	merged.computeVertexNormals()
	return merged
}

const partShape = (
	visual: URDFVisual,
	geometryElement: Element,
	pose: Matrix4
): UrdfPartShape | undefined => {
	switch (geometryElement.nodeName.toLowerCase()) {
		case 'box': {
			const [x = 0, y = 0, z = 0] = parseTuple(geometryElement.getAttribute('size'))
			return { type: 'box', x: x * MM_PER_METER, y: y * MM_PER_METER, z: z * MM_PER_METER }
		}
		case 'sphere': {
			return { type: 'sphere', r: parseNumber(geometryElement, 'radius') * MM_PER_METER }
		}
		case 'cylinder': {
			return {
				type: 'cylinder',
				r: parseNumber(geometryElement, 'radius') * MM_PER_METER,
				l: parseNumber(geometryElement, 'length') * MM_PER_METER,
			}
		}
		case 'mesh': {
			const geometry = bakeMeshGeometry(visual, pose)
			return geometry ? { type: 'mesh', geometry } : undefined
		}
		default: {
			return undefined
		}
	}
}

/** The visual's `<material>` color, inline or by name from the robot's top-level materials. */
const materialColor = (
	visualElement: Element,
	robotElement: Element
): Pick<UrdfPart, 'color' | 'opacity'> => {
	const material = childElement(visualElement, 'material')
	if (!material) return {}

	const materialName = material.getAttribute('name')
	const shared = [...robotElement.children].find(
		(child) =>
			child.nodeName.toLowerCase() === 'material' && child.getAttribute('name') === materialName
	)
	const colorElement =
		childElement(material, 'color') ?? (shared ? childElement(shared, 'color') : undefined)
	if (!colorElement) return {}

	const [r = 1, g = 1, b = 1, alpha = 1] = parseTuple(colorElement.getAttribute('rgba'))
	return { color: { r, g, b }, ...(alpha < 1 ? { opacity: alpha } : {}) }
}

/** The link's name, suffixed with the visual's own name or index when the link has several. */
const partName = (visual: URDFVisual): string => {
	const link = visual.parent
	const linkName = link?.name ?? ''
	const siblings = link?.children.filter((child) => isVisual(child)) ?? [visual]
	if (siblings.length === 1) return linkName

	const visualName = visual.urdfNode?.getAttribute('name')
	return `${linkName}:${visualName ?? siblings.indexOf(visual)}`
}

const collectParts = (robot: URDFRobot, robotElement: Element): UrdfPart[] => {
	const parts: UrdfPart[] = []
	const position = new Vector3()
	const quaternion = new Quaternion()
	const scale = new Vector3()

	robot.traverse((object) => {
		if (!isVisual(object) || !object.urdfNode) return

		const geometryElement = childElement(object.urdfNode, 'geometry')?.children[0]
		if (!geometryElement) return

		object.matrixWorld.decompose(position, quaternion, scale)
		const pose = new Matrix4().compose(position, quaternion, new Vector3(1, 1, 1))
		const shape = partShape(object, geometryElement, pose)
		if (!shape) return

		parts.push({
			name: partName(object),
			matrix: pose,
			shape,
			...materialColor(object.urdfNode, robotElement),
		})
	})

	return parts
}

/**
 * Parses a dropped URDF for display: one part per `<visual>`, posed with every joint at zero.
 * Meshes resolve against `assets`, the other files of the same drop.
 */
export const urdfDropper = async (
	urdf: ImportFileEntry,
	assets: ImportFileEntry[]
): Promise<FileDropperResult> => {
	const { name } = urdf.file

	try {
		const document = new DOMParser().parseFromString(await urdf.file.text(), 'text/xml')
		const robotElement = document.documentElement
		if (robotElement.nodeName !== 'robot') {
			return {
				success: false,
				error: new FileDropperError(`${name} has no <robot> element.`),
			}
		}

		const warnings: string[] = []
		const robot = await loadRobot(document, createTrailingPathLookup(assets), warnings)
		const parts = collectParts(robot, robotElement)
		if (parts.length === 0) {
			const missing = warnings.length > 0 ? ` ${warnings.length} mesh(es) failed to load.` : ''
			return {
				success: false,
				error: new FileDropperError(`${name} has no visual geometry to display.${missing}`),
			}
		}

		return { success: true, type: 'urdf', name, parts, warnings }
	} catch (error) {
		return parseFailure(name, error)
	}
}

import type { Entity } from 'koota'
import type { Group, Object3D } from 'three'

import { isInstanceOf } from '@threlte/core/webgpu'
import { type ArmClient, MachineConnectionEvent, type robotApi } from '@viamrobotics/sdk'
import { useConnectionStatus, useResourceStatuses } from '@viamrobotics/svelte-sdk'
import { getContext, setContext } from 'svelte'

import type { Pose } from '#lib/math/index.js'

import { setOrAddTrait, traits, useWorld } from '#lib/ecs/index.js'
import { collectLinkModelCenters } from '#lib/linkModelCenters.js'
import { trackAssetLoad } from '#lib/loaders/asset-loading.js'
import { gltfLoader } from '#lib/loaders/gltf.js'
import { enableAmbientOcclusion } from '#lib/three/enableAmbientOcclusion.js'

import { type Settings, useSettings } from './useSettings.svelte'

const key = Symbol('3d-models-context')

type Models = Record<string, Record<string, Group>>

/** What a kinematic link draws: its collider, its 3D model, or both. */
type ModelDisplay = Settings['renderComponentModels']

/** The GLB buffers `get3DModels` returns, keyed by kinematics link id. */
type ComponentMeshes = Awaited<ReturnType<ArmClient['get3DModels']>>

interface Context {
	current: Models
	readonly arms: string[]
	readonly grippers: string[]
	/** Generic components only. Generic services share the subtype but have no models. */
	readonly generics: string[]
	/** Whether a component's models are worth fetching at all. */
	readonly shouldRender: boolean
	/** What the links this provider serves draw, for anyone attaching its models elsewhere. */
	readonly display: ModelDisplay
	/** Where each link's model sits, keyed `<component>:<id>`. A link missing here uses `Center`. */
	readonly modelCenters: ReadonlyMap<string, Pose>
	/** Hands one component's fetched meshes to the shared parse queue. */
	parseComponent: (componentName: string, meshes: ComponentMeshes) => void
}

/**
 * Resolves the loaded 3D model for a kinematics link name, formatted
 * `"<componentName>:<id>"`. Returns undefined when the name is malformed or no
 * model has been fetched for it.
 */
export const matchModel = (name: string | undefined, models: Models): Group | undefined => {
	if (!name) return undefined
	const [componentName, id] = name.split(':')
	if (!componentName || !id) return undefined
	return models[componentName]?.[id]
}

/**
 * Attaches `model` as the entity's `Model` placed at `center`, or removes both when there is no
 * model. Hides the entity's collider only while a model is attached and `display` is `'model'`, so
 * a link whose model is missing, still loading, or failed to parse draws its collider instead.
 *
 * @param center The model's own offset. Undefined places the model by the collider's `Center`.
 */
export const syncModelTrait = (
	entity: Entity,
	model: Group | undefined,
	center: Pose | undefined,
	display: ModelDisplay
): void => {
	if (model === undefined) {
		if (entity.has(traits.Model)) entity.remove(traits.Model)
	} else if (entity.get(traits.Model) !== model) {
		setOrAddTrait(entity, traits.Model, model)
	}

	syncModelCenter(entity, model === undefined ? undefined : center)

	const shouldHideCollider = model !== undefined && display === 'model'
	if (shouldHideCollider === entity.has(traits.ColliderHidden)) return

	if (shouldHideCollider) {
		entity.add(traits.ColliderHidden)
	} else {
		entity.remove(traits.ColliderHidden)
	}
}

const syncModelCenter = (entity: Entity, center: Pose | undefined) => {
	if (center === undefined) {
		if (entity.has(traits.ModelCenter)) entity.remove(traits.ModelCenter)
	} else if (!center.equals(entity.get(traits.ModelCenter))) {
		setOrAddTrait(entity, traits.ModelCenter, center)
	}
}

const applyModelAppearance = (object: Object3D) => {
	if (!isInstanceOf(object, 'Mesh')) return

	// Set on the loaded model rather than each clone: `GeometryModel` clones per
	// frame, and `clone()` carries these flags across.
	object.castShadow = true
	object.receiveShadow = true
	enableAmbientOcclusion(object)

	const { material } = object

	if (!isInstanceOf(material, 'MeshStandardMaterial')) {
		return
	}

	material.roughness = 0.3
	material.metalness = 0.1
}

/** The names in a resource status list, skipping any status without one. */
const collectResourceNames = (statuses: readonly { name?: { name: string } }[]): string[] =>
	statuses.map((status) => status.name?.name).filter((name): name is string => name !== undefined)

/**
 * Fetches, parses and attaches arm, gripper and generic component models for `partID`, and owns what their links draw.
 *
 * @param display What the links draw. Read here and nowhere else, so pass the setting, or a
 *   caller's own choice in its place.
 * @param parts The part's `frameSystemConfig` reply, whose kinematic models place each model.
 */
export const provide3DModels = (
	partID: () => string,
	display: () => ModelDisplay,
	parts: () => readonly robotApi.FrameSystemConfig[]
) => {
	const settings = useSettings()
	const world = useWorld()
	const connectionStatus = useConnectionStatus(partID)

	const isConnected = $derived(connectionStatus.current === MachineConnectionEvent.CONNECTED)
	const shouldRenderModels = $derived(settings.isLoaded && display().includes('model'))

	const armStatuses = useResourceStatuses(partID, 'arm')
	const gripperStatuses = useResourceStatuses(partID, 'gripper')
	const genericStatuses = useResourceStatuses(partID, 'generic')

	const arms = $derived(collectResourceNames(armStatuses.current))
	const grippers = $derived(collectResourceNames(gripperStatuses.current))
	const generics = $derived(
		collectResourceNames(
			genericStatuses.current.filter((status) => status.name?.type === 'component')
		)
	)

	/**
	 * Parsed models are owned here rather than derived from the queries. A
	 * disconnect re-keys every resource query onto an empty one, and mirroring
	 * that into the scene is what dropped the arms back to their primitive
	 * colliders. An entry leaves only when its component leaves the machine's config.
	 */
	const parsedModels: Models = {}
	// The buffer each parsed model came from, keyed `<component>:<id>`. A reconnect
	// replays the same cached buffers, and re-parsing them would rebuild every
	// model's GPU resources for nothing.
	const parsedSources = new Map<string, Uint8Array>()

	let current = $state.raw<Models>({})

	const modelCenters = $derived(collectLinkModelCenters(parts()))

	const publish = () => {
		current = { ...parsedModels }
	}

	const forgetComponent = (componentName: string) => {
		delete parsedModels[componentName]

		for (const cacheKey of parsedSources.keys()) {
			if (cacheKey.startsWith(`${componentName}:`)) {
				parsedSources.delete(cacheKey)
			}
		}
	}

	/** @returns Whether anything new was parsed. */
	const parseComponentMeshes = async (componentName: string, meshes: ComponentMeshes) => {
		let didParse = false

		for (const [id, mesh] of Object.entries(meshes)) {
			const source = mesh.mesh
			const cacheKey = `${componentName}:${id}`

			if (parsedSources.get(cacheKey) === source) continue

			try {
				const buffer = source.buffer.slice(source.byteOffset, source.byteOffset + source.byteLength)
				const gltf = await trackAssetLoad(
					`component-model:${cacheKey}`,
					gltfLoader.parseAsync(buffer as ArrayBuffer, '')
				)
				gltf.scene.traverse(applyModelAppearance)

				parsedModels[componentName] ??= {}
				parsedModels[componentName][id] = gltf.scene
				parsedSources.set(cacheKey, source)
				didParse = true
			} catch (error) {
				console.warn(`[3d-models] ${cacheKey} failed to parse:`, error)
			}
		}

		return didParse
	}

	// Sequential: parsing a GLB is CPU-bound, and racing every component at once stalls
	// the frame loop. Each component queues onto the chain rather than parsing directly.
	let parseQueue = Promise.resolve()

	const parseComponent = (componentName: string, meshes: ComponentMeshes) => {
		parseQueue = parseQueue.then(async () => {
			if (await parseComponentMeshes(componentName, meshes)) {
				publish()
			}
		})
	}

	// Declared before the effects that fill the cache so a part switch clears it
	// first: sibling effects re-run in creation order.
	$effect(() => {
		partID()

		return () => {
			for (const componentName of Object.keys(parsedModels)) {
				forgetComponent(componentName)
			}
			current = {}
		}
	})

	/**
	 * Drops a component's models once it leaves the machine's config. Gated on a live
	 * connection, because a disconnect empties the resource lists too, and reading
	 * that as "the component is gone" is the wipe this hook exists to avoid.
	 */
	$effect(() => {
		if (!isConnected) return

		const configured = new Set([...arms, ...grippers, ...generics])
		const stale = Object.keys(parsedModels).filter(
			(componentName) => !configured.has(componentName)
		)

		if (stale.length === 0) return

		for (const componentName of stale) {
			forgetComponent(componentName)
		}

		publish()
	})

	/**
	 * Hands each kinematics link frame, named `<component>:<id>`, its loaded model.
	 * Reacts to `current` (models finishing loading) and `display`. The `onAdd`
	 * listener covers frames that stream in while neither has changed.
	 */
	$effect(() => {
		const models = shouldRenderModels ? current : {}
		const currentDisplay = display()
		const centers = modelCenters
		const sync = (entity: Entity) => {
			const name = entity.get(traits.Name)
			syncModelTrait(entity, matchModel(name, models), resolveCenter(name, centers), currentDisplay)
		}

		for (const entity of world.query(traits.KinematicLink)) sync(entity)

		return world.onAdd(traits.KinematicLink, sync)
	})

	/**
	 * A model whose key matches no frame renders nothing, and silently: it is the
	 * same outcome as an arm that ships no models at all. The two are worth
	 * telling apart, because a mismatch means the model keys and the kinematics
	 * link ids have drifted — `get3DModels` keys by bare link id, and frames are
	 * named `<component>:<id>` from the same ids.
	 */
	$effect(() => {
		const loaded = Object.entries(current).flatMap(([component, parts]) =>
			Object.keys(parts).map((id) => `${component}:${id}`)
		)
		if (loaded.length === 0) return

		const frameNames = new Set(
			world
				.query(traits.KinematicLink)
				.map((entity) => entity.get(traits.Name))
				.filter((name): name is string => name !== undefined)
		)
		const unmatched = loaded.filter((name) => !frameNames.has(name))
		if (unmatched.length === 0) return

		console.warn(
			`[3d-models] ${unmatched.length} of ${loaded.length} models match no frame: ${unmatched.join(', ')}`
		)
	})

	setContext<Context>(key, {
		get current() {
			return current
		},
		get arms() {
			return arms
		},
		get grippers() {
			return grippers
		},
		get generics() {
			return generics
		},
		get shouldRender() {
			return shouldRenderModels
		},
		get display() {
			return display()
		},
		get modelCenters() {
			return modelCenters
		},
		parseComponent,
	})
}

/** The model offset for a link named `<component>:<id>`, if its kinematic model gives one. */
export const resolveCenter = (
	name: string | undefined,
	centers: ReadonlyMap<string, Pose>
): Pose | undefined => (name === undefined ? undefined : centers.get(name))

export const use3DModels = () => {
	return getContext<Context>(key)
}

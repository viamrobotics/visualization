import {
	Struct,
	type TransformChangeEvent,
	TransformChangeType,
	type TransformWithUUID,
} from '@viamrobotics/sdk'

import { uuidStringToBytes } from '#lib/draw.js'
import { SubEntityLinkType } from '#lib/ecs/relations.js'

import type { WorldStateClient } from '../../worldStateSync'

interface StoredTransformOptions {
	/** Defaults to the uuid. */
	name?: string
	xMillimeters?: number
	/** A `physicalObject.geometryType`. Omit for a pose-only frame. */
	geometryType?: unknown
	/** A uuid this transform holds a relationship to. Both must be real uuids. */
	linkTo?: string
	/** One RGB color for the whole transform, sent as `colors` metadata. */
	color?: [number, number, number]
}

const metadataFor = ({ linkTo, color }: StoredTransformOptions) => {
	const fields = {
		...(linkTo !== undefined && {
			relationships: [
				{ target_uuid: toBase64(uuidStringToBytes(linkTo)), type: SubEntityLinkType.HoverLink },
			],
		}),
		...(color !== undefined && { colors: toBase64(new Uint8Array(color)) }),
	}
	return Object.keys(fields).length > 0 ? { metadata: Struct.fromJson(fields) } : {}
}

const UUID_PATTERN = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))

/** A transform under `uuid`, `xMillimeters` along x from the world origin. */
export const storedTransform = (
	uuid: string,
	{ name = uuid, xMillimeters = 0, geometryType, ...metadataOptions }: StoredTransformOptions = {}
) =>
	({
		uuidString: uuid,
		// Only a real uuid gets bytes, which is what gives its entity a `UUID` trait.
		...(UUID_PATTERN.test(uuid) && { uuid: uuidStringToBytes(uuid) }),
		referenceFrame: name,
		poseInObserverFrame: {
			referenceFrame: 'world',
			pose: { x: xMillimeters, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 },
		},
		...(geometryType !== undefined && { physicalObject: { geometryType } }),
		...metadataFor(metadataOptions),
	}) as unknown as TransformWithUUID

export const BOX = { case: 'box', value: { dimsMm: { x: 10, y: 10, z: 10 } } }

const asciiPcd = (points: number) => {
	const rows = Array.from({ length: points }, (_, index) => `${index} 0 0`)
	const header = [
		'VERSION .7',
		'FIELDS x y z',
		'SIZE 4 4 4',
		'TYPE F F F',
		'COUNT 1 1 1',
		`WIDTH ${points}`,
		'HEIGHT 1',
		'VIEWPOINT 0 0 0 1 0 0 0',
		`POINTS ${points}`,
		'DATA ascii',
	]
	return new TextEncoder().encode([...header, ...rows, ''].join('\n'))
}

/** A point cloud under `uuid` whose inline PCD holds `points` points. */
export const storedPointCloud = (uuid: string, points: number, name = uuid) =>
	storedTransform(uuid, {
		name,
		geometryType: { case: 'pointcloud', value: { pointCloud: asciiPcd(points) } },
	})

/**
 * A chunked point cloud under `uuid`. Its inline PCD is the first chunk of
 * `firstChunkPoints` points, and the store serves the rest of `total` on request.
 */
export const storedChunkedCloud = (uuid: string, firstChunkPoints: number, total: number) => ({
	...storedPointCloud(uuid, firstChunkPoints),
	metadata: Struct.fromJson({
		chunks: { chunk_size: firstChunkPoints, total, stride: 3 },
	}),
})

const base64Positions = (points: number) => {
	const positions = new Float32Array(points * 3)
	return toBase64(new Uint8Array(positions.buffer, positions.byteOffset, positions.byteLength))
}

/** A change event that adds `transform`. */
export const addition = (transform: TransformWithUUID) =>
	({
		changeType: TransformChangeType.ADDED,
		transform,
	}) as unknown as TransformChangeEvent

/** A change event that reports `transform`'s geometry as changed, as a server sends new points. */
export const pointsUpdate = (transform: TransformWithUUID) =>
	({
		changeType: TransformChangeType.UPDATED,
		transform,
		updatedFields: { paths: ['physical_object'] },
	}) as unknown as TransformChangeEvent

/** A change event that removes the transform `uuid`. */
export const removal = (uuid: string) =>
	({
		changeType: TransformChangeType.REMOVED,
		transform: storedTransform(uuid),
	}) as unknown as TransformChangeEvent

/** A change event that moves `uuid` to `xMillimeters` and reports only the pose as changed. */
export const poseUpdate = (uuid: string, xMillimeters: number) =>
	({
		changeType: TransformChangeType.UPDATED,
		transform: storedTransform(uuid, { xMillimeters }),
		updatedFields: { paths: ['pose_in_observer_frame'] },
	}) as unknown as TransformChangeEvent

const letStreamEndLand = () => new Promise((resolve) => setTimeout(resolve, 0))

/**
 * Stands in for one `world_state_store`. Each stream it opens replays `events`
 * and stays open until aborted or ended, as a live stream does.
 */
export const createFakeWorldStateStore = () => {
	let transforms: TransformWithUUID[] = []
	let events: TransformChangeEvent[] = []
	let snapshotsTaken = 0
	let streamsOpened = 0
	let isNextListFailing = false
	let fetched: string[] = []
	let transformGate: Promise<void> | undefined
	// Held but left out of `listUUIDs`, as when a transform is added after a snapshot lists.
	const hiddenUUIDs = new Set<string>()
	const gatesByUUID = new Map<string, Promise<void>>()
	// How many more `getTransform` calls fail, by uuid.
	const failingFetches = new Map<string, number>()
	let drained = Promise.withResolvers<void>()
	const openStreams = new Set<{
		push: (event: TransformChangeEvent) => void
		close: () => void
		fail: (error: Error) => void
	}>()

	const createClient = (): WorldStateClient =>
		({
			listUUIDs: async () => {
				snapshotsTaken++
				if (isNextListFailing) {
					isNextListFailing = false
					throw new Error('unavailable')
				}
				return transforms
					.map((transform) => transform.uuidString)
					.filter((uuid) => !hiddenUUIDs.has(uuid))
			},
			getTransform: async (uuid: string) => {
				fetched.push(uuid)
				// Before the gates, so a fetch can fail at once and its retry still be held.
				const failuresLeft = failingFetches.get(uuid) ?? 0
				if (failuresLeft > 0) {
					failingFetches.set(uuid, failuresLeft - 1)
					throw new Error(`Fetch for ${uuid} failed`)
				}
				await transformGate
				await gatesByUUID.get(uuid)
				const transform = transforms.find((stored) => stored.uuidString === uuid)
				if (!transform) throw new Error(`No transform ${uuid}`)
				return transform
			},
			// Serves `get_entity_chunk` as one final chunk holding every point past `start`.
			doCommand: async (command: Struct) => {
				const { uuid, start } = command.toJson() as { uuid: string; start: number }
				const transform = transforms.find((stored) => stored.uuidString === uuid)
				const chunks = (transform?.metadata as Struct | undefined)?.toJson() as
					{ chunks?: { total: number } } | undefined
				const total = chunks?.chunks?.total ?? start

				return {
					entity: { physical_object: { points: { positions: base64Positions(total - start) } } },
					start,
					done: true,
				}
			},
			streamTransformChanges: async function* (
				_extra: unknown,
				{ signal }: { signal: AbortSignal }
			) {
				streamsOpened++
				const queue = [...events]
				let isEnded = false
				let failure: Error | undefined
				let wake = () => {}

				const stream = {
					push: (event: TransformChangeEvent) => {
						queue.push(event)
						wake()
					},
					close: () => {
						isEnded = true
						wake()
					},
					fail: (error: Error) => {
						failure = error
						wake()
					},
				}
				openStreams.add(stream)
				signal.addEventListener('abort', stream.close)

				try {
					let isFirstBatch = true
					while (true) {
						while (queue.length > 0) yield queue.shift() as TransformChangeEvent
						// The consumer asks for the next event only after taking the last one.
						if (isFirstBatch) drained.resolve()
						isFirstBatch = false

						if (failure) throw failure
						if (isEnded) return
						await new Promise<void>((resolve) => (wake = resolve))
					}
				} finally {
					openStreams.delete(stream)
				}
			},
		}) as unknown as WorldStateClient

	let client = createClient()

	const closeOpenStreams = () => {
		for (const { close } of openStreams) close()
		drained = Promise.withResolvers<void>()
	}

	return {
		/** The client to read the store through. */
		client: () => client,
		/** A fresh client for the same store, as a dropped and restored connection hands over. */
		reconnect: () => {
			client = createClient()
			return client
		},
		/** Sets what the store holds, and what the next stream it opens reports. */
		hold: (next: TransformWithUUID[], nextEvents: TransformChangeEvent[] = []) => {
			transforms = next
			events = nextEvents
		},
		/** Ends the open stream the way a replaced instance does, without waiting for it to land. */
		replaceInstance: closeOpenStreams,
		/** Ends the open stream cleanly, as the server can on its own, and lets the end land. */
		closeStream: async () => {
			closeOpenStreams()
			await letStreamEndLand()
		},
		/** Ends the open stream with `error`, and lets the end land. */
		failStream: async (error = new Error('resource closed')) => {
			for (const { fail } of openStreams) fail(error)
			await letStreamEndLand()
		},
		/** Sends `event` down the open stream. */
		emit: (event: TransformChangeEvent) => {
			for (const { push } of openStreams) push(event)
		},
		/** Holds every `getTransform` until the returned function is called. */
		gateTransforms: () => {
			let release = () => {}
			transformGate = new Promise((resolve) => {
				release = () => {
					transformGate = undefined
					resolve()
				}
			})
			return release
		},
		/** Holds `getTransform` for `uuid` alone until the returned function is called. */
		gateTransform: (uuid: string) => {
			let release = () => {}
			gatesByUUID.set(
				uuid,
				new Promise((resolve) => {
					release = () => {
						gatesByUUID.delete(uuid)
						resolve()
					}
				})
			)
			return release
		},
		/** Leaves `uuid` out of `listUUIDs` while still serving it from `getTransform`. */
		hideFromList: (uuid: string) => {
			hiddenUUIDs.add(uuid)
		},
		/** Makes the next `times` calls to `getTransform` for `uuid` reject. */
		failNextFetch: (uuid: string, times = 1) => {
			failingFetches.set(uuid, times)
		},
		/** Makes the next `listUUIDs` reject, failing that snapshot. */
		failNextSnapshot: () => {
			isNextListFailing = true
		},
		/** Resolves once the stream opened since the instance was last replaced has handed over every event. */
		eventsDelivered: () => drained.promise,
		/** Clears the record `fetchedUUIDs` reads. */
		forgetFetches: () => {
			fetched = []
		},
		/** Every uuid `getTransform` was asked for since the last `forgetFetches`. */
		fetchedUUIDs: () => [...fetched].toSorted(),
		/** How many times the scene has listed what the store holds. */
		snapshotsTaken: () => snapshotsTaken,
		/** How many times the scene has opened a change stream. */
		streamsOpened: () => streamsOpened,
	}
}

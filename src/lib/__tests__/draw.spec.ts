import { createWorld, type Entity, type World } from 'koota'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { hierarchy, relations } from '#lib/ecs/index.js'

vi.mock('#lib/loaders/pcd/index.js', () => ({
	parsePcdInWorker: vi.fn(() => Promise.resolve({ positions: new Float32Array(), colors: null })),
}))

import type { Metadata as MetadataType } from '#lib/metadata.js'

import { preAllocateBufferGeometry } from '#lib/attribute.js'
import { Geometry, Transform } from '#lib/buf/common/v1/common_pb.js'
import {
	Arrows,
	Drawing,
	Line,
	Model,
	ModelAsset,
	Points,
	Shape,
} from '#lib/buf/draw/v1/drawing_pb.js'
import { ColorFormat, Metadata, Relationship } from '#lib/buf/draw/v1/metadata_pb.js'
import { STRIDE } from '#lib/buffer.js'
import { createChunkLoader, type EntityChunk } from '#lib/chunking.js'
import { traits } from '#lib/ecs/index.js'
import { Pose } from '#lib/math/index.js'

import {
	drawDrawing,
	drawTransform,
	updateDrawing,
	updateMetadata,
	updateModel,
	updateTransform,
} from '../draw'

/**
Packs a flat list of float32 pose components into the proto's little-endian byte layout.
*/
const packPoses = (...values: number[]): Uint8Array<ArrayBuffer> => {
	const floats = new Float32Array(values)
	return new Uint8Array(floats.buffer as ArrayBuffer)
}

/**
Builds an arrows Drawing carrying the given packed poses under a stable UUID.
*/
const arrowsDrawing = (poses: number[], uuid = 1) =>
	new Drawing({
		referenceFrame: 'arrows-update',
		uuid: fakeUuidBytes(uuid),
		physicalObject: new Shape({
			geometryType: { case: 'arrows', value: new Arrows({ poses: packPoses(...poses) }) },
		}),
		metadata: new Metadata({ colors: new Uint8Array([0, 0, 255]) }),
	})

const fakeUuidBytes = (n: number) => {
	const bytes = new Uint8Array(16)
	bytes[15] = n
	return bytes
}

describe('drawTransform', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('adds traits for transforms', () => {
		world = createWorld()
		const transform = new Transform({
			referenceFrame: 'box-frame',
			poseInObserverFrame: {
				referenceFrame: 'arm',
				pose: new Pose(100, 200, 300),
			},
			physicalObject: new Geometry({
				geometryType: { case: 'box', value: { dimsMm: { x: 10, y: 20, z: 30 } } },
			}),
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.get(traits.Name)).toBe('box-frame')
		expect(hierarchy.getParentName(entity)).toBe('arm')
		// Pose translation is in mm. Matrix translation is in m, so the factor is 0.001.
		const matrix = entity.get(traits.Matrix)
		expect(matrix?.elements[12]).toBeCloseTo(0.1)
		expect(matrix?.elements[13]).toBeCloseTo(0.2)
		expect(matrix?.elements[14]).toBeCloseTo(0.3)
		expect(entity.get(traits.Box)).toStrictEqual({ x: 10, y: 20, z: 30 })
		expect(entity.has(traits.ReferenceFrame)).toBe(false)
		expect(entity.has(traits.ShowAxesHelper)).toBe(false)
		expect(entity.has(traits.Removable)).toBe(true)
		expect(entity.has(traits.SnapshotAPI)).toBe(true)
	})

	it('adds ReferenceFrame when no physicalObject', () => {
		world = createWorld()
		const transform = new Transform({ referenceFrame: 'orbit-frame' })

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.has(traits.ReferenceFrame)).toBe(true)
	})

	it('attaches ShowAxesHelper when metadata show_axes_helper is true', () => {
		world = createWorld()
		const transform = new Transform({
			referenceFrame: 'arm',
			metadata: {
				fields: {
					show_axes_helper: { kind: { case: 'boolValue', value: true } },
				},
			},
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.has(traits.ShowAxesHelper)).toBe(true)
	})

	it('attaches Invisible when metadata invisible is true', () => {
		world = createWorld()
		const transform = new Transform({
			referenceFrame: 'arm',
			metadata: {
				fields: {
					invisible: { kind: { case: 'boolValue', value: true } },
				},
			},
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.has(traits.Invisible)).toBe(true)
	})

	it('does not attach Removable when removable is false', () => {
		world = createWorld()
		const transform = new Transform({ referenceFrame: 'arm' })

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI, { removable: false })

		expect(entity.has(traits.Removable)).toBe(false)
	})

	it('does not add a parent relation when parent is world', () => {
		world = createWorld()
		const transform = new Transform({
			referenceFrame: 'arm',
			poseInObserverFrame: { referenceFrame: 'world', pose: new Pose() },
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(hierarchy.getParentName(entity)).toBeUndefined()
		expect(entity.has(traits.Orphan)).toBe(false)
	})

	it('adds Color trait for pointcloud with uniform color', async () => {
		world = createWorld()
		const { parsePcdInWorker } = await import('#lib/loaders/pcd/index.js')
		const positions = new Float32Array(6)
		vi.mocked(parsePcdInWorker).mockResolvedValueOnce({
			id: 0,
			positions,
			colors: undefined,
			bounds: undefined,
			boundsTree: undefined,
			shuffled: 0,
		})

		const pointCloud = new Uint8Array(0)
		const metadataColors = new Uint8Array([0, 255, 0])
		const base64Colors = btoa(String.fromCharCode(...metadataColors))
		const transform = new Transform({
			referenceFrame: 'cloud-uniform',
			physicalObject: new Geometry({
				geometryType: { case: 'pointcloud', value: { pointCloud } },
			}),
			metadata: {
				fields: {
					colors: { kind: { case: 'stringValue', value: base64Colors } },
				},
			},
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)
		await Promise.resolve()

		expect(entity.get(traits.Color)).toStrictEqual({ r: 0, g: 1, b: 0 })
	})

	it('adds per-vertex colors to BufferGeometry for pointcloud', async () => {
		world = createWorld()
		const { parsePcdInWorker } = await import('#lib/loaders/pcd/index.js')
		const positions = new Float32Array(6)
		const pcdColors = new Uint8Array([255, 0, 0, 0, 255, 0])
		const metadataColors = new Uint8Array([0, 255, 0, 0, 0, 255])
		vi.mocked(parsePcdInWorker).mockResolvedValueOnce({
			id: 0,
			positions,
			colors: pcdColors,
			bounds: undefined,
			boundsTree: undefined,
			shuffled: 0,
		})

		const pointCloud = new Uint8Array(0)
		const base64Colors = btoa(String.fromCharCode(...metadataColors))
		const transform = new Transform({
			referenceFrame: 'cloud-vertex',
			physicalObject: new Geometry({
				geometryType: { case: 'pointcloud', value: { pointCloud } },
			}),
			metadata: {
				fields: {
					colors: { kind: { case: 'stringValue', value: base64Colors } },
				},
			},
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)
		await Promise.resolve()

		expect(entity.has(traits.Colors)).toBe(false)
		expect(entity.get(traits.BufferGeometry)?.getAttribute('color')).toBeTruthy()
	})
})

describe('drawDrawing', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('adds traits for drawing', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'line-1',
			poseInObserverFrame: { referenceFrame: 'base', pose: new Pose(5, 6, 7) },
			physicalObject: new Shape({
				geometryType: {
					case: 'line',
					value: new Line({ positions: new Uint8Array(24), lineWidth: 3, dotSize: 6 }),
				},
			}),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI, { removable: true })

		expect(entity.get(traits.Name)).toBe('line-1')
		expect(hierarchy.getParentName(entity)).toBe('base')
		expect(entity.has(traits.LinePositions)).toBe(true)
		expect(entity.get(traits.LineWidth)).toBe(3)
		expect(entity.get(traits.DotSize)).toBe(6)
		expect(entity.has(traits.Color)).toBe(true)
		expect(entity.has(traits.DotColors)).toBe(true)
		expect(entity.has(traits.ShowAxesHelper)).toBe(false)
		expect(entity.has(traits.Removable)).toBe(true)
		expect(entity.has(traits.SnapshotAPI)).toBe(true)
	})

	it('does not attach Removable when removable is false', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'pts',
			physicalObject: new Shape({
				geometryType: { case: 'points', value: new Points({ positions: new Uint8Array(12) }) },
			}),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI, { removable: false })

		expect(entity.has(traits.Removable)).toBe(false)
	})

	it('attaches ShowAxesHelper when metadata showAxesHelper is true', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'line-with-axes',
			physicalObject: new Shape({
				geometryType: {
					case: 'line',
					value: new Line({ positions: new Uint8Array(24) }),
				},
			}),
			metadata: new Metadata({ showAxesHelper: true }),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI)

		expect(entity.has(traits.ShowAxesHelper)).toBe(true)
	})

	it('attaches Invisible when metadata invisible is true', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'line-invisible',
			physicalObject: new Shape({
				geometryType: {
					case: 'line',
					value: new Line({ positions: new Uint8Array(24) }),
				},
			}),
			metadata: new Metadata({ invisible: true }),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI)

		expect(entity.has(traits.Invisible)).toBe(true)
	})

	it('attaches Invisible to root entity when model metadata invisible is true', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'robot-invisible',
			poseInObserverFrame: { referenceFrame: 'arm', pose: new Pose() },
			physicalObject: new Shape({
				geometryType: {
					case: 'model',
					value: new Model({
						assets: [
							new ModelAsset({ content: { case: 'url', value: 'https://example.com/model.gltf' } }),
						],
					}),
				},
			}),
			metadata: new Metadata({ invisible: true }),
		})

		const { entity: rootEntity } = drawDrawing(world, drawing, traits.SnapshotAPI)
		const [assetEntity] = world.query(relations.ChildOf(rootEntity))

		expect(rootEntity.has(traits.Invisible)).toBe(true)
		expect(assetEntity.has(traits.Invisible)).toBe(true)
	})

	it('adds Color/Colors traits for arrows', () => {
		world = createWorld()

		const singleColorDrawing = new Drawing({
			referenceFrame: 'arrows-single',
			physicalObject: new Shape({
				geometryType: { case: 'arrows', value: new Arrows({ poses: new Uint8Array(24) }) },
			}),
			metadata: new Metadata({ colors: new Uint8Array([255, 0, 0]) }),
		})

		const multiColorDrawing = new Drawing({
			referenceFrame: 'arrows-multi',
			physicalObject: new Shape({
				geometryType: { case: 'arrows', value: new Arrows({ poses: new Uint8Array(48) }) },
			}),
			metadata: new Metadata({ colors: new Uint8Array([255, 0, 0, 0, 255, 0]) }),
		})

		const { entity: single } = drawDrawing(world, singleColorDrawing, traits.SnapshotAPI)
		const { entity: multi } = drawDrawing(world, multiColorDrawing, traits.SnapshotAPI)

		expect(single.get(traits.Color)).toStrictEqual({ r: 1, g: 0, b: 0 })
		expect(multi.get(traits.Colors)).toStrictEqual(new Uint8Array([255, 0, 0, 0, 255, 0]))
	})

	it('spawns a root entity and per-asset entities for model drawings, each with api trait', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'robot-model',
			poseInObserverFrame: { referenceFrame: 'arm', pose: new Pose() },
			physicalObject: new Shape({
				geometryType: {
					case: 'model',
					value: new Model({
						scale: { x: 2, y: 2, z: 2 },
						assets: [
							new ModelAsset({ content: { case: 'url', value: 'https://example.com/model.gltf' } }),
						],
					}),
				},
			}),
		})

		const { entity: rootEntity } = drawDrawing(world, drawing, traits.SnapshotAPI)
		const [assetEntity] = world.query(relations.ChildOf(rootEntity))

		expect(rootEntity.has(traits.ReferenceFrame)).toBe(true)
		expect(rootEntity.get(traits.Name)).toBe('robot-model')
		expect(hierarchy.getParentName(rootEntity)).toBe('arm')
		expect(rootEntity.has(traits.SnapshotAPI)).toBe(true)
		expect(hierarchy.getParentName(assetEntity)).toBe('robot-model')
		expect(assetEntity.targetFor(relations.ChildOf)).toBe(rootEntity)
		expect(assetEntity.has(traits.SnapshotAPI)).toBe(true)
		const assetMatrix = assetEntity.get(traits.Matrix)
		expect(assetMatrix?.elements[0]).toBeCloseTo(2)
		expect(assetMatrix?.elements[5]).toBeCloseTo(2)
		expect(assetMatrix?.elements[10]).toBeCloseTo(2)
		expect(assetEntity.get(traits.GLTF)).toStrictEqual({
			source: { url: 'https://example.com/model.gltf' },
			animationName: '',
		})
	})

	it('adds point-specific traits for points drawings', () => {
		world = createWorld()
		const center = new Pose(10, 20, 30)
		const drawing = new Drawing({
			referenceFrame: 'points-1',
			physicalObject: new Shape({
				center,
				geometryType: {
					case: 'points',
					value: new Points({ positions: new Uint8Array(24), pointSize: 8 }),
				},
			}),
			metadata: new Metadata({ colors: new Uint8Array([0, 255, 0]) }),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI)

		// Center holds the decoded wire object, not a Pose instance — compare fields only.
		expect(entity.get(traits.Center)).toEqual(center)
		expect(entity.has(traits.BufferGeometry)).toBe(true)
		expect(entity.has(traits.Points)).toBe(true)
		expect(entity.get(traits.PointSize)).toBe(8)
		expect(entity.get(traits.Color)).toStrictEqual({ r: 0, g: 1, b: 0 })
	})
})

describe('updateTransform', () => {
	let world: World
	afterEach(() => world?.destroy())

	it("clears the parent relation when a frame's parent changes back to 'world'", () => {
		world = createWorld()

		const initial = new Transform({
			referenceFrame: 'child',
			poseInObserverFrame: { referenceFrame: 'arm', pose: {} },
		})
		const { entity } = drawTransform(world, initial, traits.SnapshotAPI)
		expect(hierarchy.getParentName(entity)).toBe('arm')

		updateTransform(entity, {
			...initial,
			poseInObserverFrame: { referenceFrame: 'world', pose: {} },
		} as Transform)

		expect(hierarchy.getParentName(entity)).toBeUndefined()
	})

	it("attaches a parent when a frame's parent changes from 'world' to a named frame", () => {
		world = createWorld()

		const initial = new Transform({
			referenceFrame: 'child',
			poseInObserverFrame: { referenceFrame: 'world', pose: new Pose() },
		})
		const { entity } = drawTransform(world, initial, traits.SnapshotAPI)
		expect(hierarchy.getParentName(entity)).toBeUndefined()

		updateTransform(entity, {
			...initial,
			poseInObserverFrame: { referenceFrame: 'base', pose: {} },
		} as Transform)

		expect(hierarchy.getParentName(entity)).toBe('base')
	})

	it("keeps a cloud's metadata color over its own colors once the redraw's parse lands", async () => {
		world = createWorld()
		const { parsePcdInWorker } = await import('#lib/loaders/pcd/index.js')
		vi.mocked(parsePcdInWorker).mockImplementation(parsedWithNativeColors)
		const { entity } = drawTransform(world, pointCloudTransform([255, 0, 0]), traits.SnapshotAPI)
		await vi.waitFor(() => expect(entity.has(traits.BufferGeometry)).toBe(true))

		updateTransform(entity, pointCloudTransform([0, 255, 255]))
		await new Promise((resolve) => setTimeout(resolve, 0))

		const color = entity.get(traits.BufferGeometry)?.getAttribute('color')
		expect([...(color?.array ?? [])]).toStrictEqual([0, 255, 255, 0, 255, 255])
	})

	it("keeps a cloud's own colors when the redraw carries no metadata colors", async () => {
		world = createWorld()
		const { parsePcdInWorker } = await import('#lib/loaders/pcd/index.js')
		vi.mocked(parsePcdInWorker).mockImplementation(parsedWithNativeColors)
		const { entity } = drawTransform(world, pointCloudTransform([255, 0, 0]), traits.SnapshotAPI)
		await vi.waitFor(() => expect(entity.has(traits.BufferGeometry)).toBe(true))

		updateTransform(entity, pointCloudTransform([]))
		await new Promise((resolve) => setTimeout(resolve, 0))

		const color = entity.get(traits.BufferGeometry)?.getAttribute('color')
		expect([...(color?.array ?? [])]).toStrictEqual([0, 0, 50, 0, 0, 97])
	})
})

/**
A two-point parse result carrying the cloud's own dark blue colors, as a colored PCD has.
*/
const parsedWithNativeColors = () =>
	Promise.resolve({
		id: 0,
		positions: new Float32Array(6),
		colors: new Uint8Array([0, 0, 50, 0, 0, 97]),
		bounds: undefined,
		boundsTree: undefined,
		shuffled: 0,
	})

/**
Builds a point cloud transform under a stable name, carrying a single color.
*/
const pointCloudTransform = (colors: number[]) =>
	new Transform({
		referenceFrame: 'recolored-cloud',
		physicalObject: new Geometry({
			geometryType: { case: 'pointcloud', value: { pointCloud: new Uint8Array(0) } },
		}),
		metadata: {
			fields: {
				colors: { kind: { case: 'stringValue', value: btoa(String.fromCharCode(...colors)) } },
			},
		},
	})

describe('updateDrawing arrows', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('rewrites the Positions buffer to the new poses when re-drawn under the same UUID', () => {
		world = createWorld()

		const { entity } = drawDrawing(world, arrowsDrawing([100, 0, 0, 0, 0, 1]), traits.SnapshotAPI)
		expect([...(entity.get(traits.Positions) ?? [])]).toEqual([100, 0, 0, 0, 0, 1])

		updateDrawing(world, entity, arrowsDrawing([500, 200, 0, 1, 0, 0]))

		expect([...(entity.get(traits.Positions) ?? [])]).toEqual([500, 200, 0, 1, 0, 0])
	})

	it('notifies renderers watching Positions so the arrows re-render in place', () => {
		world = createWorld()

		const { entity } = drawDrawing(world, arrowsDrawing([100, 0, 0, 0, 0, 1]), traits.SnapshotAPI)

		let notified: Float32Array | undefined
		const unsubscribe = world.onChange(traits.Positions, (changed) => {
			notified = changed.get(traits.Positions)
		})

		updateDrawing(world, entity, arrowsDrawing([500, 0, 0, 0, 0, 1]))
		unsubscribe()

		expect(notified?.[0]).toBe(500)
	})
})

describe('updateMetadata', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('toggles ShowAxesHelper on and off', () => {
		world = createWorld()
		const entity = world.spawn(traits.Opacity(1))

		updateMetadata(entity, { colorFormat: ColorFormat.UNSPECIFIED, showAxesHelper: true })
		expect(entity.has(traits.ShowAxesHelper)).toBe(true)

		updateMetadata(entity, { colorFormat: ColorFormat.UNSPECIFIED, showAxesHelper: false })
		expect(entity.has(traits.ShowAxesHelper)).toBe(false)
	})

	it('toggles Invisible on and off', () => {
		world = createWorld()
		const entity = world.spawn(traits.Opacity(1))

		updateMetadata(entity, { colorFormat: ColorFormat.UNSPECIFIED, invisible: true })
		expect(entity.has(traits.Invisible)).toBe(true)

		updateMetadata(entity, { colorFormat: ColorFormat.UNSPECIFIED, invisible: false })
		expect(entity.has(traits.Invisible)).toBe(false)
	})

	it('replaces a single Color with vertex Colors and vice versa', () => {
		world = createWorld()
		const entity = world.spawn(traits.Opacity(1))

		updateMetadata(entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			colors: new Uint8Array([255, 0, 0]),
		})
		expect(entity.get(traits.Color)).toStrictEqual({ r: 1, g: 0, b: 0 })
		expect(entity.has(traits.Colors)).toBe(false)

		updateMetadata(entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			colors: new Uint8Array([255, 0, 0, 0, 255, 0]),
		})
		expect(entity.has(traits.Color)).toBe(false)
		expect(entity.get(traits.Colors)).toStrictEqual(new Uint8Array([255, 0, 0, 0, 255, 0]))

		updateMetadata(entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			colors: new Uint8Array([0, 255, 0]),
		})
		expect(entity.get(traits.Color)).toStrictEqual({ r: 0, g: 1, b: 0 })
		expect(entity.has(traits.Colors)).toBe(false)
	})

	it('sets Opacity from metadata.opacities', () => {
		world = createWorld()
		const entity = world.spawn(traits.Opacity(1))

		updateMetadata(entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			opacities: new Uint8Array([128]),
		})
		expect(entity.get(traits.Opacity)).toBeCloseTo(128 / 255)

		updateMetadata(entity, { colorFormat: ColorFormat.UNSPECIFIED })
		expect(entity.get(traits.Opacity)).toBe(1)
	})
})

describe('Uuid trait', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('attaches Uuid trait to drawTransform when uuid bytes are present', () => {
		world = createWorld()
		const transform = new Transform({
			referenceFrame: 'with-uuid',
			uuid: fakeUuidBytes(1),
		})

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.has(traits.UUID)).toBe(true)
		expect(entity.get(traits.UUID)).toBeTruthy()
	})

	it('does not attach Uuid trait when uuid bytes are empty', () => {
		world = createWorld()
		const transform = new Transform({ referenceFrame: 'no-uuid' })

		const { entity } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(entity.has(traits.UUID)).toBe(false)
	})

	it('attaches Uuid trait to drawDrawing when uuid bytes are present', () => {
		world = createWorld()
		const drawing = new Drawing({
			referenceFrame: 'drawing-with-uuid',
			uuid: fakeUuidBytes(2),
			physicalObject: new Shape({
				geometryType: {
					case: 'line',
					value: new Line({ positions: new Uint8Array(24) }),
				},
			}),
		})

		const { entity } = drawDrawing(world, drawing, traits.SnapshotAPI)

		expect(entity.has(traits.UUID)).toBe(true)
		expect(entity.get(traits.UUID)).toBeTruthy()
	})
})

describe('drawDrawing with metadata relationships', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('returns the relationships carried in the drawing metadata', () => {
		world = createWorld()
		const targetUuid = fakeUuidBytes(10)
		const drawing = new Drawing({
			referenceFrame: 'source-drawing',
			uuid: fakeUuidBytes(1),
			physicalObject: new Shape({
				geometryType: {
					case: 'line',
					value: new Line({ positions: new Uint8Array(24) }),
				},
			}),
			metadata: new Metadata({
				relationships: [new Relationship({ targetUuid, type: 'HoverLink' })],
			}),
		})

		const { relationships } = drawDrawing(world, drawing, traits.SnapshotAPI)

		expect(relationships).toEqual([{ targetUuid, type: 'HoverLink', indexMapping: undefined }])
	})
})

describe('drawTransform with struct relationships', () => {
	let world: World
	afterEach(() => world?.destroy())

	it('parses relationships from transform struct metadata', () => {
		world = createWorld()
		const targetUuid = fakeUuidBytes(20)
		const base64TargetUuid = btoa(String.fromCharCode(...targetUuid))

		const transform = new Transform({
			referenceFrame: 'source-transform',
			uuid: fakeUuidBytes(1),
			metadata: {
				fields: {
					relationships: {
						kind: {
							case: 'listValue',
							value: {
								values: [
									{
										kind: {
											case: 'structValue',
											value: {
												fields: {
													target_uuid: {
														kind: { case: 'stringValue', value: base64TargetUuid },
													},
													type: {
														kind: { case: 'stringValue', value: 'HoverLink' },
													},
													index_mapping: {
														kind: { case: 'stringValue', value: 'index * 2' },
													},
												},
											},
										},
									},
								],
							},
						},
					},
				},
			},
		})

		const { relationships } = drawTransform(world, transform, traits.SnapshotAPI)

		expect(relationships).toEqual([{ targetUuid, type: 'HoverLink', indexMapping: 'index * 2' }])
	})
})

describe('createChunkLoader', () => {
	let world: World
	afterEach(() => world?.destroy())

	const emptyMetadata: MetadataType = { colorFormat: ColorFormat.UNSPECIFIED }

	it('start is a no-op when metadata has no chunks', () => {
		world = createWorld()
		const entity = world.spawn()
		const fetchChunk = vi.fn()

		const loader = createChunkLoader({
			world,
			invalidate: () => {},
			fetchChunk,
		})

		loader.start('uuid', entity, emptyMetadata)

		expect(entity.has(traits.ChunkProgress)).toBe(false)
		expect(fetchChunk).not.toHaveBeenCalled()
	})

	it('writes chunks, advances ChunkProgress, and removes it when done', async () => {
		world = createWorld()
		const total = 6
		const firstChunkEnd = 3
		const geometry = preAllocateBufferGeometry(total, STRIDE.POSITIONS, {
			colorFormat: ColorFormat.UNSPECIFIED,
		})
		const entity = world.spawn(traits.BufferGeometry(geometry))

		const chunk: EntityChunk = {
			start: firstChunkEnd,
			positions: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]),
			done: true,
		}
		const fetchChunk = vi.fn(async () => chunk)

		const invalidate = vi.fn()

		const loader = createChunkLoader({ world, invalidate, fetchChunk })

		loader.start('uuid', entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			chunks: { chunkSize: firstChunkEnd, total, stride: STRIDE.POSITIONS },
		})

		expect(entity.get(traits.ChunkProgress)).toStrictEqual({
			loaded: firstChunkEnd,
			total,
		})

		await vi.waitFor(() => {
			expect(entity.has(traits.ChunkProgress)).toBe(false)
		})

		expect(fetchChunk).toHaveBeenCalledTimes(1)
		expect(fetchChunk).toHaveBeenCalledWith('uuid', firstChunkEnd, expect.any(AbortSignal))
		expect(invalidate).toHaveBeenCalled()
		expect(geometry.drawRange.count).toBe(total)
	})

	it('writes a chunk that arrives before the entity has its geometry', async () => {
		world = createWorld()
		const total = 6
		const firstChunkEnd = 3
		const entity = world.spawn()
		const loader = createChunkLoader({
			world,
			invalidate: () => {},
			fetchChunk: async () => ({
				start: firstChunkEnd,
				positions: new Float32Array([1, 2, 3, 4, 5, 6, 7, 8, 9]),
				done: true,
			}),
		})
		loader.start('uuid', entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			chunks: { chunkSize: firstChunkEnd, total, stride: STRIDE.POSITIONS },
		})
		await new Promise((resolve) => setTimeout(resolve, 0))
		const geometry = preAllocateBufferGeometry(total, STRIDE.POSITIONS, {
			colorFormat: ColorFormat.UNSPECIFIED,
		})

		entity.add(traits.BufferGeometry(geometry))

		await vi.waitFor(() => {
			expect(geometry.drawRange.count, 'drawn points after the late geometry').toBe(total)
		})
	})

	it('dispose aborts in-flight fetches and stops the loop', async () => {
		world = createWorld()
		const total = 12
		const firstChunkEnd = 4
		const geometry = preAllocateBufferGeometry(total, STRIDE.POSITIONS, {
			colorFormat: ColorFormat.UNSPECIFIED,
		})
		const entity = world.spawn(traits.BufferGeometry(geometry))

		let seenSignal: AbortSignal | undefined
		const fetchChunk = vi.fn(async (_uuid: string, _start: number, signal: AbortSignal) => {
			seenSignal = signal
			return await new Promise<EntityChunk | null>((_, reject) => {
				signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
			})
		})

		const loader = createChunkLoader({
			world,
			invalidate: () => {},
			fetchChunk,
		})

		loader.start('uuid', entity, {
			colorFormat: ColorFormat.UNSPECIFIED,
			chunks: { chunkSize: firstChunkEnd, total, stride: STRIDE.POSITIONS },
		})

		expect(entity.has(traits.ChunkProgress)).toBe(true)

		loader.dispose()

		await vi.waitFor(() => {
			expect(seenSignal?.aborted).toBe(true)
			expect(entity.has(traits.ChunkProgress)).toBe(false)
		})
	})
})

const HALF_OPACITY = new Uint8Array([128])

describe('updateModel', () => {
	let world: World
	afterEach(() => world?.destroy())

	const modelDrawing = (url: string, pose: Pose, parent = 'world', metadata?: Metadata) =>
		new Drawing({
			referenceFrame: 'streamed-model',
			poseInObserverFrame: { referenceFrame: parent, pose },
			physicalObject: new Shape({
				geometryType: {
					case: 'model',
					value: new Model({
						assets: [new ModelAsset({ content: { case: 'url', value: url } })],
					}),
				},
			}),
			metadata,
		})

	it('moves the root and keeps the loaded asset when only the pose changes', () => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			modelDrawing('https://example.com/link.glb', new Pose()),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(root))

		const { entity: updated } = updateModel(
			world,
			root,
			modelDrawing('https://example.com/link.glb', new Pose(100, 200, 300), 'arm'),
			traits.SnapshotAPI
		)

		expect(updated).toBe(root)
		expect(world.has(asset)).toBe(true)
		expect([...world.query(relations.ChildOf(root))]).toStrictEqual([asset])
		expect(updated.get(traits.Matrix)?.elements[12]).toBeCloseTo(0.1)
		expect(hierarchy.getParentName(updated)).toBe('arm')
	})

	it('applies visibility and opacity in place, keeping the loaded asset', () => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			modelDrawing('https://example.com/link.glb', new Pose()),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(root))

		updateModel(
			world,
			root,
			modelDrawing(
				'https://example.com/link.glb',
				new Pose(),
				'world',
				new Metadata({ invisible: true, opacities: HALF_OPACITY })
			),
			traits.SnapshotAPI
		)

		expect(world.has(asset)).toBe(true)
		expect(root.has(traits.Invisible)).toBe(true)
		expect(asset.has(traits.Invisible)).toBe(true)
		expect(asset.get(traits.Opacity)).toBeCloseTo(128 / 255)
	})

	it('respawns when the assets change', () => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			modelDrawing('https://example.com/link.glb', new Pose()),
			traits.SnapshotAPI
		)

		const { entity: updated } = updateModel(
			world,
			root,
			modelDrawing('https://example.com/other.glb', new Pose()),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(updated))

		expect(world.has(root)).toBe(false)
		expect(asset.get(traits.GLTF)?.source).toStrictEqual({ url: 'https://example.com/other.glb' })
	})

	const LINK_URL = 'https://example.com/link.glb'

	const urlAsset = (url: string) => new ModelAsset({ content: { case: 'url', value: url } })

	const glbAsset = (...bytes: number[]) =>
		new ModelAsset({ content: { case: 'data', value: new Uint8Array(bytes) } })

	const drawingOf = (model: Model, referenceFrame = 'streamed-model', metadata?: Metadata) =>
		new Drawing({
			referenceFrame,
			poseInObserverFrame: { referenceFrame: 'world', pose: new Pose() },
			physicalObject: new Shape({ geometryType: { case: 'model', value: model } }),
			metadata,
		})

	it.each([
		{
			change: 'scale',
			next: drawingOf(new Model({ assets: [urlAsset(LINK_URL)], scale: { x: 2, y: 2, z: 2 } })),
			read: (asset: Entity) => asset.get(traits.Matrix)?.elements[0],
			expected: 2,
		},
		{
			change: 'animation name',
			next: drawingOf(new Model({ assets: [urlAsset(LINK_URL)], animationName: 'wave' })),
			read: (asset: Entity) => asset.get(traits.GLTF)?.animationName,
			expected: 'wave',
		},
		{
			change: 'reference frame',
			next: drawingOf(new Model({ assets: [urlAsset(LINK_URL)] }), 'renamed-model'),
			read: (asset: Entity) => asset.get(traits.Name),
			expected: 'renamed-model model 1',
		},
	])('respawns the asset when the $change changes', ({ next, read, expected }) => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			drawingOf(new Model({ assets: [urlAsset(LINK_URL)] })),
			traits.SnapshotAPI
		)

		const { entity: updated } = updateModel(world, root, next, traits.SnapshotAPI)
		const [asset] = world.query(relations.ChildOf(updated))

		expect(read(asset)).toBe(expected)
	})

	it('keeps the loaded asset when an inline GLB arrives again with equal bytes', () => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			drawingOf(new Model({ assets: [glbAsset(1, 2, 3)] })),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(root))

		const { entity: updated } = updateModel(
			world,
			root,
			drawingOf(new Model({ assets: [glbAsset(1, 2, 3)] })),
			traits.SnapshotAPI
		)

		expect([...world.query(relations.ChildOf(updated))]).toStrictEqual([asset])
	})

	it('respawns the asset when the inline GLB bytes change', () => {
		world = createWorld()
		const { entity: root } = drawDrawing(
			world,
			drawingOf(new Model({ assets: [glbAsset(1, 2, 3)] })),
			traits.SnapshotAPI
		)

		const { entity: updated } = updateModel(
			world,
			root,
			drawingOf(new Model({ assets: [glbAsset(1, 2, 4)] })),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(updated))

		expect(asset.get(traits.GLTF)?.source).toStrictEqual({ glb: new Uint8Array([1, 2, 4]) })
	})

	it.each([
		{ flag: 'invisible' as const, trait: traits.Invisible },
		{ flag: 'showAxesHelper' as const, trait: traits.ShowAxesHelper },
	])('clears $flag on the root and the asset in place', ({ flag, trait }) => {
		world = createWorld()
		const model = () => new Model({ assets: [urlAsset(LINK_URL)] })
		const { entity: root } = drawDrawing(
			world,
			drawingOf(model(), 'streamed-model', new Metadata({ [flag]: true })),
			traits.SnapshotAPI
		)
		const [asset] = world.query(relations.ChildOf(root))

		updateModel(world, root, drawingOf(model()), traits.SnapshotAPI)

		expect({ root: root.has(trait), asset: asset.has(trait) }).toStrictEqual({
			root: false,
			asset: false,
		})
	})

	it('drops Removable in place when the update is not removable', () => {
		world = createWorld()
		const model = () => new Model({ assets: [urlAsset(LINK_URL)] })
		const { entity: root } = drawDrawing(world, drawingOf(model()), traits.SnapshotAPI)

		updateModel(world, root, drawingOf(model()), traits.SnapshotAPI, { removable: false })

		expect(
			{ isAlive: world.has(root), isRemovable: root.has(traits.Removable) },
			'the root survives and loses Removable'
		).toStrictEqual({ isAlive: true, isRemovable: false })
	})

	it('leaves other entities parented to the model frame untouched', () => {
		world = createWorld()
		const model = () => new Model({ assets: [urlAsset(LINK_URL)] })
		const { entity: root } = drawDrawing(world, drawingOf(model()), traits.SnapshotAPI)
		const gripper = world.spawn(traits.Name('gripper'), relations.ChildOf(root), traits.Opacity(1))

		updateModel(
			world,
			root,
			drawingOf(
				model(),
				'streamed-model',
				new Metadata({ invisible: true, opacities: HALF_OPACITY })
			),
			traits.SnapshotAPI
		)

		expect({
			isInvisible: gripper.has(traits.Invisible),
			opacity: gripper.get(traits.Opacity),
		}).toStrictEqual({ isInvisible: false, opacity: 1 })
	})
})

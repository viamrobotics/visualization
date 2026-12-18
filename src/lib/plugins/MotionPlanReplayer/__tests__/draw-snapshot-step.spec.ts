import { createWorld, type Entity, trait, type World } from 'koota'
import { UuidTool } from 'uuid-tool'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import type { SnapshotEntity } from '#lib/snapshot.js'

import { Geometry, Pose, PoseInFrame, Sphere, Transform } from '#lib/buf/common/v1/common_pb.js'
import { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'
import { setOrAddTrait, traits } from '#lib/ecs/index.js'

import { drawSnapshotStep } from '../draw-snapshot-step'
import { OBSTACLE_STYLE, PATH_STYLE } from '../inspect-ik/pose-sets'

const Member = trait()

interface FrameSpec {
	name: string
	uuid: string
	x?: number
	hasGeometry?: boolean
}

const arm = { name: 'arm', uuid: '00000000-0000-4000-8000-000000000001' }
const table = { name: 'table', uuid: '00000000-0000-4000-8000-000000000002' }

function buildStep(frames: FrameSpec[]): Snapshot {
	return new Snapshot({
		transforms: frames.map(
			({ name, uuid, x = 0, hasGeometry = true }) =>
				new Transform({
					referenceFrame: name,
					poseInObserverFrame: new PoseInFrame({ referenceFrame: 'world', pose: new Pose({ x }) }),
					physicalObject: hasGeometry
						? new Geometry({
								geometryType: { case: 'sphere', value: new Sphere({ radiusMm: 10 }) },
							})
						: undefined,
					uuid: Uint8Array.from(UuidTool.toBytes(uuid)),
				})
		),
	})
}

function findByName(world: World, name: string): Entity {
	const entity = world.query(traits.Name).find((candidate) => candidate.get(traits.Name) === name)
	if (!entity) throw new Error(`no entity named ${name}`)
	return entity
}

describe('drawSnapshotStep', () => {
	let world: World
	let entityMap: Map<string, SnapshotEntity>

	function draw(snapshot: Snapshot, movingFrames: ReadonlySet<string> | undefined): void {
		entityMap = drawSnapshotStep(world, snapshot, entityMap, {
			members: world.query(Member),
			movingFrames,
			style: PATH_STYLE,
			onspawn: (spawned) => spawned.entity.add(Member),
		})
	}

	beforeEach(() => {
		world = createWorld()
		entityMap = new Map()
	})

	afterEach(() => world.destroy())

	it('draws a moving frame in the given style', () => {
		draw(buildStep([arm, table]), new Set(['arm']))

		const entity = findByName(world, 'arm')
		expect(entity.get(traits.Color)).toEqual(PATH_STYLE.rgb)
		expect(entity.get(traits.Opacity)).toBe(0.8)
	})

	it('draws a frame that holds still in the obstacle gray', () => {
		draw(buildStep([arm, table]), new Set(['arm']))

		const entity = findByName(world, 'table')
		expect(entity.get(traits.Color)).toEqual(OBSTACLE_STYLE.rgb)
		expect(entity.get(traits.Opacity)).toBe(0.6)
	})

	it('draws every frame in the given style when there is no motion to judge', () => {
		draw(buildStep([table]), undefined)

		expect(findByName(world, 'table').get(traits.Color)).toEqual(PATH_STYLE.rgb)
	})

	it('leaves a frame with no geometry uncolored', () => {
		draw(buildStep([{ ...arm, hasGeometry: false }]), new Set(['arm']))

		expect(findByName(world, 'arm').has(traits.Color)).toBe(false)
	})

	it('tags each spawned entity once and moves it in place on the next step', () => {
		draw(buildStep([arm]), new Set(['arm']))
		const first = findByName(world, 'arm')

		draw(buildStep([{ ...arm, x: 100 }]), new Set(['arm']))

		expect([...world.query(Member)]).toEqual([first])
	})

	it('keeps an opacity edit made between steps', () => {
		draw(buildStep([arm]), new Set(['arm']))
		setOrAddTrait(findByName(world, 'arm'), traits.Opacity, 0.2)

		draw(buildStep([{ ...arm, x: 100 }]), new Set(['arm']))

		expect(findByName(world, 'arm').get(traits.Opacity)).toBe(0.2)
	})

	it('keeps a frame hidden between steps hidden', () => {
		draw(buildStep([arm]), new Set(['arm']))
		findByName(world, 'arm').add(traits.Invisible)

		draw(buildStep([{ ...arm, x: 100 }]), new Set(['arm']))

		expect(findByName(world, 'arm').has(traits.Invisible)).toBe(true)
	})
})

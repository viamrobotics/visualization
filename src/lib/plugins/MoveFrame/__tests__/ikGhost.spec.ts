import { Struct } from '@bufbuild/protobuf'
import { PoseInFrame, robotApi, Transform } from '@viamrobotics/sdk'
import { createWorld, type World } from 'koota'
import { flushSync, mount, unmount } from 'svelte'
import { Color, Group, Matrix4 } from 'three'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import type { FramesContext } from '#lib/hooks/useFrames.svelte.js'
import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { resolveOrphans } from '#lib/ecs/hierarchy.js'
import { traits } from '#lib/ecs/index.js'
import { installWorldMatrixListeners, worldMatricesSettled } from '#lib/ecs/worldMatrix.js'
import { Pose } from '#lib/math/index.js'
import * as solveIkModule from '#lib/motion/ik/solveIk.js'

import { COLLISION_COLOR } from '../collisions/collisionColor'
import { createColorStash, syncCollisionColors } from '../collisions/collisionColors'
import { clearIkGhost, createIkGhost, type IkGhostSource, updateIkGhost } from '../ikGhost'
import { createPreviewGhosts, spawnPreviewGhosts } from '../previewGhosts'
import { ikGhostName, previewName } from '../previewNames'
import { type IkGhostHandle } from '../useIkGhost.svelte'
import IkGhostHost from './__fixtures__/IkGhostHost.svelte'

vi.mock('#lib/motion/ik/solveIk.js', { spy: true })

const tipModel = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('#lib/hooks/use3DModels.svelte.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/hooks/use3DModels.svelte.js')>()),
	use3DModels: () => ({
		current: { swing: { tip: tipModel.current } },
		arms: [],
		grippers: [],
		generics: [],
		shouldRender: true,
		display: 'model',
		modelCenters: new Map(),
		parseComponent: vi.fn(),
	}),
}))

const UUID_BYTE_LENGTH = 16
const ARM = 'swing'
const TERMINAL = `${ARM}:tip`
const CHILD = `${ARM}:camera`
const CAMERA = 'camera-1'
const GRIPPER = 'gripper-1'
const QUARTER_TURN_RAD = Math.PI / 2
/** Where the camera sits with the joint at a quarter turn: its (0, 100) mm offset rotated 90° about z. */
const CAMERA_AT_QUARTER_TURN_M = [-0.1, 0] as const
const ARM_LENGTH_MM = 200
const CHILD_OFFSET_MM = 100
const MM_PER_M = 1000
const UNREACHABLE_GOAL_M = 10
const POSITION_PRECISION = 6

const zeroUuid = (): Uint8Array<ArrayBuffer> => new Uint8Array(UUID_BYTE_LENGTH)

/** One revolute joint about +z, a terminal link 200 mm out along +x, and a camera 100 mm along +y of that. */
const swingDescriptors = (): FrameDescriptor[] => [
	{
		kind: 'joint',
		motion: 'rotational',
		name: `${ARM}:joint`,
		parent: 'world',
		axis: { X: 0, Y: 0, Z: 1 },
		componentName: ARM,
		jointIndex: 0,
		geometry: null,
		uuid: zeroUuid(),
	},
	{
		kind: 'static',
		name: TERMINAL,
		parent: `${ARM}:joint`,
		localPose: new Pose(ARM_LENGTH_MM, 0, 0),
		geometry: null,
		uuid: zeroUuid(),
		terminalOf: ARM,
	},
	{
		kind: 'static',
		name: CHILD,
		parent: TERMINAL,
		localPose: new Pose(0, CHILD_OFFSET_MM, 0),
		geometry: null,
		uuid: zeroUuid(),
	},
]

const zeroAxisDescriptors = (): FrameDescriptor[] =>
	swingDescriptors().map((descriptor) =>
		descriptor.kind === 'joint' ? { ...descriptor, axis: { X: 0, Y: 0, Z: 0 } } : descriptor
	)

const sourceOf = (descriptors: FrameDescriptor[], currentJoints: number[]): IkGhostSource => ({
	descriptors,
	arm: ARM,
	currentJoints,
})

const goalAt = (x: number, y: number): Matrix4 => new Matrix4().makeTranslation(x, y, 0)

const twinNamed = (world: World, name: string) =>
	world.query(traits.Name).find((entity) => entity.get(traits.Name) === name)

describe('updateIkGhost', () => {
	let world: World
	let stopListening: () => void

	beforeEach(() => {
		world = createWorld()
		stopListening = installWorldMatrixListeners(world)
		vi.mocked(solveIkModule.solveIk).mockClear()
	})

	afterEach(() => {
		stopListening()
		world.destroy()
	})

	it('solves once per goal from the current joints, falling back to the previous solution', () => {
		const ghost = createIkGhost()
		const source = sourceOf(swingDescriptors(), [0.3])
		const goals = [goalAt(0.1, 0.1), goalAt(0.15, 0.05), goalAt(0.05, 0.15)]

		const results = goals.map((goal) => updateIkGhost(world, ghost, source, goal))

		const calls = vi.mocked(solveIkModule.solveIk).mock.calls
		expect(calls).toHaveLength(goals.length)
		expect(calls.map((call) => call[2])).toEqual([[0.3], [0.3], [0.3]])
		expect(calls.map((call) => call[3])).toEqual([
			undefined,
			results[0]!.joints,
			results[1]!.joints,
		])
	})

	it('poses a descendant from the achieved end effector rather than from an unreachable goal', async () => {
		const ghost = createIkGhost()
		const source = sourceOf(swingDescriptors(), [0])

		const result = updateIkGhost(world, ghost, source, goalAt(UNREACHABLE_GOAL_M, 0))
		resolveOrphans(world.query(traits.Name), world.query(traits.Orphan))
		await worldMatricesSettled(world)

		const [angle] = result!.joints
		const expected = new Matrix4()
			.makeRotationZ(angle!)
			.multiply(new Matrix4().makeTranslation(ARM_LENGTH_MM / MM_PER_M, 0, 0))
			.multiply(new Matrix4().makeTranslation(0, CHILD_OFFSET_MM / MM_PER_M, 0))
		const child = twinNamed(world, ikGhostName(CHILD))!.get(traits.WorldMatrix)!
		expect(result!.reached).toBe(false)
		for (const [index, value] of child.elements.entries()) {
			expect(value).toBeCloseTo(expected.elements[index]!, POSITION_PRECISION)
		}
		expect(child.elements[12]).toBeLessThan(UNREACHABLE_GOAL_M / 2)
	})

	it('never writes traits.Color after spawn and leaves a collision paint in place', () => {
		const ghost = createIkGhost()
		const source = sourceOf(swingDescriptors(), [0])
		updateIkGhost(world, ghost, source, goalAt(0.1, 0.1))

		const colorWrites = vi.fn()
		const unsubscribe = world.onChange(traits.Color, colorWrites)
		const stash = createColorStash()
		const tip = twinNamed(world, ikGhostName(TERMINAL))!
		syncCollisionColors(new Set([tip]), stash)
		colorWrites.mockClear()

		updateIkGhost(world, ghost, source, goalAt(0.12, 0.08))
		updateIkGhost(world, ghost, source, goalAt(0.08, 0.12))
		unsubscribe()

		expect(colorWrites).not.toHaveBeenCalled()
		const red = new Color(COLLISION_COLOR)
		expect(tip.get(traits.Color)).toEqual({ r: red.r, g: red.g, b: red.b })
	})

	it('returns undefined without throwing or spawning when the arm has no joints', () => {
		const ghost = createIkGhost()
		const noJoints = swingDescriptors().filter((descriptor) => descriptor.kind !== 'joint')

		const result = updateIkGhost(world, ghost, sourceOf(noJoints, []), goalAt(0.1, 0.1))

		expect(result).toBeUndefined()
		expect(world.query(traits.Name)).toHaveLength(0)
		expect(ghost.ghosts.entities).toHaveLength(0)
	})

	it('returns undefined without throwing or spawning when a joint has a zero-length axis', () => {
		const ghost = createIkGhost()

		const result = updateIkGhost(
			world,
			ghost,
			sourceOf(zeroAxisDescriptors(), [0]),
			goalAt(0.1, 0.1)
		)

		expect(result).toBeUndefined()
		expect(ghost.ghosts.entities).toHaveLength(0)
	})

	it('builds a malformed chain once, not again on every drag frame', () => {
		const ghost = createIkGhost()
		const source = sourceOf(zeroAxisDescriptors(), [0])
		vi.mocked(solveIkModule.buildIkChain).mockClear()

		updateIkGhost(world, ghost, source, goalAt(0.1, 0.1))
		updateIkGhost(world, ghost, source, goalAt(0.12, 0.08))

		expect(solveIkModule.buildIkChain).toHaveBeenCalledTimes(1)
	})
})

describe('clearIkGhost', () => {
	let world: World

	beforeEach(() => {
		world = createWorld()
		vi.mocked(solveIkModule.solveIk).mockClear()
	})

	afterEach(() => world.destroy())

	it('destroys every twin and drops the fallback solution', () => {
		const ghost = createIkGhost()
		const source = sourceOf(swingDescriptors(), [0])
		updateIkGhost(world, ghost, source, goalAt(0.1, 0.1))
		const twins = [...ghost.ghosts.entities]
		expect(twins.length).toBeGreaterThan(0)

		clearIkGhost(ghost)
		updateIkGhost(world, ghost, source, goalAt(0.1, 0.1))

		expect(twins.some((entity) => entity.isAlive())).toBe(false)
		expect(ghost.lastResult).toBeDefined()
		const calls = vi.mocked(solveIkModule.solveIk).mock.calls
		expect(calls.at(-1)?.[3]).toBeUndefined()
	})
})

const swingPart = (): robotApi.FrameSystemConfig =>
	new robotApi.FrameSystemConfig({
		frame: new Transform({
			referenceFrame: ARM,
			poseInObserverFrame: new PoseInFrame({
				referenceFrame: 'world',
				pose: { x: 0, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 },
			}),
		}),
		kinematics: Struct.fromJson({
			name: ARM,
			links: [
				{ id: 'base', parent: 'world' },
				{ id: 'tip', parent: 'joint', translation: { x: ARM_LENGTH_MM, y: 0, z: 0 } },
			],
			joints: [{ id: 'joint', type: 'revolute', parent: 'base', axis: { X: 0, Y: 0, Z: 1 } }],
		} as never),
	})

/** A camera part mounted on the swing arm, 100 mm along +y of its tip. */
const cameraPart = (): robotApi.FrameSystemConfig =>
	new robotApi.FrameSystemConfig({
		frame: new Transform({
			referenceFrame: CAMERA,
			poseInObserverFrame: new PoseInFrame({
				referenceFrame: ARM,
				pose: { x: 0, y: CHILD_OFFSET_MM, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 },
			}),
		}),
	})

/** A gripper with one finger joint, mounted on the camera, so the arm sits two components up. */
const gripperPart = (): robotApi.FrameSystemConfig =>
	new robotApi.FrameSystemConfig({
		frame: new Transform({
			referenceFrame: GRIPPER,
			poseInObserverFrame: new PoseInFrame({
				referenceFrame: CAMERA,
				pose: { x: 0, y: 0, z: 0, oX: 0, oY: 0, oZ: 1, theta: 0 },
			}),
		}),
		kinematics: Struct.fromJson({
			name: GRIPPER,
			links: [
				{ id: 'base', parent: 'world' },
				{ id: 'tcp', parent: 'finger' },
			],
			joints: [{ id: 'finger', type: 'prismatic', parent: 'base', axis: { X: 1, Y: 0, Z: 0 } }],
		} as never),
	})

interface MountedIkGhost {
	ikGhost: IkGhostHandle
	world: World
	setPositions: (next: number[] | undefined) => void
	unmountHost: () => void
}

const mountIkGhost = (
	initialPositions: number[] | undefined,
	movedFrame: string = ARM
): MountedIkGhost => {
	let positions = initialPositions
	let ikGhost!: IkGhostHandle
	let world!: World
	const parts = [swingPart(), cameraPart(), gripperPart()]
	const frames = { current: [], parts } as unknown as FramesContext
	const target = document.createElement('div')
	document.body.append(target)

	const component = mount(IkGhostHost, {
		target,
		props: {
			frames,
			frameName: () => movedFrame,
			currentPositions: (arm: string) => (arm === ARM ? positions : undefined),
			onReady: (nextIkGhost: IkGhostHandle, nextWorld: World) => {
				ikGhost = nextIkGhost
				world = nextWorld
			},
		},
	})
	flushSync()

	let isMounted = true
	const unmountHost = () => {
		if (!isMounted) return
		isMounted = false
		unmount(component)
		target.remove()
	}

	return {
		ikGhost,
		world,
		setPositions: (next) => {
			positions = next
		},
		unmountHost,
	}
}

const ikTwins = (world: World) =>
	world.query(traits.Name).filter((entity) => entity.get(traits.Name)?.startsWith('ik-ghost:'))

describe('useIkGhost', () => {
	let mounted: MountedIkGhost

	afterEach(() => {
		mounted.unmountHost()
		mounted.world.destroy()
	})

	it('leaves no twin alive and no residual once the drag is released', () => {
		mounted = mountIkGhost([0])

		mounted.ikGhost.drag(goalAt(0.1, 0.1))
		mounted.ikGhost.drag(goalAt(0.15, 0.05))
		const residualWhileDragging = mounted.ikGhost.residual
		mounted.ikGhost.release()

		expect(residualWhileDragging?.translationMm).toBeGreaterThan(0)
		expect(ikTwins(mounted.world)).toHaveLength(0)
		expect(mounted.ikGhost.residual).toBeUndefined()
		expect(mounted.ikGhost.isReached).toBeUndefined()
	})

	it('draws twins while the drag is live', () => {
		mounted = mountIkGhost([0])

		mounted.ikGhost.drag(goalAt(0.1, 0.1))

		expect(ikTwins(mounted.world).map((entity) => entity.get(traits.Name))).toContain(
			ikGhostName(TERMINAL)
		)
	})

	it('clears the twins when the host unmounts mid-drag', () => {
		mounted = mountIkGhost([0])
		mounted.ikGhost.drag(goalAt(0.1, 0.1))
		expect(ikTwins(mounted.world).length).toBeGreaterThan(0)

		mounted.unmountHost()

		expect(ikTwins(mounted.world)).toHaveLength(0)
	})

	it('spawns nothing and does not throw when the arm has no current positions', () => {
		mounted = mountIkGhost(undefined)

		expect(() => mounted.ikGhost.drag(goalAt(0.1, 0.1))).not.toThrow()

		expect(ikTwins(mounted.world)).toHaveLength(0)
		expect(mounted.ikGhost.residual).toBeUndefined()
	})

	it('solves for a camera the arm carries, reaching a goal only the camera offset can reach', () => {
		mounted = mountIkGhost([0], CAMERA)

		mounted.ikGhost.drag(
			new Matrix4().makeRotationZ(QUARTER_TURN_RAD).setPosition(...CAMERA_AT_QUARTER_TURN_M, 0)
		)

		expect(
			mounted.ikGhost.isReached,
			'the tip sits on the joint axis, so only a chain ending at the camera reaches 0.1 m off it'
		).toBe(true)
	})

	it('solves the arm for a gripper on the camera, skipping the gripper joints no arm reports', () => {
		mounted = mountIkGhost([0], GRIPPER)

		mounted.ikGhost.drag(
			new Matrix4().makeRotationZ(QUARTER_TURN_RAD).setPosition(...CAMERA_AT_QUARTER_TURN_M, 0)
		)

		expect(
			mounted.ikGhost.isReached,
			'the gripper end sits on the camera, so the camera goal is reachable through the arm'
		).toBe(true)
	})

	it('clears the twins when the positions go missing mid-drag', () => {
		mounted = mountIkGhost([0])
		mounted.ikGhost.drag(goalAt(0.1, 0.1))

		mounted.setPositions(undefined)
		mounted.ikGhost.drag(goalAt(0.12, 0.1))

		expect(ikTwins(mounted.world)).toHaveLength(0)
	})
})

describe('a shown static link twin', () => {
	let mounted: MountedIkGhost

	beforeEach(() => {
		tipModel.current = new Group()
		mounted = mountIkGhost([0])
	})

	afterEach(() => {
		mounted.unmountHost()
		mounted.world.destroy()
	})

	it('gets its 3D model when it is an IK twin', () => {
		mounted.ikGhost.drag(goalAt(0.1, 0.1))
		flushSync()

		const twin = twinNamed(mounted.world, ikGhostName(TERMINAL))!
		expect(twin.get(traits.Model)).toBe(tipModel.current)
	})

	it('gets its 3D model when it is a plan-preview twin', () => {
		const descriptors = swingDescriptors()
		const ghosts = createPreviewGhosts()

		spawnPreviewGhosts(mounted.world, descriptors, [{ [ARM]: [0] }, { [ARM]: [0.5] }], ghosts)
		flushSync()

		const twin = twinNamed(mounted.world, previewName(TERMINAL))!
		expect(twin.get(traits.Model)).toBe(tipModel.current)
	})
})

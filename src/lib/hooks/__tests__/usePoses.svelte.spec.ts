import type { Entity, World } from 'koota'

import { render } from '@testing-library/svelte'
import { commonApi, robotApi } from '@viamrobotics/sdk'
import { tick } from 'svelte'
import { Matrix4, Quaternion, Vector3 } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { FramesContext } from '#lib/hooks/useFrames.svelte.js'

import { traits, useWorld } from '#lib/ecs/index.js'
import { useFrames } from '#lib/hooks/useFrames.svelte.js'

import type { ComponentReading } from '../useComponentInputs.svelte'

import { frameSystemGoldenCases } from '../../motion/__tests__/__fixtures__/frameSystemGolden'
import PosesHost from './__fixtures__/PosesHost.svelte'

interface FakePoseQuery {
	readonly pair: string
	readonly enabled: boolean
}

const machine = vi.hoisted(() => ({
	readings: new Map<string, unknown>(),
	poses: new Map<string, unknown>(),
	queries: [] as FakePoseQuery[],
}))

vi.mock('@viamrobotics/svelte-sdk', async () => {
	const { MachineConnectionEvent } = await import('@viamrobotics/sdk')
	return {
		useRobotClient: () => ({ current: {} }),
		useConnectionStatus: () => ({ current: MachineConnectionEvent.CONNECTED }),
		createRobotQuery: (
			_client: unknown,
			_method: string,
			args: () => [string, string, unknown[]],
			options: () => { enabled: boolean }
		) => {
			const query = {
				get pair() {
					const [name, parent] = args()
					return `${name} in ${parent}`
				},
				get enabled() {
					return options().enabled
				},
				get data() {
					const pose = machine.poses.get(query.pair)
					return query.enabled && pose ? { pose } : undefined
				},
				error: null,
				isFetching: false,
				dataUpdatedAt: 0,
				refetch: async () => undefined,
			}
			machine.queries.push(query)
			return query
		},
	}
})

vi.mock('#lib/hooks/useComponentInputs.svelte.js', () => ({
	useComponentInputs: () => ({ readings: machine.readings }),
}))

vi.mock('#lib/hooks/resources/useResourceHealth.svelte.js', () => ({
	useResourceHealth: () => ({ unhealthy: [] }),
}))

vi.mock('#lib/hooks/useSettings.svelte.js', async (importOriginal) => ({
	...(await importOriginal<typeof import('#lib/hooks/useSettings.svelte.js')>()),
	useSettings: () => ({ current: { refreshRates: { poses: 1000 } } }),
}))

const MM_PER_M = 1000

const xArmScene = frameSystemGoldenCases.find((goldenCase) =>
	goldenCase.name.startsWith('an xArm6 on a table')
)!
const probe = xArmScene.probes[2]

interface GoldenPose {
	point: { x: number; y: number; z: number }
	quaternion: { w: number; x: number; y: number; z: number }
}

const matrixOf = ({ point, quaternion }: GoldenPose) =>
	new Matrix4().compose(
		new Vector3(point.x, point.y, point.z).divideScalar(MM_PER_M),
		new Quaternion(quaternion.x, quaternion.y, quaternion.z, quaternion.w),
		new Vector3(1, 1, 1)
	)

/** RDK's pose of `name` in `parent` at the probe, from the world poses it reported. */
const goldenRelative = (name: string, parent: string) =>
	matrixOf(probe.frames[parent]).invert().multiply(matrixOf(probe.frames[name]))

const translationMm = (matrix: Matrix4) => {
	const [x, y, z] = new Vector3().setFromMatrixPosition(matrix).multiplyScalar(MM_PER_M).toArray()
	return { x, y, z }
}

const closeTo = ({ x, y, z }: { x: number; y: number; z: number }) => ({
	x: expect.closeTo(x, 6),
	y: expect.closeTo(y, 6),
	z: expect.closeTo(z, 6),
})

const armReading = (): ComponentReading => ({
	kind: 'arm',
	values: probe.inputs.arm.map((radians) => (radians * 180) / Math.PI),
	error: null,
	isFetching: false,
	dataUpdatedAt: 1,
	refetch: async () => undefined,
})

const mountPoses = (): World => {
	let world!: World
	render(PosesHost, { onReady: (ready: World) => (world = ready) })
	return world
}

const spawnFrame = (world: World, name: string, parent: string): Entity =>
	world.spawn(traits.Name(name), traits.FramesAPI, traits.Orphan(parent))

const liveMatrixOf = async (entity: Entity): Promise<Matrix4> => {
	await vi.waitFor(() => expect(entity.has(traits.LiveMatrix)).toBe(true))
	return entity.get(traits.LiveMatrix)!
}

const queryFor = (pair: string) => machine.queries.findLast((query) => query.pair === pair)

beforeEach(() => {
	machine.readings.clear()
	machine.poses.clear()
	machine.queries.length = 0

	const parts = xArmScene.parts.map((part) => robotApi.FrameSystemConfig.fromJson(part as never))
	vi.mocked(useFrames).mockImplementation(
		() =>
			({
				current: [],
				parts,
				kinematicsComponents: new Set(['arm', 'gripper']),
				folder: useWorld().spawn(),
			}) satisfies FramesContext
	)
})

describe('providePoses', () => {
	it("poses an arm link from the arm's joint positions where RDK does", async () => {
		machine.readings.set('arm', armReading())
		const world = mountPoses()

		const link = spawnFrame(world, 'arm:upper_arm', 'arm:base_top')

		expect(translationMm(await liveMatrixOf(link))).toEqual(
			closeTo(translationMm(goldenRelative('arm:upper_arm', 'arm:base_top')))
		)
	})

	it('does not poll getPose for a link the arm readings explain', async () => {
		machine.readings.set('arm', armReading())
		const world = mountPoses()

		await liveMatrixOf(spawnFrame(world, 'arm:upper_arm', 'arm:base_top'))

		expect(queryFor('arm:upper_arm in arm:base_top')?.enabled).toBe(false)
	})

	it('poses a component mount from the config, with no readings and no getPose', async () => {
		const world = mountPoses()

		const mount = spawnFrame(world, 'arm', 'table')

		expect(translationMm(await liveMatrixOf(mount))).toEqual(
			closeTo(translationMm(goldenRelative('arm_origin', 'table')))
		)
		expect(queryFor('arm_origin in table')?.enabled).toBe(false)
	})

	it('polls getPose for a frame moved by a component with no readable inputs', async () => {
		machine.poses.set(
			'gripper:left_finger in gripper:base',
			new commonApi.Pose({ x: 12, y: -4, z: 30, oZ: 1 })
		)
		const world = mountPoses()

		const finger = spawnFrame(world, 'gripper:left_finger', 'gripper:base')

		expect(translationMm(await liveMatrixOf(finger))).toEqual(closeTo({ x: 12, y: -4, z: 30 }))
	})

	it('reads no disposed frame state when every frame leaves at once, as on a machine switch', async () => {
		machine.readings.set('arm', armReading())
		const world = mountPoses()
		const frames = [
			spawnFrame(world, 'arm:upper_arm', 'arm:base_top'),
			spawnFrame(world, 'arm', 'table'),
		]
		for (const frame of frames) await liveMatrixOf(frame)
		const warn = vi.spyOn(console, 'warn')

		for (const frame of frames) frame.destroy()
		await tick()
		await tick()

		const inertReads = warn.mock.calls.filter(([message]) =>
			String(message).includes('derived_inert')
		)
		expect(inertReads, 'derived_inert warnings after the frames left').toEqual([])
	})
})

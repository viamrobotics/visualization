import { dataApi, type DataClient } from '@viamrobotics/sdk'
import { describe, expect, it, vi } from 'vitest'

import type { MotionPlanReplayerContext } from '../useMotionPlanReplayer.svelte'

import { importCapturedPlans } from '../import-from-data/import-captured-plans'

const VALID_PLAN =
	JSON.stringify({
		frame_system: {
			frames: {
				'left-arm:waist': {
					frame_type: 'named',
					frame: {
						inner_frame: { frame_type: 'rotational', frame: { axis: { X: 0, Y: 0, Z: 1 } } },
					},
				},
			},
			parents: { 'left-arm:waist': 'world' },
		},
		goals: [],
		start_state: {},
	}) + JSON.stringify({ trajectory: [{ 'left-arm': [0.5] }] })

const capturedPlan = (binaryDataId: string) => ({
	binaryDataId,
	fileName: `${binaryDataId}.json`,
	timeReceived: undefined,
})

const encoder = new TextEncoder()

const fakeClientFailingOn = (failingIds: string[]) => ({
	binaryDataByIds: vi.fn<DataClient['binaryDataByIds']>(async (ids) => {
		const [id] = ids as string[]
		if (id && failingIds.includes(id)) throw new Error('network down')
		return [new dataApi.BinaryData({ binary: encoder.encode(VALID_PLAN) })]
	}),
})

describe('importCapturedPlans', () => {
	it('still imports the rest when one download fails', async () => {
		const addPlan = vi.fn<MotionPlanReplayerContext['addPlan']>()

		const failures = await importCapturedPlans({
			dataClient: fakeClientFailingOn(['id-2']),
			plans: [capturedPlan('id-1'), capturedPlan('id-2'), capturedPlan('id-3')],
			resolvePlanSnapshots: undefined,
			addPlan,
		})

		expect(addPlan.mock.calls.map(([name]) => name)).toEqual(['id-1.json', 'id-3.json'])
		expect(failures).toEqual(['"id-2.json" failed to download.'])
	})

	it('adds each plan with its binary data ID and without selecting it', async () => {
		const addPlan = vi.fn<MotionPlanReplayerContext['addPlan']>()

		await importCapturedPlans({
			dataClient: fakeClientFailingOn([]),
			plans: [capturedPlan('id-1')],
			resolvePlanSnapshots: undefined,
			addPlan,
		})

		expect(
			addPlan.mock.calls[0]?.[3],
			'the dialog marks rows loaded by ID, and a selected plan would load each in turn'
		).toEqual({ binaryDataId: 'id-1', select: false })
	})

	it('reports a plan that does not parse', async () => {
		const addPlan = vi.fn<MotionPlanReplayerContext['addPlan']>()
		const client = {
			binaryDataByIds: vi.fn<DataClient['binaryDataByIds']>(async () => [
				new dataApi.BinaryData({ binary: encoder.encode('not json') }),
			]),
		}

		const failures = await importCapturedPlans({
			dataClient: client,
			plans: [capturedPlan('id-1')],
			resolvePlanSnapshots: undefined,
			addPlan,
		})

		expect(addPlan).not.toHaveBeenCalled()
		expect(failures).toHaveLength(1)
		expect(failures[0]).toContain('id-1.json')
	})
})

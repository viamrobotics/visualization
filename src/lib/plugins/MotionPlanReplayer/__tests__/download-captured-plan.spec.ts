import { dataApi, type DataClient } from '@viamrobotics/sdk'
import { describe, expect, it, vi } from 'vitest'

import { downloadCapturedPlan } from '../captured-plans/download-captured-plan'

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

const CAPTURED_PLAN = { binaryDataId: 'id-1', fileName: 'id-1.json', timeReceived: undefined }

function buildClientReturning(content: string): Pick<DataClient, 'binaryDataByIds'> {
	return {
		binaryDataByIds: vi.fn<DataClient['binaryDataByIds']>(async () => [
			new dataApi.BinaryData({ binary: new TextEncoder().encode(content) }),
		]),
	}
}

describe('downloadCapturedPlan', () => {
	it('returns the parsed plan under its file name', async () => {
		const result = await downloadCapturedPlan({
			dataClient: buildClientReturning(VALID_PLAN),
			plan: CAPTURED_PLAN,
			resolvePlanSnapshots: undefined,
		})

		expect(result.success && [result.name, result.snapshots.length]).toEqual(['id-1.json', 1])
	})

	it('reports a download that fails', async () => {
		const dataClient = {
			binaryDataByIds: vi.fn<DataClient['binaryDataByIds']>(async () => {
				throw new Error('network down')
			}),
		}

		const result = await downloadCapturedPlan({
			dataClient,
			plan: CAPTURED_PLAN,
			resolvePlanSnapshots: undefined,
		})

		expect(result).toEqual({ success: false, message: '"id-1.json" failed to download.' })
	})

	it('reports a plan that does not parse, naming the file', async () => {
		const result = await downloadCapturedPlan({
			dataClient: buildClientReturning('not json'),
			plan: CAPTURED_PLAN,
			resolvePlanSnapshots: undefined,
		})

		expect(!result.success && result.message).toContain('id-1.json')
	})
})

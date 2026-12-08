import { Timestamp } from '@bufbuild/protobuf'
import { dataApi, type DataClient } from '@viamrobotics/sdk'
import { describe, expect, it, vi } from 'vitest'

import { CAPTURED_PLAN_PAGE_SIZE, listCapturedPlans } from '../import-from-data/list-captured-plans'

;

const binaryData = (binaryDataId: string, fileName: string) =>
	new dataApi.BinaryData({
		metadata: new dataApi.BinaryMetadata({
			binaryDataId,
			fileName,
			timeReceived: Timestamp.fromDate(new Date('2026-01-01T00:00:00Z')),
		}),
	})

const fakeClient = (data: dataApi.BinaryData[], last = 'next-cursor') => {
	type BinaryDataByFilter = DataClient['binaryDataByFilter'];
	const binaryDataByFilter = vi.fn<BinaryDataByFilter>(async () => ({
		data,
		count: BigInt(data.length),
		last,
	}))
	return { binaryDataByFilter }
}

describe('listCapturedPlans', () => {
	it('filters on the part and both plan tags, newest first, without contents', async () => {
		const client = fakeClient([])

		await listCapturedPlans(client, 'part-1', undefined)

		const [filter, , order, last, includeBinary] = client.binaryDataByFilter.mock.calls[0]!
		expect(filter?.partId, 'another part would list its plans').toBe('part-1')
		expect(filter?.tagsFilter?.type).toBe(dataApi.TagsFilterType.MATCH_BY_OR)
		expect(filter?.tagsFilter?.tags, 'failed plans would be hidden').toEqual([
			'motion-plan',
			'motion-plan-err',
		])
		expect(order).toBe(dataApi.Order.DESCENDING)
		expect(last).toBeUndefined()
		expect(includeBinary).toBe(false)
	})

	it('names each plan by the base name of its synced path', async () => {
		const client = fakeClient([binaryData('id-1', '/root/plans/tag=motion-plan/plan-a.json')])

		const page = await listCapturedPlans(client, 'part-1', undefined)

		expect(page.plans.map((plan) => plan.fileName)).toEqual(['plan-a.json'])
	})

	it('ends paging on a short page, even when the server still returns a cursor', async () => {
		const client = fakeClient([binaryData('id-1', 'a.json')])

		const page = await listCapturedPlans(client, 'part-1', undefined)

		expect(page.last).toBeUndefined()
	})

	it('hands back the cursor after a full page', async () => {
		const fullPage = Array.from({ length: CAPTURED_PLAN_PAGE_SIZE }, (_, index) =>
			binaryData(`id-${index}`, `${index}.json`)
		)
		const client = fakeClient(fullPage, 'cursor-2')

		const page = await listCapturedPlans(client, 'part-1', 'cursor-1')

		expect(client.binaryDataByFilter.mock.calls[0]?.[3]).toBe('cursor-1')
		expect(page.last).toBe('cursor-2')
	})
})

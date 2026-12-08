import type { DataClient } from '@viamrobotics/sdk'

import type { MotionPlanReplayerContext } from '../useMotionPlanReplayer.svelte'
import type { CapturedPlan } from './list-captured-plans'

import { planDropper, type ResolvePlanSnapshots } from '../plan-dropper'

/** Matches the import cap the app had before the replayer owned this flow. */
export const MAX_PLANS_PER_IMPORT = 5

interface ImportCapturedPlansOptions {
	dataClient: Pick<DataClient, 'binaryDataByIds'>
	plans: CapturedPlan[]
	resolvePlanSnapshots: ResolvePlanSnapshots | undefined
	addPlan: MotionPlanReplayerContext['addPlan']
}

/**
 * Downloads, parses, and adds each plan without selecting it. One file failing never stops the
 * rest. Fetched by ID rather than through the signed URL, which a localhost or Electron origin
 * cannot read across CORS.
 *
 * @returns One message per plan that did not load.
 */
export const importCapturedPlans = async ({
	dataClient,
	plans,
	resolvePlanSnapshots,
	addPlan,
}: ImportCapturedPlansOptions): Promise<string[]> => {
	const decoder = new TextDecoder()

	const loadOne = async (plan: CapturedPlan) => {
		const [data] = await dataClient.binaryDataByIds([plan.binaryDataId], true)
		if (!data) throw new Error(`"${plan.fileName}" was not found.`)
		return planDropper({
			name: plan.fileName,
			content: decoder.decode(data.binary),
			resolvePlanSnapshots,
		})
	}

	const results = await Promise.allSettled(plans.map((plan) => loadOne(plan)))

	const failures: string[] = []
	for (const [index, result] of results.entries()) {
		const plan = plans[index]
		if (!plan) continue

		if (result.status === 'rejected') {
			console.warn('[MotionPlanReplayer] captured plan download failed:', result.reason)
			failures.push(`"${plan.fileName}" failed to download.`)
			continue
		}
		if (!result.value.success) {
			failures.push(result.value.error.message)
			continue
		}

		const { name, content, snapshots } = result.value
		addPlan(name, content, snapshots, { binaryDataId: plan.binaryDataId, select: false })
	}
	return failures
}

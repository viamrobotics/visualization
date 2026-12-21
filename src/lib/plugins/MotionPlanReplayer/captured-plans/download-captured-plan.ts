import type { DataClient } from '@viamrobotics/sdk'

import type { Snapshot } from '#lib/buf/draw/v1/snapshot_pb.js'

import type { CapturedPlan } from './list-captured-plans'

import { planDropper, type ResolvePlanSnapshots } from '../plan-dropper'

interface DownloadCapturedPlanOptions {
	dataClient: Pick<DataClient, 'binaryDataByIds'>
	plan: CapturedPlan
	resolvePlanSnapshots: ResolvePlanSnapshots | undefined
}

export type DownloadedPlan =
	| { success: true; name: string; content: string; snapshots: Snapshot[] }
	| { success: false; message: string }

/**
 * Downloads one captured plan and parses it. Fetched by ID rather than through the signed URL,
 * which a localhost or Electron origin cannot read across CORS.
 */
export async function downloadCapturedPlan({
	dataClient,
	plan,
	resolvePlanSnapshots,
}: DownloadCapturedPlanOptions): Promise<DownloadedPlan> {
	let binary: Uint8Array
	try {
		const [data] = await dataClient.binaryDataByIds([plan.binaryDataId], true)
		if (!data) return { success: false, message: `"${plan.fileName}" was not found.` }
		binary = data.binary
	} catch (error) {
		console.warn('[MotionPlanReplayer] captured plan download failed:', error)
		return { success: false, message: `"${plan.fileName}" failed to download.` }
	}

	const result = await planDropper({
		name: plan.fileName,
		content: new TextDecoder().decode(binary),
		resolvePlanSnapshots,
	})
	if (!result.success) return { success: false, message: result.error.message }

	return {
		success: true,
		name: result.name,
		content: result.content,
		snapshots: result.snapshots,
	}
}

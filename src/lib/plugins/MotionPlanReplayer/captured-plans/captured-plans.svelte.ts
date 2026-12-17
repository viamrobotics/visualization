import type { DataClient } from '@viamrobotics/sdk'

import { type CapturedPlan, listCapturedPlans } from './list-captured-plans'

export interface CapturedPlans {
	readonly plans: CapturedPlan[]
	readonly isLoading: boolean
	readonly error: string | undefined
	readonly hasMore: boolean
	/** Drops every loaded page and fetches the first again. */
	reload: () => void
	loadMore: () => void
}

/**
 * The captured plan list behind "Load more". `createDataQuery` has no infinite mode, so this pages
 * the data client directly.
 */
export const createCapturedPlans = (
	dataClient: () => DataClient | undefined,
	partId: () => string
): CapturedPlans => {
	let plans = $state.raw<CapturedPlan[]>([])
	let isLoading = $state(false)
	let errorMessage = $state<string>()
	let cursor = $state<string>()
	// A reload while a page is in flight must not have that stale page appended to its results.
	let requestCount = 0

	const loadPage = async (isReload: boolean) => {
		const client = dataClient()
		if (!client) {
			errorMessage = 'Not connected to Viam app.'
			return
		}

		const request = ++requestCount
		isLoading = true
		errorMessage = undefined
		try {
			const page = await listCapturedPlans(client, partId(), isReload ? undefined : cursor)
			if (request !== requestCount) return
			plans = isReload ? page.plans : [...plans, ...page.plans]
			cursor = page.last
		} catch (error) {
			if (request !== requestCount) return
			errorMessage = error instanceof Error ? error.message : String(error)
		} finally {
			if (request === requestCount) isLoading = false
		}
	}

	return {
		get plans() {
			return plans
		},
		get isLoading() {
			return isLoading
		},
		get error() {
			return errorMessage
		},
		get hasMore() {
			return cursor !== undefined
		},
		reload: () => void loadPage(true),
		loadMore: () => void loadPage(false),
	}
}

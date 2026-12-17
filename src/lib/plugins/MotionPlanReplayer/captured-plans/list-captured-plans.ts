import { dataApi, type DataClient } from '@viamrobotics/sdk'

/**
 * builtin motion writes each plan to `plan_file_path` under `tag=motion-plan/`, or
 * `tag=motion-plan-err/` when planning failed, and data sync turns those directories into
 * tags. An error plan still holds its request, so both are listed.
 */
const CAPTURED_PLAN_TAGS = ['motion-plan', 'motion-plan-err']

export const CAPTURED_PLAN_PAGE_SIZE = 50

export interface CapturedPlan {
	binaryDataId: string
	/** The synced file's base name, which is also the name the plan loads under. */
	fileName: string
	timeReceived: Date | undefined
}

export interface CapturedPlanPage {
	plans: CapturedPlan[]
	/** Cursor for the next page. Undefined when this page was the last. */
	last: string | undefined
}

const baseName = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** Lists one page of the plans captured on a part, newest first, without their contents. */
export const listCapturedPlans = async (
	dataClient: Pick<DataClient, 'binaryDataByFilter'>,
	partId: string,
	last: string | undefined
): Promise<CapturedPlanPage> => {
	const filter = new dataApi.Filter({
		partId,
		tagsFilter: new dataApi.TagsFilter({
			type: dataApi.TagsFilterType.MATCH_BY_OR,
			tags: CAPTURED_PLAN_TAGS,
		}),
	})

	const page = await dataClient.binaryDataByFilter(
		filter,
		CAPTURED_PLAN_PAGE_SIZE,
		dataApi.Order.DESCENDING,
		last,
		false
	)

	const plans = page.data.map(({ metadata }) => ({
		binaryDataId: metadata?.binaryDataId ?? '',
		fileName: baseName(metadata?.fileName ?? ''),
		timeReceived: metadata?.timeReceived?.toDate(),
	}))

	const isLastPage = plans.length < CAPTURED_PLAN_PAGE_SIZE || page.last === ''
	return { plans, last: isLastPage ? undefined : page.last }
}

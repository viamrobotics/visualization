import { ArmClient, GantryClient } from '@viamrobotics/sdk'
import {
	createResourceClient,
	createResourceQuery,
	useResourceStatuses,
} from '@viamrobotics/svelte-sdk'
import { getContext, setContext } from 'svelte'

import type { InputComponentKind } from './livePoses/componentInputsFromReading'

import { usePoseRefetchOptions } from './usePoseRefetchOptions.svelte'

/** One component's latest input read. */
export interface ComponentReading {
	kind: InputComponentKind
	/** As the component reports them: degrees or mm per arm joint, mm per gantry axis. */
	values: number[] | undefined
	error: Error | null
	isFetching: boolean
	dataUpdatedAt: number
	refetch: () => Promise<unknown>
}

interface Context {
	/** Every arm and gantry on the part, by name. */
	readonly readings: ReadonlyMap<string, ComponentReading>
}

const key = Symbol('component-inputs-context')

const namesOf = (statuses: { name?: { name: string } }[]) =>
	statuses.map((status) => status.name?.name).filter((name): name is string => name !== undefined)

/**
 * Reads every arm's joint positions and every gantry's position at the **Poses** refresh rate.
 * Live frames are posed from these, and the arm UI reads its joint positions here too, so each
 * component is read once per tick.
 */
export const provideComponentInputs = (partID: () => string) => {
	const refetchOptions = usePoseRefetchOptions(partID)
	const options = () => refetchOptions.options

	const arms = useResourceStatuses(partID, 'arm')
	const gantries = useResourceStatuses(partID, 'gantry')

	const armQueries = $derived(
		namesOf(arms.current).map((name) => {
			const client = createResourceClient(ArmClient, partID, () => name)
			return [name, createResourceQuery(client, 'getJointPositions', options)] as const
		})
	)

	const gantryQueries = $derived(
		namesOf(gantries.current).map((name) => {
			const client = createResourceClient(GantryClient, partID, () => name)
			return [name, createResourceQuery(client, 'getPosition', options)] as const
		})
	)

	const readings = $derived(
		new Map<string, ComponentReading>([
			...armQueries.map(
				([name, query]) =>
					[
						name,
						{
							kind: 'arm' as const,
							values: query.data?.values,
							error: query.error,
							isFetching: query.isFetching,
							dataUpdatedAt: query.dataUpdatedAt,
							refetch: query.refetch,
						},
					] as const
			),
			...gantryQueries.map(
				([name, query]) =>
					[
						name,
						{
							kind: 'gantry' as const,
							values: query.data,
							error: query.error,
							isFetching: query.isFetching,
							dataUpdatedAt: query.dataUpdatedAt,
							refetch: query.refetch,
						},
					] as const
			),
		])
	)

	setContext<Context>(key, {
		get readings() {
			return readings
		},
	})
}

export const useComponentInputs = (): Context => getContext<Context>(key)

import { ArmClient } from '@viamrobotics/sdk'
import { createResourceClient, useResourceStatuses } from '@viamrobotics/svelte-sdk'
import { getContext, setContext } from 'svelte'

import { useComponentInputs } from './useComponentInputs.svelte'

const key = Symbol('arm-client-context')

interface Context {
	names: string[]
	/**
	Each arm's joint positions as it reports them, read at the **Poses** refresh rate.
	*/
	currentPositions: Record<string, number[] | undefined>
	/**
	Halts the named arm, which also fails any motion request currently driving it.
	*/
	stop: (name: string) => Promise<void>
}

export const provideArmClient = (partID: () => string) => {
	const arms = useResourceStatuses(partID, 'arm')
	const componentInputs = useComponentInputs()

	const names = $derived(
		arms.current.map((arm) => arm.name?.name).filter((name): name is string => name !== undefined)
	)

	const clients = $derived(names.map((name) => createResourceClient(ArmClient, partID, () => name)))

	// The scene poses arms from these same reads, so the readout and the drawn arm always agree.
	const currentPositions = $derived(
		Object.fromEntries(names.map((name) => [name, componentInputs.readings.get(name)?.values]))
	)

	setContext<Context>(key, {
		get names() {
			return names
		},
		get currentPositions() {
			return currentPositions
		},
		async stop(name) {
			const client = clients.find((candidate) => candidate.name === name)?.current
			if (!client) {
				throw new Error(`No client for arm "${name}".`)
			}
			await client.stop()
		},
	})
}

export const useArmClient = (): Context => {
	return getContext<Context>(key)
}

import type { JsonValue, Struct } from '@viamrobotics/sdk'

import { vi } from 'vitest'

interface PropertyChangeResult {
	path: string
	success: boolean
	error: string
}

/**
 * Stands in for the app client behind `@viamrobotics/svelte-sdk`'s query and mutation
 * hooks. The part query is reactive, so a test can move the server copy mid-edit.
 */
class AppClientFake {
	hasClient = $state(true)
	serverConfig = $state.raw<Struct | undefined>()
	/** What the next `getRobotPart` refetch reads back, standing in for the server's write. */
	configAfterWrite: Struct | undefined
	/** Makes the next refetch fail the way TanStack does, resolving with stale data. */
	refetchError: Error | undefined

	readonly setConfigProperty =
		vi.fn<
			(
				partID: string,
				changes: { path: string; value: JsonValue }[]
			) => Promise<PropertyChangeResult[]>
		>()
	readonly updateRobotPart =
		vi.fn<(partID: string, name: string, config: Struct) => Promise<void>>()

	readonly partQuery = {
		error: undefined,
		isFetching: false,
		get data() {
			return { part: { name: 'part', robotConfig: fake.serverConfig } }
		},
		refetch: async () => {
			if (fake.refetchError !== undefined) {
				return { data: fake.partQuery.data, error: fake.refetchError }
			}
			if (fake.configAfterWrite !== undefined) {
				fake.serverConfig = fake.configAfterWrite
			}
			return { data: fake.partQuery.data, error: undefined }
		},
	}

	reset(serverConfig?: Struct) {
		this.hasClient = true
		this.serverConfig = serverConfig
		this.configAfterWrite = undefined
		this.refetchError = undefined
		this.setConfigProperty.mockReset()
		this.updateRobotPart.mockReset()
	}
}

const fake = new AppClientFake()

export const appClientFake = fake

/** The module `vi.mock('@viamrobotics/svelte-sdk')` returns, routed to `appClientFake`. */
export const svelteSdkFake = {
	useViamClient: () => (fake.hasClient ? {} : undefined),
	createAppQuery: (method: string) =>
		method === 'getRobotPart'
			? fake.partQuery
			: { data: undefined, error: undefined, isFetching: false },
	createAppMutation: (method: 'setConfigProperty' | 'updateRobotPart') => ({
		mutateAsync: (request: unknown[]) =>
			(fake[method] as (...args: unknown[]) => Promise<unknown>)(...request),
	}),
}

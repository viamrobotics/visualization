import { MachineConnectionEvent } from '@viamrobotics/sdk'

interface FakeResource {
	name: string
	subtype: string
	type?: string
	/** The GLB buffers its `get3DModels` answers with, keyed by link id. */
	models?: Record<string, { mesh: Uint8Array }>
}

/** Stands in for a machine whose components serve 3D models. Reactive, so a test can move it. */
class ModelMachineFake {
	connection = $state(MachineConnectionEvent.CONNECTED)
	resources = $state.raw<FakeResource[]>([])
	/** The client class each resource was queried through, by resource name. */
	readonly clients = new Map<string, unknown>()

	reset(resources: FakeResource[]) {
		this.connection = MachineConnectionEvent.CONNECTED
		this.resources = resources
		this.clients.clear()
	}

	/** Drops the connection the way the SDK reports it, with an empty resource list. */
	disconnect() {
		this.connection = MachineConnectionEvent.DISCONNECTED
		this.resources = []
	}
}

export const modelMachineFake = new ModelMachineFake()

/** The module `vi.mock('@viamrobotics/svelte-sdk')` returns, routed to `modelMachineFake`. */
export const modelSvelteSdkFake = {
	useConnectionStatus: () => ({
		get current() {
			return modelMachineFake.connection
		},
	}),
	// Filters by subtype alone, as the SDK does, so a service comes back beside a component.
	useResourceStatuses: (_partID: () => string, subtype: string) => ({
		get current() {
			return modelMachineFake.resources
				.filter((resource) => resource.subtype === subtype)
				.map(({ name, type = 'component' }) => ({ name: { name, type, subtype } }))
		},
	}),
	createResourceClient: (client: unknown, _partID: () => string, name: () => string) => {
		modelMachineFake.clients.set(name(), client)
		return {
			get current() {
				return { name: name() }
			},
		}
	},
	createResourceQuery: (
		client: { current: { name: string } },
		_method: string,
		options: () => { enabled: boolean }
	) => ({
		get data() {
			if (!options().enabled) return
			return modelMachineFake.resources.find(({ name }) => name === client.current.name)?.models
		},
	}),
}

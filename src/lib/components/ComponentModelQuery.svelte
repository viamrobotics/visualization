<script lang="ts">
	import type { ArmClient, GenericComponentClient, GripperClient } from '@viamrobotics/sdk'

	import { createResourceClient, createResourceQuery } from '@viamrobotics/svelte-sdk'
	import { untrack } from 'svelte'

	import { use3DModels } from '#lib/hooks/use3DModels.svelte.js'
	import { STATIC_RESOURCE_QUERY_OPTIONS } from '#lib/staticResourceQuery.js'

	interface Props {
		partID: string
		/** The component whose 3D models this fetches. */
		name: string
		/** The SDK client class for the component's API. Read once, so a new class needs a remount. */
		client: typeof ArmClient | typeof GripperClient | typeof GenericComponentClient
	}

	let { partID, name, client }: Props = $props()

	const models = use3DModels()

	// The SDK takes the class, not a getter. `ComponentModel` remounts this on a new `client`.
	const resourceClient = createResourceClient<ArmClient | GripperClient | GenericComponentClient>(
		untrack(() => client),
		() => partID,
		() => name
	)

	const query = createResourceQuery(resourceClient, 'get3DModels', () => ({
		...STATIC_RESOURCE_QUERY_OPTIONS,
		enabled: models.shouldRender,
	}))

	// Parsed models are owned by the provider, not mirrored from this query. A
	// component's models outlive it so a disconnect cannot wipe them.
	$effect(() => {
		if (query.data) {
			models.parseComponent(name, query.data)
		}
	})
</script>

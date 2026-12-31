<script lang="ts">
	import type { ArmClient, GenericComponentClient, GripperClient } from '@viamrobotics/sdk'

	import ComponentModelQuery from './ComponentModelQuery.svelte'

	interface Props {
		partID: string
		/** The component whose 3D models this fetches. */
		name: string
		/** The SDK client class for the component's API. */
		client: typeof ArmClient | typeof GripperClient | typeof GenericComponentClient
	}

	let { partID, name, client }: Props = $props()
</script>

{#key client}
	<ComponentModelQuery
		{partID}
		{name}
		{client}
	/>
{/key}

<script lang="ts">
	import { ArmClient, GenericComponentClient, GripperClient } from '@viamrobotics/sdk'

	import ComponentModel from '#lib/components/ComponentModel.svelte'
	import { use3DModels } from '#lib/hooks/use3DModels.svelte.js'
	import { usePartID } from '#lib/hooks/usePartID.svelte.js'

	const partID = usePartID()
	const models = use3DModels()
</script>

{#each models.arms as name (name)}
	<ComponentModel
		partID={partID.current}
		{name}
		client={ArmClient}
	/>
{/each}

{#each models.grippers as name (name)}
	<ComponentModel
		partID={partID.current}
		{name}
		client={GripperClient}
	/>
{/each}

{#each models.generics as name (name)}
	<ComponentModel
		partID={partID.current}
		{name}
		client={GenericComponentClient}
	/>
{/each}

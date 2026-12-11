<script lang="ts">
	import type { HTMLAttributes } from 'svelte/elements'

	import { mdiPlus } from '@mdi/js'
	import { Icon } from '@viamrobotics/prime-ui'
	import { type Entity } from 'koota'

	import DetailsPanel from '#lib/components/overlay/details/DetailsPanel.svelte'
	import { traits } from '#lib/ecs/index.js'
	import { useEnvironment } from '#lib/hooks/useEnvironment.svelte.js'
	import { usePartConfig } from '#lib/hooks/usePartConfig.svelte.js'

	interface Props extends HTMLAttributes<HTMLDivElement> {
		/** The selected components without a frame. Never empty. */
		entities: readonly Entity[]
	}

	const { entities, ...rest }: Props = $props()

	const environment = useEnvironment()
	const partConfig = usePartConfig()

	const isSingle = $derived(entities.length === 1)
	const canBuild = $derived(environment.availableModes.includes('build'))

	// Frames are edited in build mode, so adding one from any other mode moves the user there.
	// Only build mode guards leaving it, so switching in never needs a confirmation.
	function addFrames() {
		for (const entity of entities) {
			const name = entity.get(traits.Name)
			if (name) partConfig.createFrame(name)
		}

		environment.current.mode = 'build'
	}
</script>

<DetailsPanel
	{entities}
	sceneActions={false}
	{...rest}
>
	<div class="bg-extralight px-2 pb-2">
		<p class="text-subtle-1 pt-3 pb-2">
			{isSingle
				? "This component has no frame, so it isn't in the scene."
				: "These components have no frame, so they aren't in the scene."}
		</p>

		{#if canBuild}
			<button
				type="button"
				class="button button-compact w-full"
				onclick={addFrames}
			>
				<Icon icon={mdiPlus} />
				{isSingle ? 'Add frame' : `Add ${entities.length} frames`}
			</button>
		{/if}
	</div>
</DetailsPanel>

<script lang="ts">
	/**
	 * `provide3DModels` reads the world and its providers off Svelte context, which only a component
	 * init can supply. Hands the world to the spec so it can spawn link frames into it.
	 */

	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import type { Settings } from '#lib/hooks/useSettings.svelte.js'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'
	import { createPartIDContext } from '#lib/hooks/usePartID.svelte.js'
	import ComponentModels from '#lib/plugins/Machine/ComponentModels.svelte'

	import { provide3DModels } from '../../use3DModels.svelte'

	interface Props {
		display: Settings['renderComponentModels']
		onReady: (world: World) => void
	}

	const { display, onReady }: Props = $props()

	provideWorld()
	createPartIDContext(() => 'part-1')
	provide3DModels(
		() => 'part-1',
		() => display,
		() => []
	)
	// `untrack`: the world is stable, so reading `onReady` once at init is the intent.
	untrack(() => onReady(useWorld()))
</script>

<ComponentModels />

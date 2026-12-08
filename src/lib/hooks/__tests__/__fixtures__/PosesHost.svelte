<script lang="ts">
	/**
	 * `providePoses` reads the world and its providers off Svelte context, which only a component
	 * init can supply. Hands the world to the spec so it can spawn frames into it.
	 */

	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'

	import { providePoses } from '../../usePoses.svelte'

	interface Props {
		onReady: (world: World) => void
	}

	const { onReady }: Props = $props()

	provideWorld()
	providePoses(() => 'part-1')
	// `untrack`: the world is stable, so reading `onReady` once at init is the intent.
	untrack(() => onReady(useWorld()))
</script>

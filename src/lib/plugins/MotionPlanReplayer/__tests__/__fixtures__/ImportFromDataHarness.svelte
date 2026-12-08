<script lang="ts">
	import type { World } from 'koota'

	import { untrack } from 'svelte'

	import { provideWorld, useWorld } from '#lib/ecs/index.js'
	import { provideRelationships } from '#lib/hooks/useRelationships.svelte.js'

	import ImportFromData from '../../import-from-data/ImportFromData.svelte'
	import {
		type MotionPlanReplayerContext,
		provideMotionPlanReplayer,
	} from '../../useMotionPlanReplayer.svelte'

	interface Props {
		/**
		Handed the live context and the world it draws into, once, during init.
		*/
		onReady: (ctx: MotionPlanReplayerContext, world: World) => void
	}

	const { onReady }: Props = $props()

	provideWorld()
	provideRelationships()
	const ctx = provideMotionPlanReplayer()
	untrack(() => onReady(ctx, useWorld()))
</script>

<ImportFromData partID="part-1" />

<script lang="ts">
	import { provideToast } from '@viamrobotics/prime-ui'
	import { untrack } from 'svelte'

	import { provideWorld } from '#lib/ecs/index.js'
	import { provideFragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
	import {
		type PartConfigContext,
		providePartConfig,
		usePartConfig,
	} from '#lib/hooks/usePartConfig.svelte.js'

	interface Props {
		onready: (partConfig: PartConfigContext) => void
		onerror: (message: string) => void
	}

	const props: Props = $props()

	provideToast()
	provideWorld()
	provideFragmentInfo(
		() => 'part-id',
		() => undefined,
		() => undefined
	)
	providePartConfig(
		() => 'part-id',
		() => undefined,
		(message) => props.onerror(message)
	)

	untrack(() => props.onready(usePartConfig()))
</script>

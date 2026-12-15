<!--
@component

One `<FramePose>` per live-machine frame. A frame carrying `ConfigOnlyFrame` is left out: the
machine's frame system has no such frame, so polling it only produces an error every tick.
-->
<script lang="ts">
	import { Not } from 'koota'

	import { traits, useQuery } from '#lib/ecs/index.js'

	import FramePose from './FramePose.svelte'

	const frameEntities = useQuery(traits.FramesAPI, Not(traits.ConfigOnlyFrame))
</script>

{#each frameEntities.current as entity (entity)}
	<FramePose {entity} />
{/each}

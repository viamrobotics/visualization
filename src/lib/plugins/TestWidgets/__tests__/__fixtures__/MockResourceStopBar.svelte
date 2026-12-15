<script lang="ts">
	interface Props {
		resourceName: string
	}

	// eslint-disable-next-line svelte/no-unused-props -- accepts extra ResourceStopBar props
	const { resourceName }: Props & Record<string, unknown> = $props()
</script>

<div>stop-bar:{resourceName}</div>

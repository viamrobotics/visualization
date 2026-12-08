<script lang="ts">
	import { mdiTrashCanOutline } from '@mdi/js'
	import { Icon } from '@viamrobotics/prime-ui'
	import { type Entity } from 'koota'

	import { relations, traits } from '#lib/ecs/index.js'
	import { useLinkedEntities } from '#lib/hooks/useLinked.svelte.js'

	interface Props {
		/**
		The selection. Never empty.
		*/
		entities: readonly Entity[]
	}

	const { entities }: Props = $props()

	// Links come from the whole selection, so each one is removed from the entity that holds it.
	const linkedEntities = useLinkedEntities()

	const ownerOf = (linkedEntity: Entity) =>
		entities.find((entity) => entity.has(relations.SubEntityLink(linkedEntity)))
</script>

{#if linkedEntities.current.length > 0}
	<h3 class="text-subtle-2 pt-3 pb-2">Relationships</h3>

	<div class="mt-0.5 flex flex-col gap-1">
		<strong class="font-semibold">Linked entities</strong>
		{#each linkedEntities.current as linkedEntity (linkedEntity)}
			{@const linkedEntityName = linkedEntity.get(traits.Name)}
			{@const owner = ownerOf(linkedEntity)}
			{@const linkType = owner?.get(relations.SubEntityLink(linkedEntity))?.type}
			<div class="flex items-center gap-1">
				<span class="text-primary">{linkedEntityName} ({linkType})</span>
				<Icon
					icon={mdiTrashCanOutline}
					class="h-6 cursor-pointer px-2 py-1 text-xs text-red-500"
					onclick={() => owner?.remove(relations.SubEntityLink(linkedEntity))}
				/>
			</div>
		{/each}
	</div>
{/if}

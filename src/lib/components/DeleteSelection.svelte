<!--
@component

Deletes the selection on Delete or Backspace, through whichever removal handler claims each
entity. Asks first when any part of the delete cannot be undone.
-->
<script lang="ts">
	import { Dialog } from '@viamrobotics/prime-ui'

	import type { RemovalGroup } from '#lib/entityRemoval/removalHandler.js'

	import { traits, useQuery } from '#lib/ecs/index.js'
	import { useEntityRemoval } from '#lib/entityRemoval/useEntityRemoval.svelte.js'
	import { useHotkey } from '#lib/keybindings/index.js'

	const selected = useQuery(traits.Selected)
	const removal = useEntityRemoval('DeleteSelection')

	let pending = $state.raw<RemovalGroup[]>([])
	let confirmOpen = $state(false)

	const pendingCount = $derived(pending.reduce((total, group) => total + group.entities.length, 0))
	const isPartlyUndoable = $derived(pending.some((group) => group.handler.isUndoable))

	// Apple keyboards label Backspace "delete", and most have no separate forward-delete key.
	useHotkey({
		id: 'selection.delete',
		key: 'delete',
		alternateKey: 'backspace',
		description: 'Delete the selection',
		group: 'Selection',
		when: canDelete,
		run: requestDelete,
	})

	function canDelete() {
		return !confirmOpen && removal.plan(selected.current).length > 0
	}

	function requestDelete() {
		const groups = removal.plan(selected.current)
		if (groups.every((group) => group.handler.isUndoable)) {
			removeGroups(groups)
			return
		}

		pending = groups
		confirmOpen = true
	}

	function removeGroups(groups: readonly RemovalGroup[]) {
		for (const { handler, entities } of groups) {
			handler.remove(entities)
		}
	}
</script>

<Dialog bind:open={confirmOpen}>
	<Dialog.Content class="w-full max-w-sm gap-3">
		<Dialog.Title>
			{pendingCount === 1 ? 'Delete 1 item?' : `Delete ${pendingCount} items?`}
		</Dialog.Title>
		<Dialog.Description>
			{isPartlyUndoable ? "Some of these can't be undone." : "This can't be undone."}
		</Dialog.Description>

		<div class="mt-1 flex justify-end gap-2">
			<Dialog.Close class="button button-compact">Cancel</Dialog.Close>
			<button
				type="button"
				class="button button-compact button-danger"
				onclick={() => {
					removeGroups(pending)
					confirmOpen = false
				}}
			>
				Delete
			</button>
		</div>
	</Dialog.Content>
</Dialog>

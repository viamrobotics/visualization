import type { Entity } from 'koota'

/** How one kind of entity leaves the scene, contributed by the feature that owns that kind. */
export interface RemovalHandler {
	/** Whether undo brings the removal back. A removal that cannot be undone is confirmed first. */
	readonly isUndoable: boolean
	/** Whether this handler removes `entity`. The first registered handler to claim it wins. */
	claims: (entity: Entity) => boolean
	/** Removes every entity this handler claimed from one request, as one edit. */
	remove: (entities: readonly Entity[]) => void
}

export interface RemovalGroup {
	readonly handler: RemovalHandler
	readonly entities: readonly Entity[]
}

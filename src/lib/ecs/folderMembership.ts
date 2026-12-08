import type { Entity, World } from 'koota'

import { ChildOf } from './relations'
import { Folder, Orphan } from './traits'

export interface WorldFolders {
	/** Folders that claim by source trait, in `order`. */
	sourceFolders: Entity[]
	orphans: Entity | undefined
	unclaimed: Entity | undefined
}

/** The world's folders, grouped by how each claims entities. */
export const worldFolders = (world: World): WorldFolders => {
	const folders = world
		.query(Folder)
		.toSorted((a, b) => (a.get(Folder)?.order ?? 0) - (b.get(Folder)?.order ?? 0))
	const claimsOf = (folder: Entity) => folder.get(Folder)?.claims ?? 'sources'

	return {
		sourceFolders: folders.filter((folder) => claimsOf(folder) === 'sources'),
		orphans: folders.find((folder) => claimsOf(folder) === 'orphans'),
		unclaimed: folders.find((folder) => claimsOf(folder) === 'unclaimed'),
	}
}

/**
 * Returns a lookup from entity to the folder that claims it. An orphan goes to the orphans
 * folder, ahead of the sources, so a frame whose parent is missing never passes for a root.
 * Then the first source folder by `order` whose sources the entity carries. An entity with no
 * source trait takes its parent's folder, so untagged sub-entities stay with what they belong
 * to. Whatever is left goes to the unclaimed folder, or to none when the world has no such folder.
 *
 * Memoized for the lookup's lifetime, so build one per pass over the world rather than keeping it.
 */
export const createFolderResolver = ({
	sourceFolders,
	orphans,
	unclaimed,
}: WorldFolders): ((entity: Entity) => Entity | undefined) => {
	const ownFolder = (entity: Entity): Entity | undefined => {
		if (orphans && entity.has(Orphan)) return orphans

		for (const folder of sourceFolders) {
			for (const source of folder.get(Folder)?.sources ?? []) {
				if (entity.has(source)) return folder
			}
		}

		return undefined
	}

	const folderOf = new Map<Entity, Entity | undefined>()

	return (entity) => {
		const chain: Entity[] = []
		let cursor: Entity | undefined = entity
		let resolved: Entity | undefined
		let isResolved = false

		while (cursor) {
			if (folderOf.has(cursor)) {
				resolved = folderOf.get(cursor)
				isResolved = true
				break
			}
			resolved = ownFolder(cursor)
			if (resolved !== undefined) {
				isResolved = true
				break
			}

			chain.push(cursor)
			const parent: Entity | undefined = cursor.targetFor(ChildOf)
			// A `ChildOf` cycle is pathological (`recomputeWorldMatrix` warns on one)
			// but would spin this walk forever.
			cursor = parent?.isAlive() && !chain.includes(parent) ? parent : undefined
		}

		if (!isResolved) resolved = unclaimed
		if (cursor) folderOf.set(cursor, resolved)
		for (const link of chain) folderOf.set(link, resolved)

		return resolved
	}
}

import type { Entity, World } from 'koota'

import { createFolderResolver, worldFolders } from '#lib/ecs/folderMembership.js'
import { relations, traits } from '#lib/ecs/index.js'

export interface TreeFolderRow {
	/**
	See `traits.Folder`. What a log line names when it is about this folder.
	*/
	id: string
	/**
	Display name. Folder entities carry no `Name`, which keeps them out of every row query.
	*/
	name: string
	/**
	Starts closed. See `traits.Folder`.
	*/
	collapsed: boolean
	/**
	Shows a settings button. See `traits.Folder`.
	*/
	hasSettings: boolean
	/**
	Its rows have no scene object, so it gets no visibility toggle. See `traits.Folder`.
	*/
	sceneless: boolean
	/**
	Entities in the folder at any depth, not just the rows directly under it.
	*/
	itemCount: number
	/**
	Shown in place of rows while the folder is empty.
	*/
	placeholder?: string
}

/**
The worst issue among a row's descendants, for a collapsed row to hint at.
*/
export interface IssueRollup {
	severity: traits.IssueSeverity
	/**
	Descendant entities carrying any issue.
	*/
	count: number
}

export interface TreeNode {
	entity: Entity
	children?: TreeNode[]
	/**
	Set only on a folder row. Its truthiness is what marks the row as a folder.
	*/
	folder?: TreeFolderRow
	/**
	Row with no scene object behind it. See `traits.Folder`.
	*/
	sceneless?: boolean
	/**
	The `ChildOf` parent, set when it sits in another folder.
	*/
	detachedParent?: Entity
	/**
	The parent name an `Orphan` is waiting for, which has no entity to link.
	*/
	missingParent?: string
	/**
	Set when a descendant carries `Issues`. The row's own issues are not counted.
	*/
	rollup?: IssueRollup
}

export interface Tree {
	nodes: TreeNode[]
	/**
	Child value to parent value, following drawn edges rather than `ChildOf`.
	*/
	parents: Map<string, string>
}

const collator = new Intl.Collator()

const compareByName = (a: Entity, b: Entity): number =>
	collator.compare(a.get(traits.Name) ?? '', b.get(traits.Name) ?? '')

const severityRank = (severity: traits.IssueSeverity): number =>
	traits.ISSUE_SEVERITIES.indexOf(severity)

const worstSeverity = (entity: Entity): traits.IssueSeverity | undefined => {
	let worst: traits.IssueSeverity | undefined
	for (const lines of entity.get(traits.Issues)?.values() ?? []) {
		for (const { severity } of lines) {
			if (worst === undefined || severityRank(severity) > severityRank(worst)) worst = severity
		}
	}
	return worst
}

const mergeRollup = (
	into: IssueRollup | undefined,
	severity: traits.IssueSeverity | undefined,
	count: number
): IssueRollup | undefined => {
	if (severity === undefined) return into
	if (!into) return { severity, count }

	return {
		severity: severityRank(severity) > severityRank(into.severity) ? severity : into.severity,
		count: into.count + count,
	}
}

/**
Folds a child row into its parent's rollup: the child's own issues, then everything under it.
*/
const rollupWithChild = (into: IssueRollup | undefined, child: TreeNode): IssueRollup | undefined =>
	mergeRollup(
		mergeRollup(into, worstSeverity(child.entity), 1),
		child.rollup?.severity,
		child.rollup?.count ?? 0
	)

/**
The rollup a row with these children carries. Each child's own `rollup` must already be set.
*/
export const rollupOfChildren = (children: readonly TreeNode[]): IssueRollup | undefined => {
	let rollup: IssueRollup | undefined
	for (const child of children) rollup = rollupWithChild(rollup, child)
	return rollup
}

/**
Named entities grouped into the world's `Folder` entities, in `order`, with the orphans and
unclaimed folders last. A folder that claims nothing is left out unless it is pinned or has a
placeholder. An entity no folder claims is left out, which happens only in a world with no
unclaimed folder.
*/
export const buildTree = (world: World): Tree => {
	const parents = new Map<string, string>()
	const entities = world.query(traits.Name)
	const rows = new Set<Entity>(entities)

	const grouped = worldFolders(world)
	const folders = [grouped.sourceFolders, grouped.orphans, grouped.unclaimed]
		.flat()
		.filter((folder): folder is Entity => folder !== undefined)
	const folderFor = createFolderResolver(grouped)

	const childrenOf = new Map<Entity, Entity[]>()
	const folderRoots = new Map<Entity, Entity[]>(folders.map((folder) => [folder, []]))
	const folderCounts = new Map<Entity, number>()

	for (const entity of entities) {
		const folder = folderFor(entity)
		if (!folder) continue
		const parent = entity.targetFor(relations.ChildOf)

		folderCounts.set(folder, (folderCounts.get(folder) ?? 0) + 1)

		// Edges that leave a folder aren't drawn. The relation itself is untouched,
		// so world matrices and the visibility cascade still compose through it.
		if (parent && rows.has(parent) && folderFor(parent) === folder) {
			const siblings = childrenOf.get(parent)
			if (siblings) siblings.push(entity)
			else childrenOf.set(parent, [entity])
		} else {
			folderRoots.get(folder)?.push(entity)
		}
	}

	const walk = (entity: Entity): TreeNode => {
		const node: TreeNode = { entity }
		const children = childrenOf.get(entity)

		if (children) {
			children.sort(compareByName)
			node.children = children.map((child) => {
				parents.set(`${child}`, `${entity}`)
				return walk(child)
			})
			node.rollup = rollupOfChildren(node.children)
		}

		return node
	}

	const nodes: TreeNode[] = []

	for (const folder of folders) {
		const roots = folderRoots.get(folder) ?? []
		const spec = folder.get(traits.Folder)
		const isEmpty = roots.length === 0

		if (isEmpty && !spec?.pinned && spec?.placeholder === undefined) continue

		roots.sort(compareByName)

		const children = roots.map((entity) => {
			parents.set(`${entity}`, `${folder}`)

			const child = walk(entity)
			child.sceneless = spec?.sceneless
			const parent = entity.targetFor(relations.ChildOf)
			if (parent?.isAlive() && parent.get(traits.Name)) child.detachedParent = parent
			const missingParent = entity.get(traits.Orphan)
			if (missingParent) child.missingParent = missingParent

			return child
		})

		nodes.push({
			entity: folder,
			folder: {
				id: spec?.id ?? '',
				name: spec?.name ?? '',
				collapsed: spec?.collapsed ?? false,
				hasSettings: spec?.hasSettings ?? false,
				sceneless: spec?.sceneless ?? false,
				itemCount: folderCounts.get(folder) ?? 0,
				placeholder: isEmpty ? spec?.placeholder : undefined,
			},
			children,
			rollup: rollupOfChildren(children),
		})
	}

	return { nodes, parents }
}

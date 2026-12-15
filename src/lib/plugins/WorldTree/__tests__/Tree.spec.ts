import type { Entity, World } from 'koota'

import { render, screen } from '@testing-library/svelte'
import { tick } from 'svelte'
import { describe, expect, it, vi } from 'vitest'

import { traits } from '#lib/ecs/index.js'

import type { TreeNode } from '../buildTree'

import TreeHost from './fixtures/TreeHost.svelte'

function buildFolder(entity: Entity, name: string, children: TreeNode[]): TreeNode {
	return {
		entity,
		folder: {
			id: name,
			name,
			collapsed: false,
			hasSettings: false,
			sceneless: false,
			itemCount: children.length,
		},
		children,
	}
}

function spawnRows(world: World, names: string[]): TreeNode[] {
	return names.map((name) => ({ entity: world.spawn(traits.Name(name)) }))
}

async function mountTree(): Promise<{
	world: World
	rerender: (rootNode: TreeNode) => Promise<void>
}> {
	let world: World | undefined
	const { rerender } = render(TreeHost, {
		props: {
			rootNode: { entity: 0 as unknown as Entity, children: [] },
			onworld: (provided: World) => {
				world = provided
			},
		},
	})
	if (!world) throw new Error('TreeHost provided no world')
	return {
		world,
		rerender: async (rootNode) => {
			await rerender({ rootNode })
			await tick()
		},
	}
}

describe('Tree', () => {
	it('replaces every row without an error when the whole tree swaps, as on a machine switch', async () => {
		const consoleError = vi.spyOn(console, 'error')
		const { world, rerender } = await mountTree()
		const root = world.spawn()
		const machineFolder = world.spawn()
		const drawnFolder = world.spawn()

		await rerender({
			entity: root,
			children: [
				buildFolder(machineFolder, 'Machine', spawnRows(world, ['arm', 'gripper', 'camera'])),
				buildFolder(drawnFolder, 'Drawn', spawnRows(world, ['box-a', 'box-b'])),
			],
		})
		await rerender({
			entity: root,
			children: [buildFolder(drawnFolder, 'Drawn', spawnRows(world, ['rover']))],
		})

		expect(consoleError.mock.calls, 'errors logged while the tree swapped').toEqual([])
		expect(screen.getByText('rover')).toBeInTheDocument()
		expect(screen.queryByText('arm')).not.toBeInTheDocument()
	})

	it('replaces every row without an error when the tree grows past its old shape on a switch', async () => {
		const consoleError = vi.spyOn(console, 'error')
		const { world, rerender } = await mountTree()
		const root = world.spawn()
		const drawnFolder = world.spawn()
		const machineFolder = world.spawn()
		const [arm] = spawnRows(world, ['arm'])
		if (!arm) throw new Error('spawned no arm row')

		await rerender({
			entity: root,
			children: [buildFolder(drawnFolder, 'Drawn', spawnRows(world, ['box-a']))],
		})
		await rerender({
			entity: root,
			children: [
				buildFolder(machineFolder, 'Machine', [
					...spawnRows(world, ['base', 'camera']),
					{ ...arm, children: spawnRows(world, ['shoulder', 'elbow', 'wrist']) },
				]),
				buildFolder(drawnFolder, 'Drawn', spawnRows(world, ['box-b', 'box-c', 'box-d'])),
			],
		})

		expect(consoleError.mock.calls, 'errors logged while the tree swapped').toEqual([])
		expect(screen.getByText('box-d')).toBeInTheDocument()
	})
})

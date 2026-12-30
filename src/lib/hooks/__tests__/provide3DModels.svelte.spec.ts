import type { Entity, World } from 'koota'

import { render } from '@testing-library/svelte'
import { ArmClient, GenericComponentClient, GripperClient } from '@viamrobotics/sdk'
import { flushSync } from 'svelte'
import { Group } from 'three'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { Settings } from '#lib/hooks/useSettings.svelte.js'

import { traits } from '#lib/ecs/index.js'

import ComponentModelsHost from './__fixtures__/ComponentModelsHost.svelte'
import { modelMachineFake } from './__fixtures__/modelMachineFake.svelte'

vi.mock('@viamrobotics/svelte-sdk', async () => {
	const { modelSvelteSdkFake } = await import('./__fixtures__/modelMachineFake.svelte')
	return modelSvelteSdkFake
})

vi.mock('#lib/hooks/useSettings.svelte.js', () => ({
	useSettings: () => ({ isLoaded: true }),
}))

vi.mock('#lib/loaders/gltf.js', () => ({
	gltfLoader: { parseAsync: async () => ({ scene: new Group() }) },
}))

const glb = () => ({ mesh: new Uint8Array([1]) })

const mountModels = (display: Settings['renderComponentModels'] = 'model'): World => {
	let world!: World
	render(ComponentModelsHost, { display, onReady: (ready: World) => (world = ready) })
	return world
}

const spawnLink = (world: World, name: string): Entity =>
	world.spawn(traits.Name(name), traits.KinematicLink)

const waitForModel = (link: Entity) =>
	vi.waitFor(() => expect(link.has(traits.Model), 'the link should get its model').toBe(true))

describe('provide3DModels', () => {
	beforeEach(() => {
		modelMachineFake.reset([
			{ name: 'arm', subtype: 'arm', models: { wrist: glb() } },
			{ name: 'claw', subtype: 'gripper', models: { finger: glb() } },
			{ name: 'fixture', subtype: 'generic', models: { base: glb() } },
		])
	})

	it.each([
		{ kind: 'arm', component: 'arm', link: 'arm:wrist', client: ArmClient },
		{ kind: 'gripper', component: 'claw', link: 'claw:finger', client: GripperClient },
		{
			kind: 'generic component',
			component: 'fixture',
			link: 'fixture:base',
			client: GenericComponentClient,
		},
	])('draws the models of a $kind on its links', async ({ component, link, client }) => {
		const entity = spawnLink(mountModels(), link)

		await waitForModel(entity)

		expect(entity.has(traits.ColliderHidden), 'the model should replace the collider').toBe(true)
		expect(modelMachineFake.clients.get(component)).toBe(client)
	})

	it('never asks a generic service for models', () => {
		modelMachineFake.reset([
			{ name: 'fixture', subtype: 'generic' },
			{ name: 'planner', subtype: 'generic', type: 'service' },
		])

		mountModels()

		expect([...modelMachineFake.clients.keys()]).toEqual(['fixture'])
	})

	it('draws no models when only colliders are asked for', async () => {
		const world = mountModels('colliders')
		const link = spawnLink(world, 'claw:finger')

		// Long enough for the parse queue to have drained had the models been fetched.
		await new Promise((resolve) => setTimeout(resolve, 20))
		flushSync()

		expect(link.has(traits.Model)).toBe(false)
	})

	it('drops only the models of a component removed from the config', async () => {
		const world = mountModels()
		const finger = spawnLink(world, 'claw:finger')
		const base = spawnLink(world, 'fixture:base')
		await waitForModel(finger)
		await waitForModel(base)

		modelMachineFake.resources = modelMachineFake.resources.filter(({ name }) => name !== 'claw')
		flushSync()

		expect(finger.has(traits.Model), 'the removed gripper loses its model').toBe(false)
		expect(base.has(traits.Model), 'the generic component keeps its model').toBe(true)
	})

	it('keeps gripper and generic models through a disconnect', async () => {
		const world = mountModels()
		const finger = spawnLink(world, 'claw:finger')
		const base = spawnLink(world, 'fixture:base')
		await waitForModel(finger)
		await waitForModel(base)

		modelMachineFake.disconnect()
		flushSync()

		expect(finger.has(traits.Model)).toBe(true)
		expect(base.has(traits.Model)).toBe(true)
	})
})

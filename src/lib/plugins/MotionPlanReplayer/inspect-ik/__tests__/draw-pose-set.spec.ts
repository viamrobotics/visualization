import { createWorld, type Entity, type World } from 'koota'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { traits } from '#lib/ecs/index.js'

import { createDrawnSet, type DrawnSet, recolorMovingFrames } from '../draw-pose-set'
import { PartOfInspection } from '../relations'

const AMBER = { r: 0.722, g: 0.541, b: 0.035 }
const GRAY = { r: 0.45, g: 0.45, b: 0.48 }

describe('recolorMovingFrames', () => {
	let world: World
	let drawn: DrawnSet

	function spawnMember(name: string, isAxesOnly = false): Entity {
		const entity = world.spawn(traits.Name(name), traits.Color(GRAY), PartOfInspection(drawn.root))
		if (isAxesOnly) entity.add(traits.ReferenceFrame)
		return entity
	}

	beforeEach(() => {
		world = createWorld()
		drawn = createDrawnSet(world, 'ik-path')
	})

	afterEach(() => {
		world.destroy()
	})

	it('recolors a frame that moves', () => {
		const arm = spawnMember('arm')

		recolorMovingFrames(world, drawn, new Set(['arm']), AMBER)

		expect(arm.get(traits.Color)).toEqual(AMBER)
	})

	it('leaves a still frame gray', () => {
		const table = spawnMember('table')

		recolorMovingFrames(world, drawn, new Set(['arm']), AMBER)

		expect(table.get(traits.Color)).toEqual(GRAY)
	})

	it('leaves a frame drawn as axes alone', () => {
		const wrist = spawnMember('wrist', true)

		recolorMovingFrames(world, drawn, new Set(['wrist']), AMBER)

		expect(wrist.get(traits.Color)).toEqual(GRAY)
	})
})

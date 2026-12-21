import type { Intersection } from 'three'

import { Object3D, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'

import { findPointerHit, markPriorityPointerTarget } from '../pointerHit'

function buildHit(distance: number, { isPriority = false, isVisible = true } = {}): Intersection {
	const object = new Object3D()
	object.visible = isVisible
	if (isPriority) markPriorityPointerTarget(object)
	return { distance, point: new Vector3(), object }
}

describe('findPointerHit', () => {
	it('picks a priority target behind a nearer object when priority is on', () => {
		const arm = buildHit(1)
		const line = buildHit(3, { isPriority: true })

		expect(findPointerHit([arm, line], true)).toBe(line)
	})

	it('picks the nearest hit when priority is off', () => {
		const arm = buildHit(1)
		const line = buildHit(3, { isPriority: true })

		expect(findPointerHit([arm, line], false)).toBe(arm)
	})

	it('picks the nearest hit when the ray crosses no priority target', () => {
		const arm = buildHit(1)
		const table = buildHit(2)

		expect(findPointerHit([arm, table], true)).toBe(arm)
	})

	it('skips a hidden priority target', () => {
		const arm = buildHit(1)
		const hiddenLine = buildHit(3, { isPriority: true, isVisible: false })

		expect(findPointerHit([arm, hiddenLine], true)).toBe(arm)
	})

	it('skips a hidden nearest hit', () => {
		const hidden = buildHit(1, { isVisible: false })
		const table = buildHit(2)

		expect(findPointerHit([hidden, table], false)).toBe(table)
	})
})

import { flushSync } from 'svelte'
import { Matrix4 } from 'three'
import { describe, expect, it, vi } from 'vitest'

import type { PreviewStatus } from '../usePreviewMove.svelte'

import { shownGhost, useGhostHandoff } from '../useGhostHandoff.svelte'

const mountHandoff = (initialTarget: Matrix4 | undefined) => {
	let status = $state<PreviewStatus>('idle')
	let target = $state.raw<Matrix4 | undefined>(initialTarget)
	const ikGhost = { drag: vi.fn(), release: vi.fn() }

	const stop = $effect.root(() => {
		useGhostHandoff({ status: () => status, target: () => target, ikGhost })
	})
	flushSync()

	return {
		ikGhost,
		stop,
		setStatus: (next: PreviewStatus) => {
			status = next
			flushSync()
		},
		setTarget: (next: Matrix4 | undefined) => {
			target = next
			flushSync()
		},
	}
}

describe('shownGhost', () => {
	it.each([
		['idle', true, 'ik'],
		['planning', true, 'ik'],
		['error', true, 'ik'],
		['idle', false, 'none'],
		['planning', false, 'none'],
		['error', false, 'none'],
		['ready', true, 'plan'],
		['ready', false, 'plan'],
		['already-at-goal', true, 'none'],
		['already-at-goal', false, 'none'],
	] as const)('%s with isStaged=%s shows %s', (status, isStaged, expected) => {
		expect(shownGhost(status, isStaged)).toBe(expected)
	})
})

describe('useGhostHandoff', () => {
	it('walks the status sequence', () => {
		const target = new Matrix4().makeTranslation(1, 2, 3)
		const { ikGhost, setStatus, stop } = mountHandoff(target)

		expect(ikGhost.drag).toHaveBeenCalledTimes(1)
		expect(ikGhost.drag).toHaveBeenLastCalledWith(target)

		setStatus('planning')
		expect(ikGhost.drag).toHaveBeenCalledTimes(1)

		setStatus('error')
		expect(ikGhost.drag).toHaveBeenCalledTimes(1)

		setStatus('planning')
		expect(ikGhost.drag).toHaveBeenCalledTimes(1)

		setStatus('ready')
		expect(ikGhost.release).toHaveBeenCalledTimes(1)

		setStatus('planning')
		expect(ikGhost.drag).toHaveBeenCalledTimes(2)
		expect(ikGhost.drag).toHaveBeenLastCalledWith(target)

		setStatus('already-at-goal')
		expect(ikGhost.release).toHaveBeenCalledTimes(2)

		stop()
	})

	it('releases on mount when nothing is staged', () => {
		const { ikGhost, stop } = mountHandoff(undefined)

		expect(ikGhost.release).toHaveBeenCalledTimes(1)
		expect(ikGhost.drag).not.toHaveBeenCalled()

		stop()
	})

	it('calls nothing when the target changes while showing ik', () => {
		const { ikGhost, setTarget, stop } = mountHandoff(new Matrix4())
		ikGhost.drag.mockClear()
		ikGhost.release.mockClear()

		setTarget(new Matrix4().makeTranslation(5, 0, 0))

		expect(ikGhost.drag).not.toHaveBeenCalled()
		expect(ikGhost.release).not.toHaveBeenCalled()

		stop()
	})

	it('releases when the target is unstaged', () => {
		const { ikGhost, setTarget, stop } = mountHandoff(new Matrix4())
		ikGhost.release.mockClear()

		setTarget(undefined)

		expect(ikGhost.release).toHaveBeenCalledTimes(1)

		stop()
	})

	it('does not re-run when reactive state read inside drag changes', () => {
		let polled = $state(0)
		const ikGhost = {
			drag: vi.fn(() => void polled),
			release: vi.fn(),
		}
		const stop = $effect.root(() => {
			useGhostHandoff({ status: () => 'idle', target: () => new Matrix4(), ikGhost })
		})
		flushSync()
		expect(ikGhost.drag).toHaveBeenCalledTimes(1)

		polled += 1
		flushSync()

		expect(ikGhost.drag).toHaveBeenCalledTimes(1)

		stop()
	})
})

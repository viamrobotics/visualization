import { describe, expect, it } from 'vitest'

import { moveButtonAction, type MoveButtonState } from '../moveButtonAction'

const base: MoveButtonState = {
	status: 'idle',
	isStaged: true,
	isMoving: false,
	canCommand: true,
}

const PLAN_AND_MOVE_LINE = 'Plans on the machine and moves. The path is not shown first.'

describe('moveButtonAction', () => {
	it.each(['idle', 'planning', 'error'] as const)('plans and moves on %s', (status) => {
		expect(moveButtonAction({ ...base, status })).toEqual({
			action: 'plan-and-move',
			line: PLAN_AND_MOVE_LINE,
		})
	})

	it('runs the drawn plan on ready', () => {
		expect(moveButtonAction({ ...base, status: 'ready' })).toEqual({
			action: 'run-drawn-plan',
			line: 'Runs the drawn path.',
		})
	})

	it('is disabled on already-at-goal', () => {
		expect(moveButtonAction({ ...base, status: 'already-at-goal' })).toEqual({
			action: 'disabled',
			line: 'Already at the target.',
		})
	})

	it('is disabled with no staged target', () => {
		expect(moveButtonAction({ ...base, isStaged: false })).toEqual({
			action: 'disabled',
			line: 'Drag the gizmo or edit the pose to stage a target.',
		})
	})

	it('is disabled while a move is running', () => {
		expect(moveButtonAction({ ...base, isMoving: true })).toEqual({
			action: 'disabled',
			line: 'A move is running.',
		})
	})

	it('is disabled without a motion service', () => {
		expect(moveButtonAction({ ...base, canCommand: false })).toEqual({
			action: 'disabled',
			line: 'No motion service is connected.',
		})
	})

	it('reports a running move before a missing motion service', () => {
		expect(moveButtonAction({ ...base, isMoving: true, canCommand: false }).line).toBe(
			'A move is running.'
		)
	})

	it('reports a missing motion service before an unstaged target', () => {
		expect(moveButtonAction({ ...base, canCommand: false, isStaged: false }).line).toBe(
			'No motion service is connected.'
		)
	})

	it('reports an unstaged target before already-at-goal', () => {
		expect(moveButtonAction({ ...base, status: 'already-at-goal', isStaged: false }).line).toBe(
			'Drag the gizmo or edit the pose to stage a target.'
		)
	})
})

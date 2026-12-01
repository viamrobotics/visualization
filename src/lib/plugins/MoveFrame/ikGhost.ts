import type { World } from 'koota'
import type { Matrix4 } from 'three'

import type { FrameDescriptor } from '#lib/motion/frameDescriptors.js'

import { buildIkChain, type IkChain, type IkResult, solveIk } from '#lib/motion/ik/solveIk.js'
import { applyInputs } from '#lib/posedFrames.js'

import {
	clearPreviewGhosts,
	createPreviewGhosts,
	type PreviewGhosts,
	spawnIkGhosts,
} from './previewGhosts'

export interface IkGhostSource {
	descriptors: FrameDescriptor[]
	arm: string
	/** The frame the goal is for, such as a camera on the arm. Omitted means the arm's own terminal. */
	endFrame?: string
	/** Radians for revolute joints, mm for prismatic: the units `applyInputs` takes. */
	currentJoints: readonly number[]
}

interface CachedChain {
	descriptors: FrameDescriptor[]
	arm: string
	endFrame: string | undefined
	chain: IkChain | undefined
}

export interface IkGhost {
	readonly ghosts: PreviewGhosts
	readonly lastResult: IkResult | undefined
}

interface IkGhostState extends IkGhost {
	lastResult: IkResult | undefined
	cachedChain: CachedChain | undefined
}

export const createIkGhost = (): IkGhost => {
	const state: IkGhostState = {
		ghosts: createPreviewGhosts(),
		lastResult: undefined,
		cachedChain: undefined,
	}
	return state
}

const chainFor = (
	state: IkGhostState,
	{ descriptors, arm, endFrame }: IkGhostSource
): IkChain | undefined => {
	const cached = state.cachedChain
	if (cached?.descriptors === descriptors && cached.arm === arm && cached.endFrame === endFrame) {
		return cached.chain
	}

	// A malformed model, such as a zero-length joint axis, gets no ghost. Cached so it is not rebuilt
	// and thrown again on every drag frame. The plan on release still reports the real problem.
	let chain: IkChain | undefined
	try {
		chain = buildIkChain(descriptors, arm, endFrame)
	} catch {
		chain = undefined
	}
	state.cachedChain = { descriptors, arm, endFrame, chain }
	return chain
}

/**
 * Solve for `goal` (world Matrix4, meters) and pose the ghost. The seed is always the current
 * joints, so the ghost does not drift with the drag path. The previous solution is the fallback.
 * Descendants of the arm follow the achieved end effector, not the goal.
 *
 * @returns `undefined`, spawning nothing, when the arm has no chain, its model cannot be built,
 * or `currentJoints.length` differs from the chain's joint count.
 */
export const updateIkGhost = (
	world: World,
	ghost: IkGhost,
	source: IkGhostSource,
	goal: Matrix4
): IkResult | undefined => {
	const state = ghost as IkGhostState
	const chain = chainFor(state, source)
	if (!chain || source.currentJoints.length !== chain.jointCount) return undefined

	const previous = state.lastResult
	const result = solveIk(chain, goal, source.currentJoints, previous?.joints)
	state.lastResult = result

	if (state.ghosts.entities.length === 0) {
		spawnIkGhosts(world, source.descriptors, source.arm, result.joints, state.ghosts)
	} else {
		applyInputs(state.ghosts.joints, { [source.arm]: result.joints })
	}
	return result
}

/** Destroy the twins and forget the previous solution. */
export const clearIkGhost = (ghost: IkGhost): void => {
	const state = ghost as IkGhostState
	clearPreviewGhosts(state.ghosts)
	state.lastResult = undefined
}

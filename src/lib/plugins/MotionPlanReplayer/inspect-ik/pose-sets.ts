import type { IKCandidate } from './ik-candidates'

import { formatFailureLabel } from './solution-lines'

/** The arm sets inspection draws: the arm waiting at the start, or the arm scrubbed along a path. */
export type DrawnSetKind = 'start' | 'path'

/** A named stop on a selected solution's direct path, which the scrubber can jump to. */
export type PathStopKind = 'start' | 'lastGood' | 'end'

export interface PoseStyle {
	/** Scene colour, 0-1 floats. Three.js materials can't read Tailwind tokens. */
	rgb: { r: number; g: number; b: number }
	opacity: number
	/** The same role as a DOM class, kept alongside the scene colour so the two can't drift. */
	swatchClass: string
}

/** A single arm pose drawn on its own, under its own frame-name prefix. */
export interface PoseSet {
	/** Frame-name namespace, and the name of the set's root entity. */
	prefix: string
	configuration: Record<string, number[]>
	style: PoseStyle
}

export interface PathStop {
	kind: PathStopKind
	label: string
	step: number
	/** The arm's colour while the scrubber sits on this stop. */
	style: PoseStyle
}

// Each stop's rgb is its swatch token's hex, so the arm and the button beside the scrubber match.
/** `info-bright`, #2b95ff. */
const START: PoseStyle = {
	rgb: { r: 0.169, g: 0.584, b: 1 },
	opacity: 0.8,
	swatchClass: 'bg-info-bright',
}

/** `warning-dark`, #b88a09. */
const LAST_GOOD: PoseStyle = {
	rgb: { r: 0.722, g: 0.541, b: 0.035 },
	opacity: 0.8,
	swatchClass: 'bg-warning-dark',
}

/** `success-dark`, #3d7d3f. */
const END_VALID: PoseStyle = {
	rgb: { r: 0.239, g: 0.49, b: 0.247 },
	opacity: 0.8,
	swatchClass: 'bg-success-dark',
}

/** `danger-dark`, #be3536. */
const END_FAILED: PoseStyle = {
	rgb: { r: 0.745, g: 0.208, b: 0.212 },
	opacity: 0.8,
	swatchClass: 'bg-danger-dark',
}

/**
 * The replayer's own arm colour and opacity (useMotionPlanReplayer.svelte.ts), because this is the
 * same thing: an arm being scrubbed along a trajectory. Staying out of the traffic-light palette
 * also keeps it from reading as a verdict on the candidate.
 */
export const PATH_STYLE: PoseStyle = {
	rgb: { r: 0, g: 0.47, b: 1 },
	opacity: 0.8,
	swatchClass: 'bg-info-bright',
}

/** Deliberately desaturated: obstacles are the fixed world, not one of the candidate poses. */
export const OBSTACLE_STYLE: PoseStyle = {
	rgb: { r: 0.45, g: 0.45, b: 0.48 },
	opacity: 0.6,
	swatchClass: 'bg-medium',
}

export const PREFIX: Record<DrawnSetKind, string> = {
	start: 'ik-start',
	path: 'ik-path',
}

/**
 * Whether a candidate has a direct path to scrub. Every candidate with a pose has one, including a
 * failing end pose, so each outcome is inspected the same way.
 */
export const supportsInterpolation = (
	candidate: IKCandidate,
	startConfiguration: Record<string, number[]>
): boolean =>
	candidate.solution.configuration !== null && Object.keys(startConfiguration).length > 0

/**
 * The stops on a selected solution's direct path: its start, the last pose that passed when the
 * path fails partway, and its end. A failing end pose takes the failure colour.
 *
 * @param failureStep The step `findFailureIndex` chose, or `null` for a successful solution.
 */
export function buildPathStops(
	candidate: IKCandidate,
	failureStep: number | null,
	lastStep: number
): PathStop[] {
	const isEndValid = candidate.solution.configurationValid
	const stops: PathStop[] = [{ kind: 'start', label: 'Start', step: 0, style: START }]

	if (isEndValid && failureStep !== null) {
		stops.push({
			kind: 'lastGood',
			label: formatFailureLabel(candidate),
			step: failureStep,
			style: LAST_GOOD,
		})
	}

	stops.push({
		kind: 'end',
		label: 'End',
		step: lastStep,
		style: isEndValid ? END_VALID : END_FAILED,
	})
	return stops
}

/**
 * The stop the scrubber sits on at `step`, if any. A failure on the first step is reported over the
 * start, since it is the more specific of the two.
 */
export function findStopAt(stops: PathStop[], step: number): PathStop | undefined {
	return stops.findLast((stop) => stop.step === step)
}

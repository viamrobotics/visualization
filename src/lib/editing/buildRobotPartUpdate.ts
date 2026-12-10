import { omit, pick } from 'lodash-es'

import type { PartComponent, PartConfig } from '#lib/hooks/usePartConfig.svelte.js'

/** The component fields `setConfigProperty` writes, so the `updateRobotPart` step leaves them be. */
const PROPERTY_COMPONENT_FIELDS = ['frame', 'attributes', 'visualizer'] as const

/** The part config fields a save never takes from the staged copy. */
const SERVER_OWNED_FIELDS = ['fragments', 'fragment_mods'] as const

/**
 * The config `updateRobotPart` sends for the edits `setConfigProperty` cannot carry: deleted
 * components, services, removed or changed modules, a component's `api` or `model`, and a frame
 * removed from a part component.
 *
 * It is `staged`, with every value the property route writes kept at its `baseline` value. The
 * staged `fragment_mods` are a preview only and never reach the server. Diffing the result against
 * `staged` afterward leaves only changes `setConfigProperty` can send.
 */
export function buildRobotPartUpdate(baseline: PartConfig, staged: PartConfig): PartConfig {
	const baselineByName = new Map(
		(baseline.components ?? []).map((component) => [component.name, component])
	)

	return {
		...omit(staged, SERVER_OWNED_FIELDS),
		...pick(baseline, SERVER_OWNED_FIELDS),
		components: (staged.components ?? []).map((component) =>
			withBaselinePropertyFields(component, baselineByName.get(component.name))
		),
	}
}

/**
 * `staged` with its frame, attributes, and visualizer from `baseline`. A frame `staged` removed
 * stays removed, since that removal is what this save carries.
 */
function withBaselinePropertyFields(
	staged: PartComponent,
	baseline: PartComponent | undefined
): PartComponent {
	if (baseline === undefined) {
		return staged
	}

	const fromBaseline =
		staged.frame === undefined
			? PROPERTY_COMPONENT_FIELDS.filter((field) => field !== 'frame')
			: PROPERTY_COMPONENT_FIELDS

	return { ...omit(staged, PROPERTY_COMPONENT_FIELDS), ...pick(baseline, fromBaseline) }
}

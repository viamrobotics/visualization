import type { JsonValue } from '@viamrobotics/sdk'

import { isEqual, omit } from 'lodash-es'

import type { FragmentInfo } from '#lib/hooks/useFragmentInfo.svelte.js'
import type { PartComponent, PartConfig } from '#lib/hooks/usePartConfig.svelte.js'

import { mergedComponentFrames, resolveComponentFrames } from '#lib/resolveComponentFrames.js'

/** Numeric leaves closer than this compare equal, so orientation round-trip noise sends nothing. */
const NUMERIC_TOLERANCE = 1e-6

/** A config path such as `components.arm.frame`, or a path beneath one. */
const FRAME_PATH_PATTERN = /^components\.[^.]+\.frame(\.|$)/

/** The component fields an edit patches in place, each diffed leaf by leaf. */
const PATCHABLE_COMPONENT_FIELDS = ['attributes', 'visualizer'] as const

type JsonRecord = Record<string, unknown>

/** One entry of a `setConfigProperty` request. */
export interface ConfigPropertyChange {
	path: string
	value: JsonValue
}

export interface ConfigPropertyChanges {
	/** Every change the property route can carry, in request order. */
	changes: ConfigPropertyChange[]
	/**
	 * Names of the part components the staged config drops. `setConfigProperty` cannot delete a
	 * component, so the save removes these with `updateRobotPart` before sending `changes`.
	 */
	removedComponentNames: string[]
	/**
	 * Whether the configs differ anywhere neither `changes` nor `removedComponentNames` covers,
	 * such as a service, a removed or changed module, or a component's `api` or `model`.
	 */
	hasUnsupportedChanges: boolean
}

/**
 * The `setConfigProperty` changes, and the component removals, that carry `baseline` to `staged`.
 *
 * Frames are resolved to their effective values first, so a frame staged as a `fragment_mods`
 * entry and one staged on the part component both come out as leaf paths. A frame the baseline
 * lacks is sent whole, a removed frame as `null`, and an object whose `type` changes whole.
 * Removed keys under `attributes` and `visualizer` send the whole staged object at that level,
 * because the server stores a literal `null` for a `null` leaf.
 */
export function collectConfigPropertyChanges(
	baseline: PartConfig,
	staged: PartConfig,
	fragmentInfo: Record<string, FragmentInfo>
): ConfigPropertyChanges {
	const baselineByName = indexByName(baseline.components ?? [])
	const stagedByName = indexByName(staged.components ?? [])
	const createdNames = [...stagedByName.keys()].filter((name) => !baselineByName.has(name))
	const removedComponentNames = [...baselineByName.keys()].filter((name) => !stagedByName.has(name))

	const changes = collectModuleCreations(baseline, staged)

	for (const name of createdNames) {
		changes.push({
			path: `components.${name}`,
			value: stagedByName.get(name) as unknown as JsonValue,
		})
	}

	const frameChanges = collectFrameChanges(baseline, staged, fragmentInfo, [
		...createdNames,
		...removedComponentNames,
	])

	const orderedNames = new Set([
		...[...stagedByName.keys()].filter((name) => baselineByName.has(name)),
		...frameChanges.keys(),
	])

	for (const name of orderedNames) {
		changes.push(...(frameChanges.get(name) ?? []))

		const before = baselineByName.get(name)
		const after = stagedByName.get(name)
		if (before === undefined || after === undefined) {
			continue
		}

		for (const field of PATCHABLE_COMPONENT_FIELDS) {
			collectRemovalSafeChanges(before[field], after[field], `components.${name}.${field}`, changes)
		}
	}

	return {
		changes,
		removedComponentNames,
		hasUnsupportedChanges: hasUnsupportedDifferences(baseline, staged),
	}
}

/** One whole-entry change per module `staged` adds, addressed by name. */
function collectModuleCreations(baseline: PartConfig, staged: PartConfig): ConfigPropertyChange[] {
	const baselineModuleNames = new Set((baseline.modules ?? []).map((module) => module.name))
	const changes: ConfigPropertyChange[] = []

	for (const module of staged.modules ?? []) {
		if (!baselineModuleNames.has(module.name)) {
			changes.push({ path: `modules.${module.name}`, value: module as unknown as JsonValue })
		}
	}

	return changes
}

function indexByName(components: PartComponent[]): Map<string, PartComponent> {
	return new Map(components.map((component) => [component.name, component]))
}

function collectFrameChanges(
	baseline: PartConfig,
	staged: PartConfig,
	fragmentInfo: Record<string, FragmentInfo>,
	skippedNames: string[]
): Map<string, ConfigPropertyChange[]> {
	const baselineFrames = mergedComponentFrames(resolveComponentFrames(baseline, fragmentInfo))
	const stagedResolution = resolveComponentFrames(staged, fragmentInfo)
	const skipped = new Set(skippedNames)
	const byName = new Map<string, ConfigPropertyChange[]>()

	for (const [componentName, stagedFrame] of mergedComponentFrames(stagedResolution)) {
		if (skipped.has(componentName)) {
			continue
		}

		const framePath = `components.${componentName}.frame`
		const baselineFrame = baselineFrames.get(componentName)
		const changes: ConfigPropertyChange[] = []

		if (baselineFrame === undefined) {
			changes.push({ path: framePath, value: stagedFrame as unknown as JsonValue })
		} else {
			collectLeafChanges(baselineFrame, stagedFrame, framePath, changes)
		}

		if (changes.length > 0) {
			byName.set(componentName, changes)
		}
	}

	for (const componentName of baselineFrames.keys()) {
		if (stagedResolution.unsetFrameNames.has(componentName) && !skipped.has(componentName)) {
			byName.set(componentName, [{ path: `components.${componentName}.frame`, value: null }])
		}
	}

	return byName
}

function collectLeafChanges(
	before: unknown,
	after: unknown,
	path: string,
	changes: ConfigPropertyChange[]
): void {
	const beforeRecord = asRecord(before)
	const afterRecord = asRecord(after)

	if (beforeRecord === undefined || afterRecord === undefined) {
		if (!isLeafEqual(before, after)) {
			changes.push({ path, value: (after ?? null) as JsonValue })
		}
		return
	}

	if (beforeRecord['type'] !== afterRecord['type']) {
		changes.push({ path, value: afterRecord as JsonValue })
		return
	}

	for (const key of new Set([...Object.keys(beforeRecord), ...Object.keys(afterRecord)])) {
		collectLeafChanges(beforeRecord[key], afterRecord[key], `${path}.${key}`, changes)
	}
}

/**
 * Leaf changes for a field where removal cannot be a `null` leaf. An object level that lost a
 * key is sent whole, and a field gone from `after` is sent as `{}`.
 */
function collectRemovalSafeChanges(
	before: unknown,
	after: unknown,
	path: string,
	changes: ConfigPropertyChange[]
): void {
	if (before === undefined && after === undefined) {
		return
	}

	if (after === undefined) {
		changes.push({ path, value: {} })
		return
	}

	const beforeRecord = asRecord(before)
	const afterRecord = asRecord(after)

	if (beforeRecord === undefined || afterRecord === undefined) {
		if (!isEqual(before, after)) {
			changes.push({ path, value: after as JsonValue })
		}
		return
	}

	const hasRemovedKey = Object.keys(beforeRecord).some((key) => !(key in afterRecord))
	if (hasRemovedKey || beforeRecord['type'] !== afterRecord['type']) {
		if (!isEqual(beforeRecord, afterRecord)) {
			changes.push({ path, value: afterRecord as JsonValue })
		}
		return
	}

	for (const [key, value] of Object.entries(afterRecord)) {
		collectRemovalSafeChanges(beforeRecord[key], value, `${path}.${key}`, changes)
	}
}

function isLeafEqual(before: unknown, after: unknown): boolean {
	if (typeof before === 'number' && typeof after === 'number') {
		return Math.abs(before - after) <= NUMERIC_TOLERANCE
	}

	return isEqual(before, after)
}

function asRecord(value: unknown): JsonRecord | undefined {
	return value !== null && typeof value === 'object' && !Array.isArray(value)
		? (value as JsonRecord)
		: undefined
}

/** Whether the configs differ in anything the changes and removals do not carry. */
function hasUnsupportedDifferences(baseline: PartConfig, staged: PartConfig): boolean {
	const baselineModuleNames = new Set((baseline.modules ?? []).map((module) => module.name))

	return !isEqual(
		withoutSupportedFields(baseline, staged, baselineModuleNames),
		withoutSupportedFields(staged, baseline, baselineModuleNames)
	)
}

/**
 * `config` with every field a change or removal covers taken out, keeping only the components
 * `counterpart` also has. Only modules the baseline has count, since an added module is a change.
 */
function withoutSupportedFields(
	config: PartConfig,
	counterpart: PartConfig,
	baselineModuleNames: ReadonlySet<string>
): JsonRecord {
	const counterpartComponentNames = new Set(
		(counterpart.components ?? []).map((component) => component.name)
	)

	const components = (config.components ?? [])
		.filter((component) => counterpartComponentNames.has(component.name))
		.map((component) => omit(component, ['frame', ...PATCHABLE_COMPONENT_FIELDS]))
		.toSorted(compareByName)

	const modules = (config.modules ?? []).filter((module) => baselineModuleNames.has(module.name))

	return {
		...config,
		components,
		modules: modules.toSorted(compareByName),
		fragment_mods: collectNonFrameFragmentMods(config),
	}
}

function compareByName(left: { name: string }, right: { name: string }): number {
	return left.name.localeCompare(right.name)
}

function collectNonFrameFragmentMods(config: PartConfig): JsonRecord[] {
	const fragmentMods: JsonRecord[] = []
	for (const entry of config.fragment_mods ?? []) {
		const mods = collectNonFrameMods(entry.mods)
		if (mods.length > 0) {
			fragmentMods.push({ ...entry, mods })
		}
	}

	return fragmentMods
}

function collectNonFrameMods(mods: unknown[]): JsonRecord[] {
	const kept: JsonRecord[] = []

	for (const mod of mods) {
		const pruned: JsonRecord = {}

		for (const [operator, operand] of Object.entries(asRecord(mod) ?? {})) {
			const paths = asRecord(operand)
			if (paths === undefined) {
				pruned[operator] = operand
				continue
			}

			const remaining = Object.entries(paths).filter(([path]) => !FRAME_PATH_PATTERN.test(path))
			if (remaining.length > 0) {
				pruned[operator] = Object.fromEntries(remaining)
			}
		}

		if (Object.keys(pruned).length > 0) {
			kept.push(pruned)
		}
	}

	return kept
}

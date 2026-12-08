import { getContext, setContext } from 'svelte'

import { useConfigFrames } from './useConfigFrames.svelte'
import { useFragmentInfo } from './useFragmentInfo.svelte'
import { useFrames } from './useFrames.svelte'
import { usePartConfig } from './usePartConfig.svelte'

interface FramelessComponents {
	current: string[]
}

const key = Symbol('frameless-components-context')

export const provideFramelessComponents = () => {
	const partConfig = usePartConfig()
	const configFrames = useConfigFrames()
	const fragmentInfo = useFragmentInfo()
	const frames = useFrames()

	const current = $derived.by(() => {
		const { components } = partConfig.current
		const partComponentsWithNoFrame =
			components
				?.filter((component) => component.frame === undefined)
				.map((component) => component.name) ?? []

		const fragmentComponentsWithNoFrame = new Set(partComponentsWithNoFrame)

		for (const fragmentComponentName of Object.keys(fragmentInfo.current)) {
			// When the frame exists but can't be placed, offering to create one would
			// write a second frame over the one the fragment already gives it.
			if (
				frames.current.some((frame) => frame.referenceFrame === fragmentComponentName) ||
				configFrames.unresolvedFrames.has(fragmentComponentName)
			) {
				continue
			}

			fragmentComponentsWithNoFrame.add(fragmentComponentName)
		}
		return [...fragmentComponentsWithNoFrame]
	})

	setContext<FramelessComponents>(key, {
		get current() {
			return current
		},
	})
}

export const useFramelessComponents = () => {
	return getContext<FramelessComponents>(key)
}

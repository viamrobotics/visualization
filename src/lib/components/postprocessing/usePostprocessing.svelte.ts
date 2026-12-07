import type { PassNode } from 'three/webgpu'

import { getContext, setContext } from 'svelte'

const key = Symbol('postprocessing')

/** What an effect mounted inside `<Postprocessing>` builds on. */
export interface PostprocessingContext {
	/**
	 * The main scene render. An effect that changes how surfaces shade, rather than
	 * filtering the finished image, sets its `contextNode`.
	 */
	readonly scenePass: PassNode
}

export const providePostprocessing = (context: PostprocessingContext): PostprocessingContext => {
	setContext(key, context)
	return context
}

export const usePostprocessing = (): PostprocessingContext => {
	const context = getContext<PostprocessingContext | undefined>(key)

	if (context === undefined) {
		throw new Error('usePostprocessing() must be called inside <Postprocessing>')
	}

	return context
}

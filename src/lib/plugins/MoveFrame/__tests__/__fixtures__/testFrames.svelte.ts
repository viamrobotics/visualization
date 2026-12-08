import type { robotApi } from '@viamrobotics/sdk'
import type { Entity } from 'koota'

import type { FramesContext } from '#lib/hooks/useFrames.svelte.js'

// Raw: replaced wholesale, the way `useFrames` swaps in each refetched reply.
let parts = $state.raw<robotApi.FrameSystemConfig[]>([])

/** A frames context whose `parts` a spec swaps, the way a config revision refetches them. */
export const testFrames = {
	context: {
		current: [],
		get parts() {
			return parts
		},
		kinematicsComponents: new Set<string>(),
		get folder(): Entity {
			throw new Error('the move panel does not read the frames folder')
		},
	} satisfies FramesContext,
	setParts: (next: robotApi.FrameSystemConfig[]) => {
		parts = next
	},
}

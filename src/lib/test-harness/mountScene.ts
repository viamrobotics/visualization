import type { Entity, World } from 'koota'
import type { Component } from 'svelte'
import type { Object3D } from 'three'
import type { WebGPURenderer } from 'three/webgpu'

import { render } from '@testing-library/svelte'
import { type ThrelteContext } from '@threlte/core/webgpu'

import type { EntityShapeBatches } from '#lib/components/Entities/useShapeBatches.js'

import SceneHarness from './SceneHarness.svelte'

/** What `<SceneProbe>` hands back once it mounts inside the real scene. */
export interface SceneContexts {
	readonly world: World
	readonly threlte: ThrelteContext<WebGPURenderer>
	readonly shapes: EntityShapeBatches
	/** Resolves once the scene has run one more frame than when it was called. */
	waitForNextFrame: () => Promise<void>
}

/** The mounted scene: its contexts, a way to run one frame, and teardown. */
export interface MountedScene extends SceneContexts {
	/** Runs exactly one frame of Threlte tasks without drawing it, then resolves. */
	runFrame: () => Promise<void>
	/** The object a per-entity renderer mounted for `entity`. Renderers assign the entity id as a number, so names compare as strings. */
	objectFor: (entity: Entity) => Object3D | undefined
	unmount: () => void
}

/**
 * Mounts the real `<App>` at a fixed size and resolves once the scene's contexts are reachable.
 * Frames run only when a spec calls `runFrame`, and never draw (see `<SceneProbe>`).
 *
 * @param plugins Components mounted inside `<App>`, such as `<FileDrop>`, which the app's routes mount and `<App>` does not.
 */
export async function mountScene(plugins: Component[] = []): Promise<MountedScene> {
	const { promise, resolve } = Promise.withResolvers<SceneContexts>()
	const { unmount } = render(SceneHarness, { props: { plugins, onready: resolve } })
	const contexts = await promise

	return {
		...contexts,
		runFrame: () => {
			const rendered = contexts.waitForNextFrame()
			contexts.threlte.advance()
			return rendered
		},
		objectFor: (entity) => {
			const wanted = String(entity)
			let found: Object3D | undefined
			contexts.threlte.scene.traverse((object) => {
				if (found === undefined && String(object.name) === wanted) found = object
			})
			return found
		},
		unmount,
	}
}

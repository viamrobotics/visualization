import { onDestroy } from 'svelte'

import { onAssetLoadingChange } from '#lib/loaders/asset-loading.js'

import { AssetLoading } from './traits'
import { useWorld } from './useWorld'

/** Mirrors `assetLoadingManager` into the world's `AssetLoading` trait for the component's lifetime. */
export function provideAssetLoading(): void {
	const world = useWorld()
	world.add(AssetLoading)

	const unsubscribe = onAssetLoadingChange((isLoading) => world.set(AssetLoading, { isLoading }))
	onDestroy(unsubscribe)
}

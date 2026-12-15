import { LoadingManager } from 'three'

type AssetLoadingListener = (isLoading: boolean) => void

const listeners = new Set<AssetLoadingListener>()
let isLoading = false

/**
 * The loading manager every scene asset loads through. Loaders built with it, such as the shared
 * `gltfLoader`, report their fetches to it on their own. A load three cannot see, such as a parse
 * of bytes already in memory, goes through `trackAssetLoad`.
 */
export const assetLoadingManager = new LoadingManager(() => notifyListeners(false))
assetLoadingManager.onStart = () => notifyListeners(true)

/**
 * Calls `listener` with whether any scene asset is loading, once now and again on every change.
 * A `LoadingManager` holds one callback of each kind, so this fans its changes out to every
 * subscriber.
 *
 * @returns The unsubscribe function.
 */
export function onAssetLoadingChange(listener: AssetLoadingListener): () => void {
	listeners.add(listener)
	listener(isLoading)
	return () => listeners.delete(listener)
}

/**
 * Reports `load` to `assetLoadingManager` until it settles, for a load that does not go through a
 * loader built with the manager. Call it in the same task that starts the load, so the scene
 * reports loading before anything can observe it as idle.
 */
export async function trackAssetLoad<TResult>(
	id: string,
	load: Promise<TResult>
): Promise<TResult> {
	assetLoadingManager.itemStart(id)
	try {
		return await load
	} catch (error) {
		assetLoadingManager.itemError(id)
		throw error
	} finally {
		assetLoadingManager.itemEnd(id)
	}
}

function notifyListeners(next: boolean): void {
	if (next === isLoading) return
	isLoading = next
	for (const listener of listeners) listener(next)
}

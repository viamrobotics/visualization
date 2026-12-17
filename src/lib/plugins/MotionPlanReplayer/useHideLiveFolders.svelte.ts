import { type Entity, type Trait, trait } from 'koota'

import { traits, useQuery, useWorld } from '#lib/ecs/index.js'

/** Marks the `Invisible` this hook added, so it never reveals a folder the user hid. */
const HiddenByReplay = trait()

/** What the connected machine draws: its frames, with their geometries and models, and its point clouds. */
const LIVE_SOURCES = new Set<Trait>([
	traits.FramesAPI,
	traits.PointCloudAPI,
	traits.PointCloudObjectAPI,
])

const isLiveFolder = (folder: Entity): boolean =>
	folder.get(traits.Folder)?.sources.some((source) => LIVE_SOURCES.has(source)) ?? false

/**
 * Hides the world tree folders that hold the live machine while `isShowing` holds. A plan describes
 * the machine as it was when it planned, so drawing the live machine over it shows two machines that
 * disagree.
 *
 * Each folder is hidden once per showing, when the showing starts or when the folder first appears.
 * Revealing one mid-replay sticks, so the user can compare the plan against the live machine.
 */
export const useHideLiveFolders = (isShowing: () => boolean) => {
	const world = useWorld()
	const folders = useQuery(traits.Folder)

	// Folders already handled this showing, so a folder the user revealed is not hidden again.
	let handled = new Set<Entity>()

	// Settled to a boolean so the effects re-run only when showing starts or stops. A switch between
	// two plans changes what `isShowing` reads but not its answer, and must not run the teardown.
	const isShowingNow = $derived(isShowing())

	$effect(() => {
		if (!isShowingNow) return

		for (const folder of folders.current) {
			if (handled.has(folder) || !isLiveFolder(folder)) continue
			handled.add(folder)
			if (!folder.has(traits.Invisible)) folder.add(HiddenByReplay, traits.Invisible)
		}
	})

	$effect(() => {
		if (!isShowingNow) return
		return () => {
			handled = new Set()
			for (const folder of world.query(HiddenByReplay)) {
				folder.remove(HiddenByReplay, traits.Invisible)
			}
		}
	})
}

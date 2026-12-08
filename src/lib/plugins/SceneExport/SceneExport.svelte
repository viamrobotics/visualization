<script
	module
	lang="ts"
>
	const FILE_NAME = 'scene-urdf-mjcf.zip'
	// Firefox and some Safari versions cancel a download whose blob URL is revoked in the same task
	// as the click. FileSaver.js waits this long for the same reason.
	const REVOKE_DELAY_MS = 40_000
</script>

<script lang="ts">
	import type { RawKinematicsModel } from '#lib/kinematicsTransform.js'

	import { traits, useWorld } from '#lib/ecs/index.js'
	import { useFileHandlers } from '#lib/files/useFileHandlers.svelte.js'
	import { useEventBus } from '#lib/hooks/useEventBus.js'

	import { exportSimScene } from './export-sim-scene'

	const world = useWorld()
	const bus = useEventBus()
	const fileHandlers = useFileHandlers('<SceneExport>')

	/** Each component's kinematics model, keyed by the name of the frame that carries it. */
	function collectKinematicsByName(): Record<string, RawKinematicsModel> {
		const result: Record<string, RawKinematicsModel> = {}
		for (const entity of world.query(traits.Kinematics, traits.Name)) {
			const name = entity.get(traits.Name)
			const model = entity.get(traits.Kinematics)?.model
			if (name !== undefined && model !== undefined) result[name] = model
		}
		return result
	}

	function download(blob: Blob) {
		const url = URL.createObjectURL(blob)
		const anchor = document.createElement('a')
		anchor.href = url
		anchor.download = FILE_NAME
		document.body.append(anchor)
		anchor.click()
		anchor.remove()
		setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS)
	}

	async function exportScene() {
		try {
			const result = await exportSimScene({
				world,
				kinematics: collectKinematicsByName(),
			})
			download(result.zip)
			bus.publish('diagnostic', {
				message: `Exported ${result.bodyCount} bodies as URDF and MJCF, with ${result.noteCount} notes in export-notes.txt.`,
				level: 'info',
				source: 'scene-export',
			})
		} catch (error) {
			const reason = error instanceof Error ? error.message : String(error)
			bus.publish('diagnostic', {
				message: `URDF and MJCF export failed: ${reason}`,
				level: 'error',
				source: 'scene-export',
			})
		}
	}

	$effect(() =>
		fileHandlers.registerExporter({
			label: 'URDF + MJCF',
			description: 'The scene as a zip for simulators',
			run: exportScene,
		})
	)
</script>

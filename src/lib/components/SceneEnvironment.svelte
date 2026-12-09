<script
	module
	lang="ts"
>
	// `new URL` rather than an `import`, so a host's bundler emits the file with no `.hdr` loader configured.
	const DEFAULT_ENVIRONMENT_URL = new URL('../assets/ferndale_studio_11_1k.hdr', import.meta.url)
		.href

	/** Equirectangular maps are Y-up. This turn about X stands them up in the Z-up world. */
	const Y_UP_TO_Z_UP = Math.PI / 2

	// Applies the user's turn about world Z after standing the map up, not about the map's own axis.
	const ROTATION_ORDER = 'ZYX'
</script>

<script lang="ts">
	import type { GroundedSkybox } from 'three/examples/jsm/objects/GroundedSkybox.js'

	import { useThrelte } from '@threlte/core/webgpu'
	import { Environment } from '@threlte/extras/webgpu'
	import { MathUtils } from 'three'

	import { traits, useQuery } from '#lib/ecs/index.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'

	const { scene, invalidate } = useThrelte()
	const settings = useSettings()
	const environmentMaps = useQuery(traits.EnvironmentMap)

	let skybox = $state.raw<GroundedSkybox>()

	const importedTexture = $derived(environmentMaps.current[0]?.get(traits.EnvironmentMap))
	const zRotation = $derived(MathUtils.degToRad(settings.current.environmentRotation))
	const ground = $derived(
		settings.current.environmentBackground && settings.current.environmentGround
			? {
					height: settings.current.environmentGroundHeight,
					radius: settings.current.environmentGroundRadius,
				}
			: false
	)

	$effect(() => {
		scene.environmentRotation.set(Y_UP_TO_Z_UP, 0, zRotation, ROTATION_ORDER)
		scene.backgroundRotation.set(Y_UP_TO_Z_UP, 0, zRotation, ROTATION_ORDER)
		// A height or radius change rebuilds the dome, which rebinds `skybox` and reruns this.
		skybox?.rotation.set(Y_UP_TO_Z_UP, 0, zRotation, ROTATION_ORDER)
		invalidate()
	})

	$effect(() => {
		scene.environmentIntensity = settings.current.environmentIntensity
		scene.backgroundIntensity = settings.current.environmentIntensity
		invalidate()
	})

	// The dome surrounds the whole scene, so it would catch every pointer ray meant for an object.
	$effect(() => {
		if (skybox) skybox.raycast = () => {}
	})

	// The import owns its texture, so it is freed once the import is removed or replaced.
	$effect(() => {
		const texture = importedTexture
		return () => texture?.dispose()
	})
</script>

<Environment
	bind:skybox
	url={importedTexture ? undefined : DEFAULT_ENVIRONMENT_URL}
	texture={importedTexture}
	isEnvironment={settings.current.environmentLighting}
	isBackground={settings.current.environmentBackground}
	{ground}
/>

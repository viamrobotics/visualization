<script lang="ts">
	import { T, useThrelte } from '@threlte/core/webgpu'
	import { BackSide, Mesh, Vector3 } from 'three'

	import { traits, useQuery } from '#lib/ecs/index.js'
	import { useTransformControls } from '#lib/hooks/useControls.svelte.js'
	import { useSettings } from '#lib/hooks/useSettings.svelte.js'

	const { camera } = useThrelte()
	const settings = useSettings()
	const transformControls = useTransformControls()
	const selected = useQuery(traits.Selected)

	const cameraDown = new Vector3()

	const enabled = $derived(settings.current.interactionMode === 'navigate')

	const size = 1_000
</script>

<T.Mesh
	raycast={enabled ? Mesh.prototype.raycast : () => null}
	onpointerdown={() => {
		cameraDown.copy(camera.current.position)
	}}
	onclick={() => {
		if (
			transformControls.isClaimingClick ||
			cameraDown.distanceToSquared(camera.current.position) > 0.2
		) {
			return
		}

		for (const entity of selected.current) {
			entity.remove(traits.Selected)
		}
	}}
>
	<T.BoxGeometry args={[size, size, size]} />
	<!-- A hidden material is never drawn, but `Mesh.raycast` still hits it. -->
	<T.MeshBasicMaterial
		visible={false}
		side={BackSide}
	/>
</T.Mesh>
